use super::Dialect;
use crate::domain::engine::Engine;
use crate::domain::job::How;
use crate::domain::schema::Target;

pub struct Mysql {
    pub backslash: bool,
}

impl Dialect for Mysql {
    fn engine(&self) -> Engine {
        Engine::Mysql
    }

    fn quote(&self, id: &str) -> String {
        format!("`{}`", id.replace('`', "``"))
    }

    fn text(&self, s: &str) -> String {
        let mut out = String::with_capacity(s.len() + 2);
        out.push('\'');
        for ch in s.chars() {
            match ch {
                '\'' => out.push_str("''"),
                '\\' if self.backslash => out.push_str("\\\\"),
                '\0' if self.backslash => out.push_str("\\0"),
                _ => out.push(ch),
            }
        }
        out.push('\'');
        out
    }

    fn blank(&self, t: &Target) -> String {
        format!("INSERT INTO {} () VALUES ()", self.target(t))
    }

    fn enter(&self, db: &str) -> Option<String> {
        Some(format!("USE {}", self.quote(db)))
    }

    fn create_db(&self, db: &str) -> Option<String> {
        Some(format!("CREATE DATABASE IF NOT EXISTS {}", self.quote(db)))
    }

    fn drop_db(&self, db: &str) -> Option<String> {
        Some(format!("DROP DATABASE IF EXISTS {}", self.quote(db)))
    }

    fn load(&self) -> (Vec<String>, Vec<String>) {
        (
            vec![
                "SET @dump_fk = @@SESSION.FOREIGN_KEY_CHECKS, @dump_mode = @@SESSION.sql_mode".into(),
                "SET SESSION FOREIGN_KEY_CHECKS = 0, SESSION sql_mode = 'NO_AUTO_VALUE_ON_ZERO'".into(),
            ],
            vec!["SET SESSION FOREIGN_KEY_CHECKS = @dump_fk, SESSION sql_mode = @dump_mode".into()],
        )
    }

    fn head(&self, how: How) -> &'static str {
        match how {
            How::Ignore => "INSERT IGNORE INTO",
            How::Replace => "REPLACE INTO",
            _ => "INSERT INTO",
        }
    }

    fn tail(&self, how: How, cols: &[String], pk: &[String]) -> String {
        if how != How::Upsert {
            return String::new();
        }
        let set = cols.iter().filter(|c| !pk.contains(c)).map(|c| format!("{0} = VALUES({0})", self.quote(c))).collect::<Vec<_>>();
        let set = if set.is_empty() { cols.iter().map(|c| format!("{0} = {0}", self.quote(c))).collect() } else { set };
        format!(" ON DUPLICATE KEY UPDATE {}", set.join(", "))
    }
}
