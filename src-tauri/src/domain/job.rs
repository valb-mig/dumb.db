use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use super::perm::Op;
use super::schema::Fk;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum How {
    None,
    Insert,
    Wipe,
    Ignore,
    Replace,
    Upsert,
}

impl How {
    pub fn ops(self) -> Vec<Op> {
        match self {
            How::None => vec![],
            How::Insert | How::Ignore => vec![Op::Insert],
            How::Wipe => vec![Op::Delete, Op::Insert],
            How::Replace => vec![Op::Delete, Op::Insert],
            How::Upsert => vec![Op::Insert, Op::Update],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Dest {
    Conn { id: String, db: String },
    File { path: String },
    Text,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Job {
    pub id: String,
    pub conn: String,
    pub db: String,
    pub tables: Vec<String>,
    #[serde(default)]
    pub drop_db: bool,
    #[serde(default)]
    pub create_db: bool,
    #[serde(default)]
    pub drop_table: bool,
    #[serde(default)]
    pub create_table: bool,
    pub how: How,
    #[serde(default)]
    pub kb: u64,
    pub dest: Dest,
}

impl Job {
    pub fn ops(&self) -> Vec<Op> {
        let mut v = self.how.ops();
        if self.drop_db || self.create_db || self.drop_table || self.create_table {
            v.push(Op::Alter);
        }
        v.sort();
        v.dedup();
        v
    }
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Report {
    pub tables: Vec<(String, u64)>,
    pub text: Option<String>,
    pub ms: u64,
}

pub fn order(tables: &[String], fks: &BTreeMap<String, Vec<Fk>>) -> Vec<String> {
    let set: BTreeSet<&str> = tables.iter().map(String::as_str).collect();
    let mut out: Vec<String> = Vec::with_capacity(tables.len());
    let mut seen = BTreeSet::new();
    fn visit<'a>(t: &'a str, set: &BTreeSet<&'a str>, fks: &'a BTreeMap<String, Vec<Fk>>, seen: &mut BTreeSet<&'a str>, out: &mut Vec<String>) {
        if !seen.insert(t) {
            return;
        }
        for f in fks.get(t).into_iter().flatten() {
            if f.table != t && set.contains(f.table.as_str()) {
                visit(&f.table, set, fks, seen, out);
            }
        }
        out.push(t.to_string());
    }
    for t in tables {
        visit(t, &set, fks, &mut seen, &mut out);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fk(table: &str) -> Fk {
        Fk { name: format!("fk_{table}"), cols: vec!["x".into()], table: table.into(), refs: vec!["id".into()] }
    }

    #[test]
    fn parents_are_copied_before_children() {
        let mut fks = BTreeMap::new();
        fks.insert("parcelas".to_string(), vec![fk("pedidos")]);
        fks.insert("pedidos".to_string(), vec![fk("clientes")]);
        let got = order(&["parcelas".into(), "pedidos".into(), "clientes".into()], &fks);
        assert_eq!(got, vec!["clientes", "pedidos", "parcelas"]);
    }

    #[test]
    fn reference_outside_the_selection_is_ignored_and_cycles_end() {
        let mut fks = BTreeMap::new();
        fks.insert("a".to_string(), vec![fk("b"), fk("fora")]);
        fks.insert("b".to_string(), vec![fk("a")]);
        assert_eq!(order(&["a".into(), "b".into()], &fks).len(), 2);
    }

    #[test]
    fn wipe_needs_delete_and_create_needs_alter() {
        let j = Job {
            id: "j".into(),
            conn: "prod".into(),
            db: "acme".into(),
            tables: vec![],
            drop_db: false,
            create_db: false,
            drop_table: false,
            create_table: true,
            how: How::Wipe,
            kb: 1024,
            dest: Dest::Text,
        };
        assert_eq!(j.ops(), vec![Op::Insert, Op::Delete, Op::Alter]);
    }
}
