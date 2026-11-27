pub mod sql;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::err::{Error, Result};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Read,
    Tx,
    Update,
    Insert,
    Delete,
    Alter,
}

impl Op {
    pub fn writes(self) -> bool {
        !matches!(self, Op::Read | Op::Tx)
    }

    pub fn label(self) -> &'static str {
        match self {
            Op::Read => "leitura",
            Op::Tx => "controle de transação",
            Op::Update => "update",
            Op::Insert => "insert",
            Op::Delete => "delete",
            Op::Alter => "alter",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Allow {
    pub update: bool,
    pub insert: bool,
    pub delete: bool,
    pub alter: bool,
}

impl Allow {
    pub fn all() -> Self {
        Allow { update: true, insert: true, delete: true, alter: true }
    }

    pub fn has(&self, op: Op) -> bool {
        match op {
            Op::Read | Op::Tx => true,
            Op::Update => self.update,
            Op::Insert => self.insert,
            Op::Delete => self.delete,
            Op::Alter => self.alter,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Agent {
    pub expose: bool,
    pub approve: bool,
    pub allow: Allow,
}

impl Default for Agent {
    fn default() -> Self {
        Agent { expose: false, approve: true, allow: Allow::default() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Rules {
    pub me: Allow,
    pub agent: Agent,
}

impl Default for Rules {
    fn default() -> Self {
        Rules { me: Allow::all(), agent: Agent::default() }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Actor {
    Me,
    Agent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Verdict {
    Allow,
    Queue,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Policy {
    pub base: Rules,
    #[serde(default)]
    pub dbs: BTreeMap<String, Rules>,
}

impl Policy {
    pub fn rules(&self, db: Option<&str>) -> &Rules {
        db.and_then(|d| self.dbs.get(d).or_else(|| self.dbs.iter().find(|(k, _)| k.eq_ignore_ascii_case(d)).map(|(_, r)| r))).unwrap_or(&self.base)
    }

    pub fn each<'a>(&'a self, dbs: &[&'a str]) -> Vec<(Option<&'a str>, &'a Rules)> {
        if dbs.is_empty() {
            return vec![(None, &self.base)];
        }
        dbs.iter().map(|d| (Some(*d), self.rules(Some(d)))).collect()
    }

    pub fn check(&self, who: Actor, dbs: &[&str], ops: &[Op]) -> Result<Verdict> {
        let mut v = Verdict::Allow;
        for (db, r) in self.each(dbs) {
            if one(r, who, db, ops)? == Verdict::Queue {
                v = Verdict::Queue;
            }
        }
        Ok(v)
    }
}

fn one(r: &Rules, who: Actor, db: Option<&str>, ops: &[Op]) -> Result<Verdict> {
    let place = db.map(|d| format!(" em {d}")).unwrap_or_default();
    match who {
        Actor::Me => match ops.iter().find(|op| !r.me.has(**op)) {
            Some(op) => Err(Error::Denied(format!("{} desligado para você{place}", op.label()))),
            None => Ok(Verdict::Allow),
        },
        Actor::Agent => {
            if !r.agent.expose {
                return Err(Error::Denied(match db {
                    Some(d) => format!("banco {d} não exposto ao agente"),
                    None => "conexão não exposta ao agente".into(),
                }));
            }
            if let Some(op) = ops.iter().find(|op| **op == Op::Tx || !r.agent.allow.has(**op)) {
                return Err(Error::Denied(format!("{} desligado para o agente{place}", op.label())));
            }
            Ok(if r.agent.approve { Verdict::Queue } else { Verdict::Allow })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prod() -> Policy {
        let mut p = Policy::default();
        p.base.me = Allow { update: true, insert: true, delete: false, alter: false };
        p.base.agent = Agent { expose: true, approve: true, allow: Allow { update: true, ..Allow::default() } };
        p
    }

    #[test]
    fn me_blocked_from_delete_in_prod() {
        let e = prod().check(Actor::Me, &["acme"], &[Op::Delete]).unwrap_err();
        assert_eq!(e.to_string(), "delete desligado para você em acme");
    }

    #[test]
    fn me_can_read_and_control_tx_always() {
        let mut p = prod();
        p.base.me = Allow::default();
        assert_eq!(p.check(Actor::Me, &[], &[Op::Tx, Op::Read]).unwrap(), Verdict::Allow);
    }

    #[test]
    fn agent_write_goes_to_queue() {
        assert_eq!(prod().check(Actor::Agent, &[], &[Op::Read, Op::Update]).unwrap(), Verdict::Queue);
    }

    #[test]
    fn agent_select_also_waits_in_queue() {
        assert_eq!(prod().check(Actor::Agent, &[], &[Op::Read]).unwrap(), Verdict::Queue);
    }

    #[test]
    fn without_approval_agent_reads_and_writes_at_once() {
        let mut p = prod();
        p.base.agent.approve = false;
        assert_eq!(p.check(Actor::Agent, &[], &[Op::Read]).unwrap(), Verdict::Allow);
        assert_eq!(p.check(Actor::Agent, &[], &[Op::Update]).unwrap(), Verdict::Allow);
    }

    #[test]
    fn agent_never_controls_tx() {
        assert!(prod().check(Actor::Agent, &[], &[Op::Tx]).is_err());
    }

    #[test]
    fn hidden_connection_refuses_agent() {
        let p = Policy::default();
        let e = p.check(Actor::Agent, &[], &[Op::Read]).unwrap_err();
        assert!(e.to_string().contains("não exposta"));
    }

    #[test]
    fn database_override_wins_over_connection() {
        let mut p = prod();
        p.dbs.insert("sandbox".into(), Rules::default());
        assert!(p.check(Actor::Me, &["sandbox"], &[Op::Delete, Op::Alter]).is_ok());
        assert!(p.check(Actor::Me, &["acme"], &[Op::Delete]).is_err());
    }

    fn split() -> Policy {
        let mut p = prod();
        p.base.agent.approve = false;
        let mut cofre = p.base;
        cofre.agent.expose = false;
        let mut fila = p.base;
        fila.agent.approve = true;
        p.dbs.insert("cofre".into(), cofre);
        p.dbs.insert("fila".into(), fila);
        p
    }

    #[test]
    fn touching_a_hidden_database_from_an_open_one_is_refused() {
        let e = split().check(Actor::Agent, &["acme", "cofre"], &[Op::Read]).unwrap_err();
        assert_eq!(e.to_string(), "banco cofre não exposto ao agente");
    }

    #[test]
    fn strictest_database_sets_the_verdict() {
        let p = split();
        assert_eq!(p.check(Actor::Agent, &["acme"], &[Op::Read]).unwrap(), Verdict::Allow);
        assert_eq!(p.check(Actor::Agent, &["acme", "fila"], &[Op::Read]).unwrap(), Verdict::Queue);
        let e = p.check(Actor::Agent, &["acme", "fila"], &[Op::Delete]).unwrap_err();
        assert!(e.to_string().starts_with("delete desligado para o agente em"), "{e}");
    }

    #[test]
    fn database_rule_holds_whatever_the_case_the_agent_writes() {
        assert!(split().check(Actor::Agent, &["COFRE"], &[Op::Read]).is_err());
    }
}
