mod lex;
mod mysql;
mod pg;
mod sqlite;

use std::sync::Arc;

pub use mysql::Mysql;
pub use pg::Pg;
pub use sqlite::Sqlite;

use crate::domain::cell::Cell;
use crate::domain::edit::{Batch, Change, Pairs, Step};
use crate::domain::engine::Engine;
use crate::domain::job::How;
use crate::domain::schema::Target;

#[derive(Debug, Clone, Default, serde::Deserialize)]
pub struct Page {
    pub filter: Option<String>,
    pub sort: Option<(String, bool)>,
    pub limit: u64,
    pub offset: u64,
}

pub trait Dialect: Send + Sync {
    fn engine(&self) -> Engine;

    fn quote(&self, id: &str) -> String {
        format!("\"{}\"", id.replace('"', "\"\""))
    }

    fn text(&self, s: &str) -> String {
        format!("'{}'", s.replace('\'', "''"))
    }

    fn hex(&self, h: &str) -> String {
        format!("X'{h}'")
    }

    fn blank(&self, t: &Target) -> String {
        format!("INSERT INTO {} DEFAULT VALUES", self.target(t))
    }

    fn lit(&self, c: &Cell) -> String {
        match c {
            Cell::Null => "NULL".into(),
            Cell::Text(s) => self.text(s),
            Cell::Bytes { hex } => self.hex(hex),
        }
    }

    fn target(&self, t: &Target) -> String {
        format!("{}.{}", self.quote(&t.db), self.quote(&t.table))
    }

    fn select(&self, t: &Target, filter: Option<&str>, sort: Option<&(String, bool)>) -> String {
        let mut s = format!("SELECT * FROM {}", self.target(t));
        if let Some(f) = filter.map(str::trim).filter(|f| !f.is_empty()) {
            s += &format!(" WHERE {f}");
        }
        if let Some((col, asc)) = sort {
            s += &format!(" ORDER BY {} {}", self.quote(col), if *asc { "ASC" } else { "DESC" });
        }
        s
    }

    fn page(&self, t: &Target, p: &Page) -> String {
        self.select(t, p.filter.as_deref(), p.sort.as_ref()) + &format!(" LIMIT {} OFFSET {}", p.limit, p.offset)
    }

    fn cond(&self, key: &Pairs) -> String {
        key.iter()
            .map(|(k, v)| match v {
                Cell::Null => format!("{} IS NULL", self.quote(k)),
                _ => format!("{} = {}", self.quote(k), self.lit(v)),
            })
            .collect::<Vec<_>>()
            .join(" AND ")
    }

    fn change(&self, t: &Target, c: &Change) -> String {
        let tb = self.target(t);
        match c {
            Change::Update { key, set } => {
                let s = set.iter().map(|(k, v)| format!("{} = {}", self.quote(k), self.lit(v))).collect::<Vec<_>>();
                format!("UPDATE {tb} SET {} WHERE {}", s.join(", "), self.cond(key))
            }
            Change::Insert { row } if row.is_empty() => self.blank(t),
            Change::Insert { row } => {
                let cols = row.iter().map(|(k, _)| self.quote(k)).collect::<Vec<_>>();
                let vals = row.iter().map(|(_, v)| self.lit(v)).collect::<Vec<_>>();
                format!("INSERT INTO {tb} ({}) VALUES ({})", cols.join(", "), vals.join(", "))
            }
            Change::Delete { key } => format!("DELETE FROM {tb} WHERE {}", self.cond(key)),
        }
    }

    fn count(&self, t: &Target, keys: &[&Pairs]) -> String {
        let tb = self.target(t);
        let q = keys.iter().map(|k| format!("(SELECT COUNT(*) FROM {tb} WHERE {})", self.cond(k))).collect::<Vec<_>>();
        format!("SELECT {}", q.join(", "))
    }

    fn steps(&self, b: &Batch) -> Vec<Step> {
        b.changes.iter().map(|c| Step { sql: self.change(&b.target, c), want: c.want() }).collect()
    }

    fn split(&self, sql: &str) -> Vec<String> {
        lex::split(sql, self.engine())
    }

    fn enter(&self, _db: &str) -> Option<String> {
        None
    }

    fn fence(&self, db: &str) -> Option<String> {
        self.enter(db)
    }

    fn retarget(&self, ddl: &str, _from: &str, _to: &str) -> String {
        ddl.to_string()
    }

    fn create_db(&self, db: &str) -> Option<String> {
        Some(format!("CREATE SCHEMA IF NOT EXISTS {}", self.quote(db)))
    }

    fn drop_db(&self, db: &str) -> Option<String> {
        Some(format!("DROP SCHEMA IF EXISTS {} CASCADE", self.quote(db)))
    }

    fn drop_table(&self, t: &Target) -> String {
        format!("DROP TABLE IF EXISTS {}", self.target(t))
    }

    fn wipe(&self, t: &Target) -> String {
        format!("DELETE FROM {}", self.target(t))
    }

    fn load(&self) -> (Vec<String>, Vec<String>) {
        (vec![], vec![])
    }

    fn head(&self, how: How) -> &'static str {
        match how {
            How::Ignore => "INSERT OR IGNORE INTO",
            How::Replace => "INSERT OR REPLACE INTO",
            _ => "INSERT INTO",
        }
    }

    fn tail(&self, how: How, cols: &[String], pk: &[String]) -> String {
        match how {
            How::Upsert if !pk.is_empty() => {
                let set = cols.iter().filter(|c| !pk.contains(c)).map(|c| format!("{0} = excluded.{0}", self.quote(c))).collect::<Vec<_>>();
                let keys = pk.iter().map(|k| self.quote(k)).collect::<Vec<_>>().join(", ");
                if set.is_empty() {
                    format!(" ON CONFLICT ({keys}) DO NOTHING")
                } else {
                    format!(" ON CONFLICT ({keys}) DO UPDATE SET {}", set.join(", "))
                }
            }
            _ => String::new(),
        }
    }

    fn inserts(&self, t: &Target, cols: &[String], rows: &[Vec<Cell>], how: How, pk: &[String], kb: u64) -> Vec<String> {
        self.fill(&self.target(t), cols, rows, how, pk, kb)
    }

    fn fill(&self, into: &str, cols: &[String], rows: &[Vec<Cell>], how: How, pk: &[String], kb: u64) -> Vec<String> {
        let head = format!(
            "{} {} ({}) VALUES ",
            self.head(how),
            into,
            cols.iter().map(|c| self.quote(c)).collect::<Vec<_>>().join(", ")
        );
        let tail = self.tail(how, cols, pk);
        let max = (kb as usize) * 1024;
        let mut out = Vec::new();
        let mut cur = String::new();
        for r in rows {
            let v = format!("({})", r.iter().map(|c| self.lit(c)).collect::<Vec<_>>().join(", "));
            if !cur.is_empty() && (max == 0 || cur.len() + v.len() + 2 > max) {
                out.push(format!("{head}{cur}{tail}"));
                cur.clear();
            }
            if !cur.is_empty() {
                cur.push_str(", ");
            }
            cur.push_str(&v);
        }
        if !cur.is_empty() {
            out.push(format!("{head}{cur}{tail}"));
        }
        out
    }
}

pub fn soft(ddl: &str) -> String {
    ddl.replacen("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1)
        .replace("CREATE INDEX ", "CREATE INDEX IF NOT EXISTS ")
        .replace("CREATE UNIQUE INDEX ", "CREATE UNIQUE INDEX IF NOT EXISTS ")
        .replace("IF NOT EXISTS IF NOT EXISTS ", "IF NOT EXISTS ")
}

pub fn of(engine: Engine) -> Arc<dyn Dialect> {
    match engine {
        Engine::Mysql => Arc::new(Mysql { backslash: true }),
        Engine::Postgres => Arc::new(Pg),
        Engine::Sqlite => Arc::new(Sqlite),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t() -> Target {
        Target { db: "acme".into(), table: "pedidos".into() }
    }

    fn pair(k: &str, v: &str) -> (String, Cell) {
        (k.into(), Cell::text(v))
    }

    #[test]
    fn edited_cell_updates_by_primary_key() {
        let c = Change::Update { key: vec![pair("id_pedido", "2")], set: vec![pair("atualizado_em", "2026-11-11 10:20:00")] };
        assert_eq!(
            Mysql { backslash: true }.change(&t(), &c),
            "UPDATE `acme`.`pedidos` SET `atualizado_em` = '2026-11-11 10:20:00' WHERE `id_pedido` = '2'"
        );
    }

    #[test]
    fn typed_quote_cannot_break_out() {
        let c = Change::Update { key: vec![pair("id", "1")], set: vec![pair("nome", "x'; DROP TABLE t; --")] };
        let sql = Pg.change(&t(), &c);
        assert!(sql.contains("'x''; DROP TABLE t; --'"));
    }

    #[test]
    fn mysql_backslash_is_escaped_only_when_server_uses_it() {
        assert_eq!(Mysql { backslash: true }.text(r"C:\temp\'x"), r"'C:\\temp\\''x'");
        assert_eq!(Mysql { backslash: false }.text(r"C:\temp"), r"'C:\temp'");
    }

    #[test]
    fn null_key_uses_is_null() {
        let c = Change::Delete { key: vec![("a".into(), Cell::Null), pair("b", "1")] };
        assert_eq!(Sqlite.change(&t(), &c), "DELETE FROM \"acme\".\"pedidos\" WHERE \"a\" IS NULL AND \"b\" = '1'");
    }

    #[test]
    fn new_empty_row_uses_defaults() {
        let c = Change::Insert { row: vec![] };
        assert_eq!(Mysql { backslash: true }.change(&t(), &c), "INSERT INTO `acme`.`pedidos` () VALUES ()");
        assert_eq!(Pg.change(&t(), &c), "INSERT INTO \"acme\".\"pedidos\" DEFAULT VALUES");
    }

    #[test]
    fn binary_values_go_as_hex() {
        assert_eq!(Mysql { backslash: true }.lit(&Cell::bytes(&[0xde, 0xad])), "X'dead'");
        assert_eq!(Pg.lit(&Cell::bytes(&[0xde, 0xad])), "'\\xdead'");
    }

    #[test]
    fn big_insert_is_split_by_size() {
        let rows: Vec<Vec<Cell>> = (0..100).map(|i| vec![Cell::text(i.to_string()), Cell::text("x".repeat(40))]).collect();
        let cols = vec!["id".to_string(), "nome".to_string()];
        let one = Mysql { backslash: true }.inserts(&t(), &cols, &rows, How::Insert, &[], 0);
        assert_eq!(one.len(), 100);
        let few = Mysql { backslash: true }.inserts(&t(), &cols, &rows, How::Insert, &[], 1);
        assert!(few.len() > 1 && few.len() < 10);
        assert!(few.iter().all(|s| s.len() <= 1024 + 80));
    }

    #[test]
    fn data_modes_follow_each_engine() {
        let rows = vec![vec![Cell::text("1"), Cell::text("a")]];
        let cols = vec!["id".to_string(), "nome".to_string()];
        let pk = vec!["id".to_string()];
        let my = Mysql { backslash: true };
        assert!(my.inserts(&t(), &cols, &rows, How::Ignore, &pk, 1024)[0].starts_with("INSERT IGNORE INTO"));
        assert!(my.inserts(&t(), &cols, &rows, How::Replace, &pk, 1024)[0].starts_with("REPLACE INTO"));
        assert!(my.inserts(&t(), &cols, &rows, How::Upsert, &pk, 1024)[0].ends_with("ON DUPLICATE KEY UPDATE `nome` = VALUES(`nome`)"));
        assert!(Pg.inserts(&t(), &cols, &rows, How::Ignore, &pk, 1024)[0].ends_with("ON CONFLICT DO NOTHING"));
        assert!(Pg.inserts(&t(), &cols, &rows, How::Upsert, &pk, 1024)[0].ends_with("ON CONFLICT (\"id\") DO UPDATE SET \"nome\" = excluded.\"nome\""));
        assert!(Sqlite.inserts(&t(), &cols, &rows, How::Replace, &pk, 1024)[0].starts_with("INSERT OR REPLACE INTO"));
    }

    #[test]
    fn existing_table_is_kept_when_only_creating() {
        assert_eq!(soft("CREATE TABLE `t` (id INT);\nCREATE INDEX i ON t (id)"), "CREATE TABLE IF NOT EXISTS `t` (id INT);\nCREATE INDEX IF NOT EXISTS i ON t (id)");
    }

    #[test]
    fn postgres_ddl_moves_to_the_target_schema() {
        let ddl = "CREATE TABLE \"public\".\"t\" (id integer DEFAULT nextval('public.t_id_seq'::regclass));\nCREATE INDEX i ON public.t USING btree (id);";
        let got = Pg.retarget(ddl, "public", "copia");
        assert!(got.contains("\"copia\".\"t\""));
        assert!(got.contains("ON copia.t"));
        assert!(got.contains("'copia.t_id_seq'"));
    }

    #[test]
    fn page_applies_filter_sort_and_window() {
        let p = Page { filter: Some(" vendedor_id = 1943 ".into()), sort: Some(("criado_em".into(), false)), limit: 1000, offset: 2000 };
        assert_eq!(
            Mysql { backslash: true }.page(&t(), &p),
            "SELECT * FROM `acme`.`pedidos` WHERE vendedor_id = 1943 ORDER BY `criado_em` DESC LIMIT 1000 OFFSET 2000"
        );
    }

    #[test]
    fn deletes_and_updates_expect_one_row() {
        let b = Batch {
            target: t(),
            changes: vec![Change::Insert { row: vec![pair("a", "1")] }, Change::Delete { key: vec![pair("id", "7")] }],
        };
        let wants: Vec<_> = Pg.steps(&b).into_iter().map(|s| s.want).collect();
        assert_eq!(wants, vec![None, Some(1)]);
    }
}
