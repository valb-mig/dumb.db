mod exec;
mod mysql;
mod pg;
mod sqlite;

use std::sync::Arc;

use async_trait::async_trait;

use tokio::sync::mpsc::Sender;

use crate::dialect::Dialect;
use crate::domain::cell::Cell;
use crate::domain::conn::Conn;
use crate::domain::edit::{Batch, Change, Pairs, Step};
use crate::domain::engine::Engine;
use crate::domain::grid::Grid;
use crate::domain::schema::{Shape, Table, Target};
use crate::err::{Error, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mode {
    pub ro: bool,
    pub origin: bool,
}

impl Mode {
    pub const WRITE: Mode = Mode { ro: false, origin: false };
    pub const READ: Mode = Mode { ro: true, origin: false };
    pub const AGENT: Mode = Mode { ro: true, origin: true };
}

#[async_trait]
pub trait Driver: Send + Sync {
    fn dialect(&self) -> Arc<dyn Dialect>;
    async fn version(&self) -> Result<String>;
    async fn dbs(&self) -> Result<Vec<String>>;
    async fn tables(&self, db: &str) -> Result<Vec<Table>>;
    async fn shape(&self, t: &Target) -> Result<Shape>;
    async fn run(&self, db: Option<&str>, sql: &str, mode: Mode) -> Result<Vec<Grid>>;
    async fn apply(&self, pre: &[String], steps: &[Step], post: &[String]) -> Result<Vec<u64>>;
    async fn save(&self, b: &Batch) -> Result<Vec<u64>> {
        let keyed: Vec<&Change> = b.changes.iter().filter(|c| c.key().is_some()).collect();
        for part in keyed.chunks(100) {
            let keys: Vec<&Pairs> = part.iter().filter_map(|c| c.key()).collect();
            let g = self.run(None, &self.dialect().count(&b.target, &keys), Mode::READ).await?;
            let row = g.first().and_then(|g| g.rows.first()).ok_or_else(|| Error::Msg("sem resultado".into()))?;
            for (c, n) in part.iter().zip(row) {
                let n = match n {
                    Cell::Text(s) => s.parse::<u64>().ok(),
                    _ => None,
                };
                if n != c.want() {
                    let sql = self.dialect().change(&b.target, c);
                    return Err(Error::Conflict(format!("esperava {} linha, há {}: {sql}", c.want().unwrap_or(0), n.unwrap_or(0))));
                }
            }
        }
        self.apply(&[], &self.dialect().steps(b), &[]).await
    }
    async fn dump(&self, sql: String, tx: Sender<Vec<Vec<Cell>>>) -> Result<u64>;
    async fn close(&self);
}

pub async fn open(c: &Conn, pass: Option<String>) -> Result<Arc<dyn Driver>> {
    Ok(match c.engine {
        Engine::Mysql => Arc::new(mysql::My::open(c, pass).await?),
        Engine::Postgres => Arc::new(pg::Pg::open(c, pass).await?),
        Engine::Sqlite => Arc::new(sqlite::Lite::open(c).await?),
    })
}
