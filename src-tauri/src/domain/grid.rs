use serde::{Deserialize, Serialize};

use super::cell::{Cell, Kind};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Origin {
    pub table: String,
    pub col: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Col {
    pub name: String,
    pub ty: String,
    pub kind: Kind,
    pub origin: Option<Origin>,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Grid {
    pub sql: String,
    pub cols: Vec<Col>,
    pub rows: Vec<Vec<Cell>>,
    pub affected: Option<u64>,
    pub ms: u64,
}
