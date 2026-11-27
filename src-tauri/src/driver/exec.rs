use std::time::Instant;

use futures::TryStreamExt;
use sqlx::{AssertSqlSafe, Column, Database, Either, Executor, Pool, Row, SqlSafeStr, Statement, TypeInfo, raw_sql};

use tokio::sync::mpsc::Sender;

use crate::domain::cell::{Cell, Kind};
use crate::domain::edit::Step;
use crate::domain::grid::{Col, Grid, Origin};
use crate::err::{Error, Result};

pub trait Kit: Database {
    fn cell(row: &Self::Row, i: usize) -> Cell;
    fn affected(r: &Self::QueryResult) -> u64;
}

pub type Rows = Vec<Vec<Option<String>>>;

fn head<C: Column>(cols: &[C]) -> Vec<Col> {
    cols.iter()
        .map(|c| {
            let ty = c.type_info().name().to_string();
            Col {
                name: c.name().to_string(),
                kind: Kind::of(&ty),
                ty,
                origin: c.origin().table_column().map(|t| Origin { table: t.table.to_string(), col: t.name.to_string() }),
            }
        })
        .collect()
}

pub async fn grid<DB: Kit>(c: &mut DB::Connection, sql: String, origin: bool) -> Result<Grid>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    let t = Instant::now();
    let mut cols = None;
    let mut rows = Vec::new();
    let mut affected = 0;
    {
        let mut st = raw_sql(AssertSqlSafe(sql.clone())).fetch_many(&mut *c);
        while let Some(x) = st.try_next().await? {
            match x {
                Either::Left(r) => affected += DB::affected(&r),
                Either::Right(row) => {
                    if cols.is_none() {
                        cols = Some(head(row.columns()));
                    }
                    rows.push((0..row.len()).map(|i| DB::cell(&row, i)).collect());
                }
            }
        }
    }
    let ms = t.elapsed().as_millis() as u64;
    let mut cols = match cols {
        Some(c) => c,
        None => describe::<DB>(c, &sql).await,
    };
    if origin && cols.iter().any(|c| c.origin.is_none()) {
        let d = describe::<DB>(c, &sql).await;
        if d.len() == cols.len() {
            cols.iter_mut().zip(d).filter(|(c, _)| c.origin.is_none()).for_each(|(c, x)| c.origin = x.origin);
        }
    }
    let affected = cols.is_empty().then_some(affected);
    Ok(Grid { sql, cols, rows, affected, ms })
}

pub async fn describe<DB: Kit>(c: &mut DB::Connection, sql: &str) -> Vec<Col>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    match c.prepare(AssertSqlSafe(sql.to_string()).into_sql_str()).await {
        Ok(s) => head(s.columns()),
        Err(_) => Vec::new(),
    }
}

pub async fn run<DB: Kit>(pool: &Pool<DB>, pre: Vec<String>, stmts: Vec<String>, post: Vec<String>, origin: bool) -> Result<Vec<Grid>>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    let mut c = pool.acquire().await?;
    let out = async {
        for p in pre {
            raw_sql(AssertSqlSafe(p)).execute(&mut *c).await?;
        }
        let mut out = Vec::with_capacity(stmts.len());
        for s in stmts {
            out.push(grid::<DB>(&mut c, s, origin).await?);
        }
        Ok::<_, Error>(out)
    }
    .await;
    for p in post {
        if raw_sql(AssertSqlSafe(p)).execute(&mut *c).await.is_err() {
            c.close_on_drop();
            break;
        }
    }
    out
}

pub async fn apply<DB: Kit>(pool: &Pool<DB>, pre: &[String], steps: &[Step], post: &[String]) -> Result<Vec<u64>>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    let mut c = pool.acquire().await?;
    let r = async {
        let mut tx = sqlx::Connection::begin(&mut *c).await?;
        for p in pre {
            raw_sql(AssertSqlSafe(p.clone())).execute(&mut *tx).await?;
        }
        let mut out = Vec::with_capacity(steps.len());
        for s in steps {
            let n = DB::affected(&raw_sql(AssertSqlSafe(s.sql.clone())).execute(&mut *tx).await?);
            if let Some(w) = s.want.filter(|w| *w != n) {
                return Err(Error::Conflict(format!("esperava {w} linha afetada, veio {n}: {}", s.sql)));
            }
            out.push(n);
        }
        for p in post {
            raw_sql(AssertSqlSafe(p.clone())).execute(&mut *tx).await?;
        }
        tx.commit().await?;
        Ok::<_, Error>(out)
    }
    .await;
    if r.is_err() && !pre.is_empty() {
        c.close_on_drop();
    }
    r
}

pub async fn dump<DB: Kit>(pool: &Pool<DB>, sql: String, tx: Sender<Vec<Vec<Cell>>>, chunk: usize) -> Result<u64>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    let mut c = pool.acquire().await?;
    let mut st = raw_sql(AssertSqlSafe(sql)).fetch(&mut *c);
    let mut buf = Vec::with_capacity(chunk);
    let mut n = 0;
    while let Some(row) = st.try_next().await? {
        buf.push((0..row.len()).map(|i| DB::cell(&row, i)).collect());
        n += 1;
        if buf.len() == chunk && tx.send(std::mem::replace(&mut buf, Vec::with_capacity(chunk))).await.is_err() {
            return Ok(n);
        }
    }
    if !buf.is_empty() {
        let _ = tx.send(buf).await;
    }
    Ok(n)
}

pub async fn rows<DB: Kit>(pool: &Pool<DB>, sql: String) -> Result<Rows>
where
    for<'e> &'e mut DB::Connection: Executor<'e, Database = DB>,
{
    let mut c = pool.acquire().await?;
    let g = grid::<DB>(&mut c, sql, false).await?;
    Ok(texts(g))
}

pub fn texts(g: Grid) -> Rows {
    g.rows
        .into_iter()
        .map(|r| {
            r.into_iter()
                .map(|c| match c {
                    Cell::Null => None,
                    Cell::Text(s) => Some(s),
                    Cell::Bytes { hex } => Some(hex),
                })
                .collect()
        })
        .collect()
}

pub fn at(r: &[Option<String>], i: usize) -> String {
    r.get(i).cloned().flatten().unwrap_or_default()
}

pub fn opt(r: &[Option<String>], i: usize) -> Option<String> {
    r.get(i).cloned().flatten()
}

pub fn num(r: &[Option<String>], i: usize) -> Option<i64> {
    opt(r, i).and_then(|s| s.parse::<f64>().ok()).map(|f| f as i64)
}

pub fn yes(r: &[Option<String>], i: usize) -> bool {
    matches!(opt(r, i).as_deref(), Some("1" | "t" | "true" | "YES" | "PRI"))
}
