pub mod secret;

use std::path::Path;

use serde::{Deserialize, Serialize};
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePool, SqlitePoolOptions};

use crate::domain::agent::{Ask, Note};
use crate::domain::conn::Conn;
use crate::err::{Error, Result};

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS conns (id TEXT PRIMARY KEY, pos INTEGER NOT NULL DEFAULT 0, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, conn TEXT NOT NULL, db TEXT, sql TEXT NOT NULL, at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')), ms INTEGER, ok INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS asks (id TEXT PRIMARY KEY, body TEXT NOT NULL, ok INTEGER, sql TEXT);
CREATE INDEX IF NOT EXISTS history_conn ON history (conn, id DESC);
";

const OLD: &str = "com.valbmig.dumpdb";
const KEEP: i64 = 200;
const BUSY: std::time::Duration = std::time::Duration::from_secs(30);

pub fn adopt(dir: &Path) {
    let old = dir.with_file_name(OLD);
    if !dir.exists() && old.is_dir() {
        let _ = std::fs::rename(old, dir);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct Entry {
    pub id: i64,
    pub conn: String,
    pub db: Option<String>,
    pub sql: String,
    pub at: String,
    pub ms: Option<i64>,
    pub ok: bool,
}

#[derive(Debug, sqlx::FromRow)]
pub struct Ruling {
    pub id: String,
    pub ok: bool,
    pub sql: Option<String>,
}

pub struct Store {
    pool: SqlitePool,
}

impl Store {
    pub async fn open(path: &Path) -> Result<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| Error::Msg(e.to_string()))?;
        }
        let o = SqliteConnectOptions::new().filename(path).create_if_missing(true).journal_mode(SqliteJournalMode::Wal).busy_timeout(BUSY);
        let pool = SqlitePoolOptions::new().max_connections(2).connect_with(o).await?;
        sqlx::raw_sql(SCHEMA).execute(&pool).await?;
        Ok(Store { pool })
    }

    pub async fn conns(&self) -> Result<Vec<Conn>> {
        let rows: Vec<(String,)> = sqlx::query_as("SELECT body FROM conns ORDER BY pos, rowid").fetch_all(&self.pool).await?;
        Ok(rows.into_iter().filter_map(|(b,)| serde_json::from_str(&b).ok()).collect())
    }

    pub async fn conn(&self, id: &str) -> Result<Conn> {
        let row: Option<(String,)> = sqlx::query_as("SELECT body FROM conns WHERE id = ?").bind(id).fetch_optional(&self.pool).await?;
        let (b,) = row.ok_or_else(|| Error::NoConn(id.into()))?;
        serde_json::from_str(&b).map_err(|e| Error::Msg(e.to_string()))
    }

    pub async fn save(&self, c: &Conn) -> Result<()> {
        let body = serde_json::to_string(c).map_err(|e| Error::Msg(e.to_string()))?;
        sqlx::query(
            "INSERT INTO conns (id, pos, body) VALUES (?, (SELECT COALESCE(MAX(pos), 0) + 1 FROM conns), ?) \
             ON CONFLICT (id) DO UPDATE SET body = excluded.body",
        )
        .bind(&c.id)
        .bind(body)
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    pub async fn remove(&self, id: &str) -> Result<()> {
        sqlx::query("DELETE FROM conns WHERE id = ?").bind(id).execute(&self.pool).await?;
        Ok(())
    }

    pub async fn order(&self, ids: &[String]) -> Result<()> {
        let mut tx = self.pool.begin().await?;
        for (i, id) in ids.iter().enumerate() {
            sqlx::query("UPDATE conns SET pos = ? WHERE id = ?").bind(i as i64).bind(id).execute(&mut *tx).await?;
        }
        tx.commit().await?;
        Ok(())
    }

    pub async fn note(&self, conn: &str, db: Option<&str>, sql: &str, ms: Option<u64>, ok: bool) -> Result<()> {
        sqlx::query("INSERT INTO history (conn, db, sql, ms, ok) VALUES (?, ?, ?, ?, ?)")
            .bind(conn)
            .bind(db)
            .bind(sql)
            .bind(ms.map(|m| m as i64))
            .bind(ok)
            .execute(&self.pool)
            .await?;
        Ok(())
    }

    pub async fn history(&self, conn: &str, limit: i64) -> Result<Vec<Entry>> {
        Ok(sqlx::query_as("SELECT id, conn, db, sql, at, ms, ok FROM history WHERE conn = ? ORDER BY id DESC LIMIT ?")
            .bind(conn)
            .bind(limit)
            .fetch_all(&self.pool)
            .await?)
    }

    pub async fn log(&self, n: &Note) -> Result<()> {
        let body = serde_json::to_string(n).map_err(|e| Error::Msg(e.to_string()))?;
        sqlx::query("INSERT INTO notes (body) VALUES (?)").bind(body).execute(&self.pool).await?;
        sqlx::query("DELETE FROM notes WHERE id <= (SELECT MAX(id) FROM notes) - ?").bind(KEEP).execute(&self.pool).await?;
        Ok(())
    }

    pub async fn logs(&self) -> Result<Vec<Note>> {
        let rows: Vec<(String,)> = sqlx::query_as("SELECT body FROM notes ORDER BY id DESC").fetch_all(&self.pool).await?;
        Ok(rows.into_iter().filter_map(|(b,)| serde_json::from_str(&b).ok()).collect())
    }

    pub async fn post(&self, a: &Ask) -> Result<()> {
        let body = serde_json::to_string(a).map_err(|e| Error::Msg(e.to_string()))?;
        sqlx::query("INSERT OR REPLACE INTO asks (id, body) VALUES (?, ?)").bind(&a.id).bind(body).execute(&self.pool).await?;
        Ok(())
    }

    pub async fn posted(&self) -> Result<Vec<Ask>> {
        let rows: Vec<(String,)> = sqlx::query_as("SELECT body FROM asks WHERE ok IS NULL ORDER BY rowid").fetch_all(&self.pool).await?;
        Ok(rows.into_iter().filter_map(|(b,)| serde_json::from_str(&b).ok()).collect())
    }

    pub async fn unpost(&self, id: &str) -> Result<()> {
        sqlx::query("DELETE FROM asks WHERE id = ?").bind(id).execute(&self.pool).await?;
        Ok(())
    }

    pub async fn rule(&self, id: &str, ok: bool, sql: Option<&str>) -> Result<bool> {
        let q = "UPDATE asks SET ok = ?, sql = ? WHERE id = ? AND ok IS NULL";
        Ok(sqlx::query(q).bind(ok).bind(sql).bind(id).execute(&self.pool).await?.rows_affected() > 0)
    }

    pub async fn claim(&self) -> Result<Vec<Ruling>> {
        Ok(sqlx::query_as("DELETE FROM asks WHERE ok IS NOT NULL RETURNING id, ok, sql").fetch_all(&self.pool).await?)
    }

    pub async fn claimed(&self, id: &str) -> Result<bool> {
        Ok(sqlx::query("SELECT 1 FROM asks WHERE id = ? AND ok IS NOT NULL").bind(id).fetch_optional(&self.pool).await?.is_none())
    }

    pub async fn withdraw(&self, id: &str) -> Result<bool> {
        let q = "UPDATE asks SET ok = NULL, sql = NULL WHERE id = ? AND ok IS NOT NULL";
        Ok(sqlx::query(q).bind(id).execute(&self.pool).await?.rows_affected() > 0)
    }

    pub async fn wipe(&self) -> Result<()> {
        sqlx::query("DELETE FROM asks").execute(&self.pool).await?;
        Ok(())
    }

    pub async fn get(&self, key: &str) -> Result<Option<String>> {
        let row: Option<(String,)> = sqlx::query_as("SELECT value FROM kv WHERE key = ?").bind(key).fetch_optional(&self.pool).await?;
        Ok(row.map(|(v,)| v))
    }

    pub async fn set(&self, key: &str, value: &str) -> Result<()> {
        sqlx::query("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
            .bind(key)
            .bind(value)
            .execute(&self.pool)
            .await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::engine::Engine;
    use crate::domain::perm::Policy;

    fn conn(id: &str) -> Conn {
        Conn {
            id: id.into(),
            name: format!("acme · {id}"),
            engine: Engine::Mysql,
            host: "10.0.0.1".into(),
            port: 3306,
            user: "root".into(),
            db: None,
            path: None,
            tls: false,
            color: Some("#ef4444".into()),
            policy: Policy::default(),
            mask: vec![],
        }
    }

    #[tokio::test]
    async fn connections_survive_restart_in_order() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        {
            let s = Store::open(&path).await.unwrap();
            s.save(&conn("prod")).await.unwrap();
            s.save(&conn("local")).await.unwrap();
            s.order(&["local".into(), "prod".into()]).await.unwrap();
        }
        let s = Store::open(&path).await.unwrap();
        let ids: Vec<_> = s.conns().await.unwrap().into_iter().map(|c| c.id).collect();
        assert_eq!(ids, vec!["local", "prod"]);
    }

    #[tokio::test]
    async fn editing_a_connection_keeps_its_place() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open(&dir.path().join("app.db")).await.unwrap();
        s.save(&conn("prod")).await.unwrap();
        s.save(&conn("local")).await.unwrap();
        let mut c = conn("prod");
        c.name = "acme · produção".into();
        s.save(&c).await.unwrap();
        let all = s.conns().await.unwrap();
        assert_eq!(all[0].name, "acme · produção");
        assert_eq!(all.len(), 2);
    }

    #[tokio::test]
    async fn connections_saved_before_the_rename_come_along() {
        let root = tempfile::tempdir().unwrap();
        let old = root.path().join(OLD);
        Store::open(&old.join("app.db")).await.unwrap().save(&conn("prod")).await.unwrap();
        let dir = root.path().join("com.valbmig.dumbdb");
        adopt(&dir);
        let s = Store::open(&dir.join("app.db")).await.unwrap();
        assert_eq!(s.conns().await.unwrap()[0].id, "prod");
        assert!(!old.exists());
    }

    #[tokio::test]
    async fn agent_activity_survives_restart_newest_first_and_keeps_the_last_200() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        let note = |i: u64| Note {
            at: i,
            client: "claude-code".into(),
            tool: "consultar".into(),
            conn: "acme · prod".into(),
            db: None,
            text: format!("SELECT {i}"),
            tag: None,
            bad: false,
        };
        {
            let s = Store::open(&path).await.unwrap();
            for i in 1..=205 {
                s.log(&note(i)).await.unwrap();
            }
        }
        let all = Store::open(&path).await.unwrap().logs().await.unwrap();
        assert_eq!(all.len(), 200);
        assert_eq!(all[0].text, "SELECT 205");
        assert_eq!(all[199].text, "SELECT 6");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn window_and_service_writing_at_the_same_time_lose_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        let mut all = Vec::new();
        for who in 0..4 {
            let s = Store::open(&path).await.unwrap();
            all.push(tokio::spawn(async move {
                for i in 0..25 {
                    s.history("prod", 5).await.unwrap();
                    s.note("prod", None, &format!("{who}-{i}"), None, true).await.unwrap();
                }
            }));
        }
        for t in all {
            t.await.unwrap();
        }
        assert_eq!(Store::open(&path).await.unwrap().history("prod", 200).await.unwrap().len(), 100);
    }

    #[tokio::test]
    async fn history_is_per_connection_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open(&dir.path().join("app.db")).await.unwrap();
        s.note("prod", Some("acme"), "SELECT 1", Some(3), true).await.unwrap();
        s.note("prod", Some("acme"), "SELECT 2", None, false).await.unwrap();
        s.note("local", None, "SELECT 3", Some(1), true).await.unwrap();
        let h = s.history("prod", 10).await.unwrap();
        assert_eq!(h.iter().map(|e| e.sql.as_str()).collect::<Vec<_>>(), vec!["SELECT 2", "SELECT 1"]);
        assert!(!h[0].ok);
    }
}
