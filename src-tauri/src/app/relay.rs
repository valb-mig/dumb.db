use std::collections::BTreeSet;
use std::fs::{File, TryLockError};
use std::sync::Arc;
use std::time::Duration;

use super::App;
use crate::bus::Event;
use crate::domain::agent::{Ask, now};
use crate::err::{Error, Result};

const WINDOW: &str = "window.lock";
const SERVICE: &str = "service.lock";
const LOOK: Duration = Duration::from_millis(500);
const FOLLOW: Duration = Duration::from_secs(2);
const PATIENCE: Duration = Duration::from_secs(5);

impl App {
    fn hold(&self, name: &str) -> Result<File> {
        let io = |e: std::io::Error| Error::Msg(e.to_string());
        let f = File::create(self.dir.join(name)).map_err(io)?;
        f.lock_shared().map_err(io)?;
        Ok(f)
    }

    fn held(&self, name: &str) -> bool {
        File::open(self.dir.join(name)).is_ok_and(|f| matches!(f.try_lock(), Err(TryLockError::WouldBlock)))
    }

    pub fn sit(&self) -> Result<File> {
        self.hold(WINDOW)
    }

    pub fn watched(&self) -> bool {
        self.held(WINDOW)
    }

    pub fn served(&self) -> bool {
        !self.headless && self.held(SERVICE)
    }

    pub async fn heed(self: Arc<Self>) {
        let _ = self.store.wipe().await;
        let _seat = self.hold(SERVICE);
        loop {
            tokio::time::sleep(LOOK).await;
            if self.desk.empty().await {
                continue;
            }
            for r in self.store.claim().await.unwrap_or_default() {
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
        let mut last = (false, BTreeSet::new());
        loop {
            tokio::time::sleep(FOLLOW).await;
            let served = self.served();
            let ids: BTreeSet<String> = self.posted().await.into_iter().map(|a| a.id).collect();
            let seen = (served, ids);
            if seen != last {
                self.bus.emit(Event::Queue { size: self.asks().await.len() });
                last = seen;
            }
        }
    }

    pub async fn posted(&self) -> Vec<Ask> {
        if !self.served() {
            return Vec::new();
        }
        let cut = now().saturating_sub(self.desk.life());
        self.store.posted().await.unwrap_or_default().into_iter().filter(|a| a.at > cut).collect()
    }

    pub async fn rule(&self, id: &str, ok: bool, sql: Option<&str>) -> Result<()> {
        if !self.store.rule(id, ok, sql).await? {
            return Err(Error::Msg("o pedido não está mais na fila: expirou ou já foi decidido".into()));
        }
        let end = tokio::time::Instant::now() + PATIENCE;
        while tokio::time::Instant::now() < end {
            tokio::time::sleep(Duration::from_millis(100)).await;
            if self.store.claimed(id).await.unwrap_or(false) {
                return Ok(());
            }
        }
        match self.store.withdraw(id).await {
            Ok(true) => Err(Error::Msg("o serviço do dumb.db não respondeu. Nada foi executado; tente de novo ou reinicie o serviço.".into())),
            Ok(false) => Ok(()),
            Err(_) => Err(Error::Msg("não deu para confirmar se o serviço executou o pedido. Veja na atividade antes de repetir.".into())),
        }
    }
}
