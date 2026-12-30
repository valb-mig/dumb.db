use serde::Serialize;

use super::App;
use crate::bus::Event;
use crate::domain::conn::Conn;
use crate::driver;
use crate::err::Result;
use crate::store::secret;

#[derive(Debug, Serialize)]
pub struct Overview {
    pub version: String,
    pub dbs: Vec<String>,
}

impl App {
    pub async fn conns(&self) -> Result<Vec<Conn>> {
        self.store.conns().await
    }

    pub async fn save(&self, mut c: Conn, pass: Option<String>) -> Result<Conn> {
        if c.id.is_empty() {
            c.id = uuid::Uuid::new_v4().to_string();
        }
        if c.port == 0 {
            c.port = c.engine.port();
        }
        if let Some(p) = pass {
            secret::set(c.id.clone(), p).await?;
        }
        self.store.save(&c).await?;
        self.hub.drop(&c.id).await;
        self.bus.emit(Event::Conns);
        Ok(c)
    }

    pub async fn remove(&self, id: &str) -> Result<()> {
        for a in self.asks().await.into_iter().filter(|a| a.conn == id) {
            let _ = self.decide(&a.id, false, None).await;
        }
        self.store.remove(id).await?;
        self.hub.drop(id).await;
        self.bus.emit(Event::Conns);
        tokio::spawn(secret::drop(id.to_string()));
        Ok(())
    }

    pub async fn probe(&self, c: Conn, pass: Option<String>) -> Result<String> {
        let pass = match pass {
            Some(p) => Some(p),
            None if !c.id.is_empty() => secret::get(c.id.clone()).await,
            None => None,
        };
        let d = driver::open(&c, pass).await?;
        let v = d.version().await;
        d.close().await;
        v
    }

    pub async fn connect(&self, id: &str) -> Result<Overview> {
        let (_, d) = self.live(id).await?;
        Ok(Overview { version: d.version().await?, dbs: d.dbs().await? })
    }

    pub async fn disconnect(&self, id: &str) {
        self.hub.drop(id).await;
    }
}
