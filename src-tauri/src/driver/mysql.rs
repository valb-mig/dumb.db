use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use sqlx::mysql::{MySql, MySqlConnectOptions, MySqlPool, MySqlPoolOptions, MySqlQueryResult, MySqlRow, MySqlSslMode};
use sqlx::{Decode, Row, TypeInfo, ValueRef};

use super::{Driver, Mode};
use super::exec::{self, Kit, at, num, opt, yes};
use crate::dialect::{Dialect, Mysql};
use crate::domain::cell::{Cell, Kind};
use crate::domain::conn::Conn;
use crate::domain::edit::Step;
use crate::domain::grid::Grid;
use crate::domain::schema::{Column, Fk, Index, Shape, Table, Target, opts};
use crate::err::Result;

impl Kit for MySql {
    fn cell(row: &MySqlRow, i: usize) -> Cell {
        let Ok(v) = row.try_get_raw(i) else { return Cell::Null };
        if v.is_null() {
            return Cell::Null;
        }
        let bin = Kind::of(v.type_info().name()) == Kind::Bytes;
        match <&[u8] as Decode<MySql>>::decode(v) {
            Ok(b) if bin => Cell::bytes(b),
            Ok(b) => std::str::from_utf8(b).map(Cell::text).unwrap_or_else(|_| Cell::bytes(b)),
            Err(_) => Cell::Null,
        }
    }

    fn affected(r: &MySqlQueryResult) -> u64 {
        r.rows_affected()
    }
}

pub struct My {
    pool: MySqlPool,
    dialect: Arc<Mysql>,
}

impl My {
    pub async fn open(c: &Conn, pass: Option<String>) -> Result<Self> {
        let mut o = MySqlConnectOptions::new()
            .host(&c.host)
            .port(c.port)
            .username(&c.user)
            .charset("utf8mb4")
            .timezone(None)
            .pipes_as_concat(false)
            .no_engine_substitution(false)
            .ssl_mode(if c.tls { MySqlSslMode::Required } else { MySqlSslMode::Disabled });
        if let Some(p) = pass {
            o = o.password(&p);
        }
        if let Some(db) = c.db.as_deref().filter(|d| !d.is_empty()) {
            o = o.database(db);
        }
        let pool = MySqlPoolOptions::new()
            .max_connections(4)
            .acquire_timeout(Duration::from_secs(10))
            .connect_with(o)
            .await?;
        let mode = exec::rows(&pool, "SELECT @@SESSION.sql_mode".into()).await?;
        let backslash = !mode.first().map(|r| at(r, 0)).unwrap_or_default().contains("NO_BACKSLASH_ESCAPES");
        Ok(My { pool, dialect: Arc::new(Mysql { backslash }) })
    }

    async fn rows(&self, sql: String) -> Result<exec::Rows> {
        exec::rows(&self.pool, sql).await
    }

    fn lit(&self, s: &str) -> String {
        self.dialect.text(s)
    }
}

#[async_trait]
impl Driver for My {
    fn dialect(&self) -> Arc<dyn Dialect> {
        self.dialect.clone()
    }

    async fn version(&self) -> Result<String> {
        Ok(self.rows("SELECT VERSION()".into()).await?.first().map(|r| at(r, 0)).unwrap_or_default())
    }

    async fn dbs(&self) -> Result<Vec<String>> {
        Ok(self.rows("SHOW DATABASES".into()).await?.iter().map(|r| at(r, 0)).collect())
    }

    async fn tables(&self, db: &str) -> Result<Vec<Table>> {
        let sql = format!(
            "SELECT t.TABLE_NAME, t.TABLE_TYPE = 'VIEW', t.TABLE_ROWS, t.DATA_LENGTH + t.INDEX_LENGTH, \
             COALESCE(e.TRANSACTIONS, 'YES') FROM information_schema.TABLES t \
             LEFT JOIN information_schema.ENGINES e ON e.ENGINE = t.ENGINE \
             WHERE t.TABLE_SCHEMA = {} ORDER BY t.TABLE_NAME",
            self.lit(db)
        );
        Ok(self
            .rows(sql)
            .await?
            .iter()
            .map(|r| Table { name: at(r, 0), view: yes(r, 1), rows: num(r, 2), size: num(r, 3), tx: yes(r, 4) })
            .collect())
    }

    async fn shape(&self, t: &Target) -> Result<Shape> {
        let w = format!("TABLE_SCHEMA = {} AND TABLE_NAME = {}", self.lit(&t.db), self.lit(&t.table));
        let cols = self
            .rows(format!(
                "SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLUMN_KEY, EXTRA, COLUMN_COMMENT \
                 FROM information_schema.COLUMNS WHERE {w} ORDER BY ORDINAL_POSITION"
            ))
            .await?;
        let columns = cols
            .iter()
            .map(|r| Column {
                name: at(r, 0),
                ty: at(r, 1),
                null: yes(r, 2),
                default: opt(r, 3),
                pk: at(r, 4) == "PRI",
                auto: at(r, 5).contains("auto_increment"),
                comment: opt(r, 6).filter(|c| !c.is_empty()),
                opts: opts(&at(r, 1)),
            })
            .collect();
        let stats = self
            .rows(format!(
                "SELECT INDEX_NAME, COLUMN_NAME, NON_UNIQUE FROM information_schema.STATISTICS \
                 WHERE {w} ORDER BY INDEX_NAME = 'PRIMARY' DESC, INDEX_NAME, SEQ_IN_INDEX"
            ))
            .await?;
        let mut indexes: Vec<Index> = Vec::new();
        for r in &stats {
            let name = at(r, 0);
            match indexes.last_mut().filter(|i| i.name == name) {
                Some(i) => i.cols.push(at(r, 1)),
                None => indexes.push(Index { primary: name == "PRIMARY", unique: at(r, 2) == "0", cols: vec![at(r, 1)], name }),
            }
        }
        let keys = self
            .rows(format!(
                "SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME \
                 FROM information_schema.KEY_COLUMN_USAGE WHERE {w} AND REFERENCED_TABLE_NAME IS NOT NULL \
                 ORDER BY CONSTRAINT_NAME, ORDINAL_POSITION"
            ))
            .await?;
        let mut fks: Vec<Fk> = Vec::new();
        for r in &keys {
            let name = at(r, 0);
            match fks.last_mut().filter(|f| f.name == name) {
                Some(f) => {
                    f.cols.push(at(r, 1));
                    f.refs.push(at(r, 3));
                }
                None => fks.push(Fk { name, cols: vec![at(r, 1)], table: at(r, 2), refs: vec![at(r, 3)] }),
            }
        }
        let ddl = self
            .rows(format!("SHOW CREATE TABLE {}", self.dialect.target(t)))
            .await?
            .first()
            .map(|r| at(r, 1))
            .unwrap_or_default();
        Ok(Shape { columns, indexes, fks, ddl })
    }

    async fn run(&self, db: Option<&str>, sql: &str, mode: Mode) -> Result<Vec<Grid>> {
        let mut pre = Vec::new();
        if let Some(d) = db {
            pre.push(format!("USE {}", self.dialect.quote(d)));
        }
        let mut post = Vec::new();
        if mode.ro {
            pre.push("START TRANSACTION /*!50605 READ ONLY */".into());
            post.push("ROLLBACK".into());
        }
        if mode == Mode::AGENT {
            pre.push("/*!50708 SET SESSION MAX_EXECUTION_TIME = 30000 */".into());
            post.push("/*!50708 SET SESSION MAX_EXECUTION_TIME = 0 */".into());
        }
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
