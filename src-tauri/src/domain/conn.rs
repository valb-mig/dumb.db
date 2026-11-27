use serde::{Deserialize, Serialize};

use super::engine::Engine;
use super::perm::Policy;
use super::perm::sql::Scan;

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Spot {
    pub db: String,
    pub table: String,
    pub col: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Conn {
    pub id: String,
    pub name: String,
    pub engine: Engine,
    #[serde(default)]
    pub host: String,
    #[serde(default)]
    pub port: u16,
    #[serde(default)]
    pub user: String,
    pub db: Option<String>,
    pub path: Option<String>,
    #[serde(default)]
    pub tls: bool,
    pub color: Option<String>,
    #[serde(default)]
    pub policy: Policy,
    #[serde(default)]
    pub mask: Vec<Spot>,
}

impl Conn {
    pub fn home<'a>(&'a self, db: Option<&'a str>) -> Option<&'a str> {
        let db = db.filter(|d| !d.is_empty());
        match self.engine {
            Engine::Mysql => db.or(self.db.as_deref().filter(|d| !d.is_empty())),
            Engine::Postgres => Some(db.unwrap_or("public")),
            Engine::Sqlite => Some("main"),
        }
    }

    pub fn reach<'a>(&'a self, db: Option<&'a str>, s: &'a Scan) -> Vec<&'a str> {
        let mut v: Vec<&str> = self
            .home(db)
            .into_iter()
            .chain(db.filter(|d| !d.is_empty()))
            .chain(s.dbs.iter().chain(&s.hops).map(String::as_str))
            .collect();
        v.sort();
        v.dedup();
        v
    }

    pub fn masked(&self, db: &str, table: &str, col: &str) -> bool {
        self.mask.iter().any(|s| s.db == db && s.table.eq_ignore_ascii_case(table) && s.col.eq_ignore_ascii_case(col))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::perm::sql::scan;

    fn conn(engine: Engine, db: Option<&str>) -> Conn {
        Conn {
            id: "c".into(),
            name: "c".into(),
            engine,
            host: String::new(),
            port: 0,
            user: String::new(),
            db: db.map(str::to_string),
            path: None,
            tls: false,
            color: None,
            policy: Policy::default(),
            mask: vec![],
        }
    }

    #[test]
    fn mysql_without_banco_runs_in_the_connection_default() {
        let c = conn(Engine::Mysql, Some("acme"));
        assert_eq!(c.home(None), Some("acme"));
        assert_eq!(c.home(Some("analytics")), Some("analytics"));
        assert_eq!(conn(Engine::Mysql, Some("")).home(None), None);
    }

    #[test]
    fn postgres_without_banco_lands_in_public_and_sqlite_in_main() {
        assert_eq!(conn(Engine::Postgres, Some("app")).home(None), Some("public"));
        assert_eq!(conn(Engine::Postgres, None).home(Some("vendas")), Some("vendas"));
        assert_eq!(conn(Engine::Sqlite, None).home(Some("aux")), Some("main"));
    }

    #[test]
    fn qualified_table_brings_its_database_into_the_check() {
        let c = conn(Engine::Mysql, Some("acme"));
        let s = scan(Engine::Mysql, "SELECT * FROM clientes c JOIN cofre.senhas s ON s.id = c.id");
        assert_eq!(c.reach(None, &s), vec!["acme", "cofre"]);
    }
}
