use std::collections::HashMap;
use std::sync::Arc;

use tokio::sync::{Mutex, OnceCell};

use crate::domain::conn::Conn;
use crate::domain::engine::Engine;
use crate::driver::{self, Driver};
use crate::err::Result;
use crate::store::secret;

type Slot = Arc<OnceCell<Arc<dyn Driver>>>;

#[derive(Default)]
pub struct Hub {
    live: Mutex<HashMap<String, Slot>>,
}

impl Hub {
    pub async fn get(&self, c: &Conn) -> Result<Arc<dyn Driver>> {
        let slot = self.live.lock().await.entry(c.id.clone()).or_default().clone();
        let d = slot
            .get_or_try_init(|| async {
                let pass = if c.engine == Engine::Sqlite { None } else { secret::get(c.id.clone()).await };
                driver::open(c, pass).await
            })
            .await?;
        Ok(d.clone())
    }

    pub async fn close(&self) {
        let all: Vec<Slot> = self.live.lock().await.drain().map(|(_, s)| s).collect();
        for d in all.iter().filter_map(|s| s.get()) {
            d.close().await;
        }
    }

    pub async fn drop(&self, id: &str) {
        let slot = self.live.lock().await.remove(id);
        if let Some(d) = slot.and_then(|s| s.get().cloned()) {
            d.close().await;
        }
    }
}
