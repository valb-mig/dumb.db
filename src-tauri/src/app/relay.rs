use std::collections::BTreeSet;
use std::fs::{File, TryLockError};
use std::sync::Arc;
use std::time::Duration;

use super::App;
use crate::bus::Event;
use crate::domain::agent::{Ask, now};
use crate::err::{Error, Result};

const LOCK: &str = "window.lock";
const LOOK: Duration = Duration::from_millis(500);
const FOLLOW: Duration = Duration::from_secs(2);
const PATIENCE: Duration = Duration::from_secs(5);

impl App {
    pub fn sit(&self) -> Result<File> {
        let io = |e: std::io::Error| Error::Msg(e.to_string());
        let f = File::create(self.dir.join(LOCK)).map_err(io)?;
        f.lock_shared().map_err(io)?;
        Ok(f)
    }

    pub fn watched(&self) -> bool {
        File::open(self.dir.join(LOCK)).is_ok_and(|f| matches!(f.try_lock(), Err(TryLockError::WouldBlock)))
    }

    pub async fn heed(self: Arc<Self>) {
        let _ = self.store.wipe().await;
        loop {
            tokio::time::sleep(LOOK).await;
            if self.desk.empty().await {
                continue;
            }
            for r in self.store.rulings().await.unwrap_or_default() {
                let app = self.clone();
                tokio::spawn(async move {
                    let ask = app.desk.find(&r.id).await;
                    if app.decide(&r.id, r.ok, r.sql).await.is_err()
                        && let Some(a) = ask
                        && app.desk.find(&a.id).await.is_some()
                    {
                        let _ = app.store.post(&a).await;
                    }
                });
            }
        }
    }

    pub async fn follow(self: Arc<Self>) {
        let mut last = BTreeSet::new();
        loop {
            tokio::time::sleep(FOLLOW).await;
            let ids: BTreeSet<String> = self.posted().await.into_iter().map(|a| a.id).collect();
            if ids != last {
                self.bus.emit(Event::Queue { size: self.asks().await.len() });
                last = ids;
            }
        }
    }

    pub async fn posted(&self) -> Vec<Ask> {
        if !self.server.lock().await.away() {
            return Vec::new();
        }
        let cut = now().saturating_sub(self.desk.life());
        self.store.posted().await.unwrap_or_default().into_iter().filter(|a| a.at > cut).collect()
    }

    pub async fn rule(&self, id: &str, ok: bool, sql: Option<&str>) -> Result<()> {
        self.store.rule(id, ok, sql).await?;
        let end = tokio::time::Instant::now() + PATIENCE;
        while tokio::time::Instant::now() < end {
            tokio::time::sleep(Duration::from_millis(100)).await;
            if self.store.closed(id).await? {
                return Ok(());
            }
        }
        self.store.unrule(id).await?;
        if !self.store.closed(id).await? {
            return Err(Error::Msg("o serviço do dumb.db não respondeu. Nada foi executado; tente de novo ou reinicie o serviço.".into()));
        }
        Ok(())
    }
}
