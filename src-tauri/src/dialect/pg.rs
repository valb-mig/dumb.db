use super::Dialect;
use crate::domain::engine::Engine;
use crate::domain::job::How;

pub struct Pg;

impl Dialect for Pg {
    fn engine(&self) -> Engine {
        Engine::Postgres
    }

    fn hex(&self, h: &str) -> String {
        format!("'\\x{h}'")
    }

    fn enter(&self, db: &str) -> Option<String> {
        Some(format!("SET search_path TO {}, public", self.quote(db)))
    }

    fn fence(&self, db: &str) -> Option<String> {
        Some(format!("SET LOCAL search_path TO {}", self.quote(db)))
    }

    fn retarget(&self, ddl: &str, from: &str, to: &str) -> String {
        let (qf, qt) = (self.quote(from), self.quote(to));
        ddl.replace(&format!("{qf}."), &format!("{qt}."))
            .replace(&format!("ON {from}."), &format!("ON {to}."))
            .replace(&format!("'{from}."), &format!("'{to}."))
            .replace(&format!("REFERENCES {from}."), &format!("REFERENCES {to}."))
    }

    fn head(&self, _how: How) -> &'static str {
        "INSERT INTO"
    }

    fn tail(&self, how: How, cols: &[String], pk: &[String]) -> String {
        match how {
            How::Ignore => " ON CONFLICT DO NOTHING".into(),
            How::Upsert | How::Replace if !pk.is_empty() => {
                let set = cols.iter().filter(|c| !pk.contains(c)).map(|c| format!("{0} = excluded.{0}", self.quote(c))).collect::<Vec<_>>();
                let keys = pk.iter().map(|k| self.quote(k)).collect::<Vec<_>>().join(", ");
                if set.is_empty() { format!(" ON CONFLICT ({keys}) DO NOTHING") } else { format!(" ON CONFLICT ({keys}) DO UPDATE SET {}", set.join(", ")) }
            }
            _ => String::new(),
        }
    }
}
