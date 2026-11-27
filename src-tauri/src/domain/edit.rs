use serde::{Deserialize, Serialize};

use super::cell::Cell;
use super::perm::Op;
use super::schema::Target;

pub type Pairs = Vec<(String, Cell)>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "lowercase")]
pub enum Change {
    Update { key: Pairs, set: Pairs },
    Insert { row: Pairs },
    Delete { key: Pairs },
}

impl Change {
    pub fn op(&self) -> Op {
        match self {
            Change::Update { .. } => Op::Update,
            Change::Insert { .. } => Op::Insert,
            Change::Delete { .. } => Op::Delete,
        }
    }

    pub fn key(&self) -> Option<&Pairs> {
        match self {
            Change::Update { key, .. } | Change::Delete { key } => Some(key),
            Change::Insert { .. } => None,
        }
    }

    pub fn want(&self) -> Option<u64> {
        match self {
            Change::Insert { .. } => None,
            _ => Some(1),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Batch {
    pub target: Target,
    pub changes: Vec<Change>,
}

impl Batch {
    pub fn ops(&self) -> Vec<Op> {
        let mut v: Vec<Op> = self.changes.iter().map(Change::op).collect();
        v.sort_by_key(|o| *o as u8);
        v.dedup();
        v
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub sql: String,
    pub want: Option<u64>,
}
