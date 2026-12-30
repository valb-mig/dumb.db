pub mod agent;
pub mod browse;
pub mod conns;
pub mod data;
pub mod export;
mod hub;
pub mod migrate;
pub mod query;
mod relay;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::AtomicBool;

use tokio::sync::Mutex;

use hub::Hub;

use crate::bus::Bus;
use crate::domain::conn::Conn;
use crate::driver::Driver;
use crate::err::Result;
use crate::store::Store;

pub struct App {
    pub store: Store,
    pub hub: Hub,
    pub bus: Bus,
    pub desk: agent::Desk,
    pub server: Mutex<crate::mcp::Server>,
    pub headless: bool,
    dir: PathBuf,
    jobs: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl App {
    pub async fn open(dir: &Path) -> Result<Self> {
        Ok(App {
            store: Store::open(&dir.join("app.db")).await?,
            hub: Hub::default(),
            bus: Bus::default(),
            desk: agent::Desk::default(),
            server: Mutex::default(),
            headless: false,
            dir: dir.to_path_buf(),
            jobs: Mutex::default(),
        })
    }

    pub async fn live(&self, id: &str) -> Result<(Conn, Arc<dyn Driver>)> {
        let c = self.store.conn(id).await?;
        let d = self.hub.get(&c).await?;
        Ok((c, d))
    }
}
