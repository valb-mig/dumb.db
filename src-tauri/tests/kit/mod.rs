#![allow(dead_code)]

use std::sync::Arc;

use dumb_db_lib::domain::conn::Conn;
use dumb_db_lib::domain::engine::Engine;
use dumb_db_lib::domain::perm::Policy;
use dumb_db_lib::domain::schema::Target;
use dumb_db_lib::driver::{self, Driver, Mode};

pub struct Db {
    pub name: &'static str,
    pub engine: Engine,
    pub d: Arc<dyn Driver>,
    pub db: String,
    _dir: Option<tempfile::TempDir>,
}

fn conn(engine: Engine, env: &str, db: &str) -> Option<(Conn, String)> {
    let v = std::env::var(env).ok()?;
    let p: Vec<&str> = v.split(':').collect();
    let c = Conn {
        id: env.into(),
        name: env.into(),
        engine,
        host: p[0].into(),
        port: p[1].parse().ok()?,
        user: p[2].into(),
        db: Some(db.into()),
        path: None,
        tls: false,
        color: None,
        policy: Policy::default(),
        mask: vec![],
    };
    Some((c, p[3].into()))
}

pub async fn engines() -> Vec<Db> {
    let mut out = Vec::new();
    for (name, env) in [("mysql", "DUMB_MYSQL"), ("mysql55", "DUMB_MYSQL55")] {
        if let Some((c, pass)) = conn(Engine::Mysql, env, "acme") {
            let d = driver::open(&c, Some(pass)).await.expect(name);
            out.push(Db { name, engine: Engine::Mysql, d, db: "acme".into(), _dir: None });
        }
    }
    if let Some((c, pass)) = conn(Engine::Postgres, "DUMB_PG", "blog") {
        let d = driver::open(&c, Some(pass)).await.expect("pg");
        out.push(Db { name: "postgres", engine: Engine::Postgres, d, db: "public".into(), _dir: None });
    }
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("notas.sqlite");
    std::fs::File::create(&path).unwrap();
    let c = Conn {
        id: "lite".into(),
        name: "notas.sqlite".into(),
        engine: Engine::Sqlite,
        host: String::new(),
        port: 0,
        user: String::new(),
        db: None,
        path: Some(path.to_string_lossy().into()),
        tls: false,
        color: None,
        policy: Policy::default(),
        mask: vec![],
    };
    let d = driver::open(&c, None).await.expect("sqlite");
    out.push(Db { name: "sqlite", engine: Engine::Sqlite, d, db: "main".into(), _dir: Some(dir) });
    out
}

impl Db {
    pub fn target(&self, table: &str) -> Target {
        Target { db: self.db.clone(), table: table.into() }
    }

    pub fn name_of(&self, table: &str) -> String {
        self.d.dialect().target(&self.target(table))
    }

    pub async fn seed(&self, table: &str) -> Target {
        let t = self.name_of(table);
        let ddl = match self.engine {
            Engine::Mysql => format!(
                "CREATE TABLE {t} (id INT NOT NULL AUTO_INCREMENT PRIMARY KEY, nome VARCHAR(60) NULL, \
                 valor DECIMAL(12,2) NULL, grande BIGINT UNSIGNED NULL, quando DATETIME NULL, \
                 bin VARBINARY(8) NULL, cpfcnpj VARCHAR(14) NULL) DEFAULT CHARSET=latin1"
            ),
            Engine::Postgres => format!(
                "CREATE TABLE {t} (id serial PRIMARY KEY, nome varchar(60), valor numeric(12,2), \
                 grande numeric(20), quando timestamp, bin bytea, cpfcnpj varchar(14))"
            ),
            Engine::Sqlite => format!(
                "CREATE TABLE {t} (id INTEGER PRIMARY KEY, nome TEXT, valor NUMERIC, grande INTEGER, \
                 quando TEXT, bin BLOB, cpfcnpj TEXT)"
            ),
        };
        let (big, bin) = match self.engine {
            Engine::Mysql => ("18446744073709551615", "X'dead'"),
            Engine::Postgres => ("18446744073709551615", "'\\xdead'"),
            Engine::Sqlite => ("9223372036854775807", "X'dead'"),
        };
        let sql = format!(
            "DROP TABLE IF EXISTS {t}; {ddl}; \
             INSERT INTO {t} (nome, valor, grande, quando, bin, cpfcnpj) VALUES \
             ('Rascunho', 10.50, {big}, '2012-08-17 09:46:06', {bin}, '11111111111'), \
             ('Promoção', NULL, 1, NULL, NULL, '22222222222')"
        );
        self.d.run(None, &sql, Mode::WRITE).await.unwrap_or_else(|e| panic!("{}: {e}", self.name));
        self.target(table)
    }

    pub async fn count(&self, table: &str) -> String {
        let g = self.d.run(None, &format!("SELECT COUNT(*) FROM {}", self.name_of(table)), Mode::READ).await.unwrap();
        match &g[0].rows[0][0] {
            dumb_db_lib::domain::cell::Cell::Text(s) => s.clone(),
            c => panic!("{c:?}"),
        }
    }
}

pub struct Dest {
    pub d: Arc<dyn Driver>,
    pub db: String,
    _dir: Option<tempfile::TempDir>,
}

impl Db {
    pub async fn dest(&self) -> Dest {
        match self.engine {
            Engine::Mysql => {
                let _ = self.d.run(None, "CREATE DATABASE IF NOT EXISTS acme_local", Mode::WRITE).await;
                Dest { d: self.d.clone(), db: "acme_local".into(), _dir: None }
            }
            Engine::Postgres => {
                let _ = self.d.run(None, "CREATE SCHEMA IF NOT EXISTS copia", Mode::WRITE).await;
                Dest { d: self.d.clone(), db: "copia".into(), _dir: None }
            }
            Engine::Sqlite => {
                let dir = tempfile::tempdir().unwrap();
                let path = dir.path().join("destino.sqlite");
                std::fs::File::create(&path).unwrap();
                let c = Conn {
                    id: "dest".into(),
                    name: "destino.sqlite".into(),
                    engine: Engine::Sqlite,
                    host: String::new(),
                    port: 0,
                    user: String::new(),
                    db: None,
                    path: Some(path.to_string_lossy().into()),
                    tls: false,
                    color: None,
                    policy: Policy::default(),
                    mask: vec![],
                };
                Dest { d: driver::open(&c, None).await.unwrap(), db: "main".into(), _dir: Some(dir) }
            }
        }
    }
}

impl Dest {
    pub fn name_of(&self, table: &str) -> String {
        self.d.dialect().target(&Target { db: self.db.clone(), table: table.into() })
    }

    pub async fn rows(&self, sql: &str) -> Vec<Vec<dumb_db_lib::domain::cell::Cell>> {
        self.d.run(None, sql, Mode::READ).await.unwrap().remove(0).rows
    }
}
