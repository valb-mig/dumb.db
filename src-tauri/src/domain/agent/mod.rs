pub mod guard;

use serde::{Deserialize, Serialize};

use super::cell::Cell;
use super::perm::Op;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Ask {
    pub id: String,
    pub client: String,
    pub conn: String,
    pub name: String,
    pub db: Option<String>,
    pub sql: String,
    pub why: Option<String>,
    pub ops: Vec<Op>,
    pub rows: Option<i64>,
    pub limit: Option<u64>,
    pub at: u64,
}

impl Ask {
    pub fn tool(&self) -> &'static str {
        if self.limit.is_some() { "consultar" } else { "executar" }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Answer {
    pub cols: Vec<String>,
    pub rows: Vec<Vec<Cell>>,
    pub affected: Option<u64>,
    pub cut: bool,
    pub masked: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Outcome {
    Done { affected: Vec<u64> },
    #[serde(rename = "done")]
    Read { results: Vec<Answer> },
    Waiting { id: String },
    Refused,
    Expired { reason: String },
    Failed { error: String },
}

impl Outcome {
    pub fn ok(&self) -> bool {
        matches!(self, Outcome::Done { .. } | Outcome::Read { .. })
    }

    pub fn tag(&self) -> String {
        match self {
            Outcome::Done { affected } => format!("{} linhas", affected.iter().sum::<u64>()),
            Outcome::Read { results } => {
                let n: usize = results.iter().map(|a| a.rows.len()).sum();
                let m: Vec<_> = results.iter().flat_map(|a| a.masked.clone()).collect();
                if m.is_empty() { format!("{n} linhas") } else { format!("{n} linhas · {} mascarado", m.join(", ")) }
            }
            Outcome::Waiting { .. } => "na fila".into(),
            Outcome::Refused => "recusado por você".into(),
            Outcome::Expired { .. } => "expirou sem decisão".into(),
            Outcome::Failed { error } => format!("falhou: {error}"),
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Reply {
    #[serde(flatten)]
    pub out: Outcome,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub edited: Option<String>,
}

impl From<Outcome> for Reply {
    fn from(out: Outcome) -> Self {
        Reply { out, edited: None }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Note {
    pub at: u64,
    pub client: String,
    pub tool: String,
    pub conn: String,
    pub db: Option<String>,
    pub text: String,
    pub tag: Option<String>,
    pub bad: bool,
}

pub fn now() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
