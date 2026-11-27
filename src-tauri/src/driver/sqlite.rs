use std::sync::Arc;

use async_trait::async_trait;
use sqlx::sqlite::{Sqlite, SqliteConnectOptions, SqlitePool, SqlitePoolOptions, SqliteQueryResult, SqliteRow};
use sqlx::{Decode, Row, TypeInfo, ValueRef};

use super::{Driver, Mode};
use super::exec::{self, Kit, at, num, opt, yes};
use crate::dialect::{self, Dialect};
use crate::domain::cell::Cell;
use crate::domain::conn::Conn;
use crate::domain::edit::Step;
use crate::domain::engine::Engine;
use crate::domain::grid::Grid;
use crate::domain::schema::{Column, Fk, Index, Shape, Table, Target};
use crate::err::{Error, Result};

impl Kit for Sqlite {
    fn cell(row: &SqliteRow, i: usize) -> Cell {
        let Ok(v) = row.try_get_raw(i) else { return Cell::Null };
        if v.is_null() {
            return Cell::Null;
        }
        match v.type_info().name() {
            "INTEGER" => <i64 as Decode<Sqlite>>::decode(v).map(|n| Cell::text(n.to_string())),
            "REAL" => <f64 as Decode<Sqlite>>::decode(v).map(|n| Cell::text(n.to_string())),
            "BLOB" => <&[u8] as Decode<Sqlite>>::decode(v).map(Cell::bytes),
            _ => <&str as Decode<Sqlite>>::decode(v).map(Cell::text),
        }
        .unwrap_or(Cell::Null)
    }

    fn affected(r: &SqliteQueryResult) -> u64 {
        r.rows_affected()
    }
}

pub struct Lite {
    pool: SqlitePool,
    dialect: Arc<dyn Dialect>,
}

impl Lite {
    pub async fn open(c: &Conn) -> Result<Self> {
        let path = c.path.as_deref().filter(|p| !p.is_empty()).ok_or_else(|| Error::Msg("arquivo SQLite não informado".into()))?;
        let o = SqliteConnectOptions::new().filename(path).create_if_missing(false).foreign_keys(true);
        let pool = SqlitePoolOptions::new().max_connections(4).connect_with(o).await?;
        Ok(Lite { pool, dialect: dialect::of(Engine::Sqlite) })
    }

    async fn rows(&self, sql: String) -> Result<exec::Rows> {
        exec::rows(&self.pool, sql).await
    }

    fn args(&self, t: &Target) -> String {
        format!("{}, {}", self.dialect.text(&t.table), self.dialect.text(&t.db))
    }
}

#[async_trait]
impl Driver for Lite {
    fn dialect(&self) -> Arc<dyn Dialect> {
        self.dialect.clone()
    }

    async fn version(&self) -> Result<String> {
        Ok(self.rows("SELECT sqlite_version()".into()).await?.first().map(|r| at(r, 0)).unwrap_or_default())
    }

    async fn dbs(&self) -> Result<Vec<String>> {
        let rows = self.rows("SELECT name FROM pragma_database_list WHERE name <> 'temp' ORDER BY seq".into()).await?;
        Ok(rows.iter().map(|r| at(r, 0)).collect())
    }

    async fn tables(&self, db: &str) -> Result<Vec<Table>> {
        let sql = format!(
            "SELECT name, type = 'view' FROM {}.sqlite_master WHERE type IN ('table', 'view') \
             AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name",
            self.dialect.quote(db)
        );
        Ok(self
            .rows(sql)
            .await?
            .iter()
            .map(|r| Table { name: at(r, 0), view: yes(r, 1), rows: None, size: None, tx: true })
            .collect())
    }

    async fn shape(&self, t: &Target) -> Result<Shape> {
        let a = self.args(t);
        let info = self.rows(format!("SELECT name, type, \"notnull\", dflt_value, pk FROM pragma_table_info({a})")).await?;
        let single = info.iter().filter(|r| num(r, 4).unwrap_or(0) > 0).count() == 1;
        let columns = info
            .iter()
            .map(|r| {
                let pk = num(r, 4).unwrap_or(0) > 0;
                Column {
                    name: at(r, 0),
                    ty: at(r, 1),
                    null: !yes(r, 2),
                    default: opt(r, 3),
                    pk,
                    auto: pk && single && at(r, 1).eq_ignore_ascii_case("INTEGER"),
                    comment: None,
                    opts: vec![],
                }
            })
            .collect();
        let list = self.rows(format!("SELECT name, \"unique\", origin FROM pragma_index_list({a})")).await?;
        let mut indexes = Vec::new();
        for r in &list {
            let name = at(r, 0);
            let cols = self
                .rows(format!("SELECT name FROM pragma_index_info({}, {}) ORDER BY seqno", self.dialect.text(&name), self.dialect.text(&t.db)))
                .await?;
            indexes.push(Index { unique: yes(r, 1), primary: at(r, 2) == "pk", cols: cols.iter().map(|c| at(c, 0)).collect(), name });
        }
        let pk: Vec<String> = info.iter().filter(|r| num(r, 4).unwrap_or(0) > 0).map(|r| at(r, 0)).collect();
        if !pk.is_empty() && !indexes.iter().any(|i: &Index| i.primary) {
            indexes.insert(0, Index { name: "PRIMARY".into(), cols: pk, unique: true, primary: true });
        }
        let keys = self.rows(format!("SELECT id, \"table\", \"from\", \"to\" FROM pragma_foreign_key_list({a}) ORDER BY id, seq")).await?;
        let mut fks: Vec<Fk> = Vec::new();
        for r in &keys {
            let name = format!("fk_{}", at(r, 0));
            match fks.last_mut().filter(|f| f.name == name) {
                Some(f) => {
                    f.cols.push(at(r, 2));
                    f.refs.push(at(r, 3));
                }
                None => fks.push(Fk { name, table: at(r, 1), cols: vec![at(r, 2)], refs: vec![at(r, 3)] }),
            }
        }
        let ddl = self
            .rows(format!(
                "SELECT sql FROM {}.sqlite_master WHERE tbl_name = {} AND sql IS NOT NULL ORDER BY type = 'table' DESC, name",
                self.dialect.quote(&t.db),
                self.dialect.text(&t.table)
            ))
            .await?
            .iter()
            .map(|r| format!("{};", at(r, 0)))
            .collect::<Vec<_>>()
            .join("\n");
        Ok(Shape { columns, indexes, fks, ddl })
    }

    async fn run(&self, _db: Option<&str>, sql: &str, mode: Mode) -> Result<Vec<Grid>> {
        let (pre, post) = if mode.ro {
            (vec!["PRAGMA query_only = ON".to_string()], vec!["PRAGMA query_only = OFF".to_string()])
        } else {
            (vec![], vec![])
        };
        exec::run(&self.pool, pre, self.dialect.split(sql), post, mode.origin).await
    }

    async fn apply(&self, pre: &[String], steps: &[Step], post: &[String]) -> Result<Vec<u64>> {
        exec::apply(&self.pool, pre, steps, post).await
    }

    async fn dump(&self, sql: String, tx: tokio::sync::mpsc::Sender<Vec<Vec<Cell>>>) -> Result<u64> {
        exec::dump(&self.pool, sql, tx, 500).await
    }

    async fn close(&self) {
        self.pool.close().await;
    }
}
