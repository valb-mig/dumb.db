mod out;
mod run;

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

pub use run::Run;

use super::App;
use crate::domain::job::{Dest, Job, Report};
use crate::domain::perm::Actor;
use crate::err::{Error, Result};

impl App {
    pub async fn migrate(&self, job: Job) -> Result<Report> {
        let (src, sd) = self.live(&job.conn).await?;
        let dd = match &job.dest {
            Dest::Conn { id, db } => {
                let (dc, dd) = self.live(id).await?;
                if dc.engine != src.engine {
                    return Err(Error::Msg("migração entre engines diferentes ainda não é suportada".into()));
                }
                if *id == job.conn && *db == job.db {
                    return Err(Error::Denied("origem e destino são o mesmo banco".into()));
                }
                dc.policy.check(Actor::Me, &[db.as_str()], &job.ops())?;
                dd
            }
            _ => sd.clone(),
        };
        let stop = Arc::new(AtomicBool::new(false));
        self.jobs.lock().await.insert(job.id.clone(), stop.clone());
        let t0 = Instant::now();
        let r = Run { job: &job, sd, dd, bus: &self.bus, stop: &stop }.go().await;
        self.jobs.lock().await.remove(&job.id);
        r.map(|mut rep| {
            rep.ms = t0.elapsed().as_millis() as u64;
            rep
        })
    }

    pub async fn cancel(&self, id: &str) {
        if let Some(s) = self.jobs.lock().await.get(id) {
            s.store(true, Ordering::Relaxed);
        }
    }
}
