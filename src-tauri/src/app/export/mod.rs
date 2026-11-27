mod fmt;

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncWriteExt, BufWriter};

pub use fmt::Format;

use super::App;
use crate::dialect::Dialect;
use crate::domain::cell::{Cell, Kind};
use crate::domain::grid::Col;
use crate::domain::perm::{Actor, sql};
use crate::domain::schema::Target;
use crate::driver::Driver;
use crate::err::{Error, Result};

pub const CAP: u64 = 200_000;

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Src {
    Rows { cols: Vec<Col>, rows: Vec<Vec<Cell>> },
    Table { target: Target, filter: Option<String>, sort: Option<(String, bool)> },
}

#[derive(Debug, Serialize)]
pub struct Done {
    pub rows: u64,
    pub text: Option<String>,
}

pub enum Sink {
    Text(String),
    File(BufWriter<tokio::fs::File>),
}

fn io(e: std::io::Error) -> Error {
    Error::Msg(e.to_string())
}

impl Sink {
    pub async fn open(path: Option<&str>) -> Result<Self> {
        Ok(match path {
            None => Sink::Text(String::new()),
            Some(p) => Sink::File(BufWriter::new(tokio::fs::File::create(p).await.map_err(|e| Error::Msg(format!("{p}: {e}")))?)),
        })
    }

    async fn put(&mut self, s: &str) -> Result<()> {
        match self {
            Sink::Text(t) => t.push_str(s),
            Sink::File(w) => w.write_all(s.as_bytes()).await.map_err(io)?,
        }
        Ok(())
    }

    pub async fn end(self) -> Result<Option<String>> {
        match self {
            Sink::Text(t) => Ok(Some(t)),
            Sink::File(mut w) => w.flush().await.map(|_| None).map_err(io),
        }
    }
}

fn into(d: &dyn Dialect, cols: &[Col]) -> String {
    let mut ts = cols.iter().map(|c| c.origin.as_ref().map(|o| o.table.as_str()));
    match ts.next().flatten() {
        Some(t) if ts.all(|x| x == Some(t)) => match t.rsplit_once('.') {
            Some((db, t)) => format!("{}.{}", d.quote(db), d.quote(t)),
            None => d.quote(t),
        },
        _ => d.quote("resultado"),
    }
}

pub async fn grid(d: Arc<dyn Dialect>, cols: &[Col], rows: &[Vec<Cell>], f: Format, head: bool, sink: &mut Sink) -> Result<u64> {
    let mut w = f.make(d.clone(), into(d.as_ref(), cols), head);
    sink.put(&w.head(cols)).await?;
    for part in rows.chunks(500) {
        sink.put(&w.rows(cols, part)).await?;
    }
    sink.put(&w.tail()).await?;
    Ok(rows.len() as u64)
}

pub async fn table(d: Arc<dyn Driver>, t: &Target, filter: Option<&str>, sort: Option<&(String, bool)>, f: Format, head: bool, sink: &mut Sink) -> Result<u64> {
    let dl = d.dialect();
    let cols: Vec<Col> = d.shape(t).await?.columns.into_iter().map(|c| Col { kind: Kind::of(&c.ty), name: c.name, ty: c.ty, origin: None }).collect();
    let mut w = f.make(dl.clone(), dl.target(t), head);
    let cap = matches!(sink, Sink::Text(_));
    let (tx, mut rx) = tokio::sync::mpsc::channel(4);
    let sql = dl.select(t, filter, sort);
    let reader = d.clone();
    let task = tokio::spawn(async move { reader.dump(sql, tx).await });
    sink.put(&w.head(&cols)).await?;
    let mut n = 0;
    while let Some(rows) = rx.recv().await {
        n += rows.len() as u64;
        if cap && n > CAP {
            drop(rx);
            let _ = task.await;
            return Err(Error::Msg(format!("mais de {CAP} linhas: grande demais para copiar, use Salvar como")));
        }
        sink.put(&w.rows(&cols, &rows)).await?;
    }
    task.await.map_err(|e| Error::Msg(e.to_string()))??;
    sink.put(&w.tail()).await?;
    Ok(n)
}

impl App {
    pub async fn export(&self, id: &str, src: Src, f: Format, head: bool, path: Option<String>) -> Result<Done> {
        let (c, d) = self.live(id).await?;
        if let Src::Table { target, filter, sort } = &src {
            let q = d.dialect().select(target, filter.as_deref(), sort.as_ref());
            c.policy.check(Actor::Me, &[&target.db], &sql::ops(c.engine, &q))?;
        }
        let mut sink = Sink::open(path.as_deref()).await?;
        if f == Format::Csv && path.is_some() {
            sink.put("\u{feff}").await?;
        }
        let r = match &src {
            Src::Rows { cols, rows } => grid(d.dialect(), cols, rows, f, head, &mut sink).await,
            Src::Table { target, filter, sort } => table(d, target, filter.as_deref(), sort.as_ref(), f, head, &mut sink).await,
        };
        let end = match r {
            Ok(n) => sink.end().await.map(|text| Done { rows: n, text }),
            Err(e) => Err(e),
        };
        if end.is_err()
            && let Some(p) = &path
        {
            let _ = tokio::fs::remove_file(p).await;
        }
        end
    }
}
