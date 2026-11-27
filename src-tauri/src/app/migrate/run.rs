use std::collections::BTreeMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use super::out::{File, Live, Out, Text};
use crate::bus::{Bus, Event};
use crate::dialect::{Dialect, soft};
use crate::domain::job::{Dest, How, Job, Report, order};
use crate::domain::schema::{Shape, Target};
use crate::driver::Driver;
use crate::err::{Error, Result};

pub struct Run<'a> {
    pub job: &'a Job,
    pub sd: Arc<dyn Driver>,
    pub dd: Arc<dyn Driver>,
    pub bus: &'a Bus,
    pub stop: &'a AtomicBool,
}

impl Run<'_> {
    fn db(&self) -> String {
        match &self.job.dest {
            Dest::Conn { db, .. } => db.clone(),
            _ => self.job.db.clone(),
        }
    }

    fn tick(&self, table: &str, done: u64, total: Option<u64>, state: &str) {
        self.bus.emit(Event::Migrate { id: self.job.id.clone(), table: table.into(), done, total, state: state.into() });
    }

    async fn out(&self, d: &dyn Dialect) -> Result<Box<dyn Out>> {
        let (load, unload) = d.load();
        let enter: Vec<String> = d.enter(&self.db()).into_iter().collect();
        Ok(match &self.job.dest {
            Dest::Conn { .. } => Box::new(Live { d: self.dd.clone(), pre: [enter, load].concat(), post: unload }),
            Dest::File { path } => Box::new(File::open(path, load, unload).await?),
            Dest::Text => Box::new(Text::new(load, unload)),
        })
    }

    pub async fn go(self) -> Result<Report> {
        let job = self.job;
        let db = self.db();
        let d = self.dd.dialect();
        let mut out = self.out(d.as_ref()).await?;

        let mut top = Vec::new();
        if job.drop_db {
            top.extend(d.drop_db(&db));
        }
        if job.create_db {
            top.extend(d.create_db(&db));
        }
        if !matches!(job.dest, Dest::Conn { .. }) {
            top.extend(d.enter(&db));
        }
        out.raw(top).await?;

        let mut shapes: BTreeMap<String, Shape> = BTreeMap::new();
        for t in &job.tables {
            shapes.insert(t.clone(), self.sd.shape(&Target { db: job.db.clone(), table: t.clone() }).await?);
        }
        let fks = shapes.iter().map(|(k, s)| (k.clone(), s.fks.clone())).collect();
        let sizes: BTreeMap<String, Option<i64>> = self.sd.tables(&job.db).await?.into_iter().map(|t| (t.name, t.rows)).collect();

        let mut rep = Report::default();
        for t in order(&job.tables, &fks) {
            let s = &shapes[&t];
            let total = sizes.get(&t).copied().flatten().map(|n| n.max(0) as u64);
            let to = Target { db: db.clone(), table: t.clone() };
            self.tick(&t, 0, total, "running");
            if job.drop_table {
                out.put(vec![d.drop_table(&to)]).await?;
            }
            if job.create_table {
                let ddl = d.retarget(&s.ddl, &job.db, &db);
                out.put(d.split(&if job.drop_table { ddl } else { soft(&ddl) })).await?;
            }
            let n = if job.how == How::None { 0 } else { self.copy(&t, &to, s, out.as_mut(), d.as_ref(), total).await? };
            self.tick(&t, n, total.map(|x| x.max(n)), "done");
            rep.tables.push((t, n));
        }
        rep.text = out.end().await?;
        Ok(rep)
    }

    async fn copy(&self, t: &str, to: &Target, s: &Shape, out: &mut dyn Out, d: &dyn Dialect, total: Option<u64>) -> Result<u64> {
        let job = self.job;
        if job.how == How::Wipe {
            out.put(vec![d.wipe(to)]).await?;
        }
        let cols: Vec<String> = s.columns.iter().map(|c| c.name.clone()).collect();
        let pk: Vec<String> = s.pk().into_iter().map(str::to_string).collect();
        let (tx, mut rx) = tokio::sync::mpsc::channel(4);
        let sql = self.sd.dialect().select(&Target { db: job.db.clone(), table: t.to_string() }, None, None);
        let reader = self.sd.clone();
        let task = tokio::spawn(async move { reader.dump(sql, tx).await });
        let mut n = 0;
        while let Some(rows) = rx.recv().await {
            if self.stop.load(Ordering::Relaxed) {
                drop(rx);
                let _ = task.await;
                self.tick(t, n, total, "cancelled");
                return Err(Error::Msg("migração cancelada".into()));
            }
            out.put(d.inserts(to, &cols, &rows, job.how, &pk, job.kb)).await?;
            n += rows.len() as u64;
            self.tick(t, n, total, "running");
        }
        task.await.map_err(|e| Error::Msg(e.to_string()))??;
        Ok(n)
    }
}
