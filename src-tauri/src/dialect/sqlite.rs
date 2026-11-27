use super::Dialect;
use crate::domain::engine::Engine;

pub struct Sqlite;

impl Dialect for Sqlite {
    fn engine(&self) -> Engine {
        Engine::Sqlite
    }

    fn create_db(&self, _db: &str) -> Option<String> {
        None
    }

    fn drop_db(&self, _db: &str) -> Option<String> {
        None
    }
}
