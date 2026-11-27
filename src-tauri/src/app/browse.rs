use super::App;
use crate::domain::schema::{Shape, Table, Target};
use crate::err::Result;

impl App {
    pub async fn tables(&self, id: &str, db: &str) -> Result<Vec<Table>> {
        self.live(id).await?.1.tables(db).await
    }

    pub async fn shape(&self, id: &str, t: &Target) -> Result<Shape> {
        self.live(id).await?.1.shape(t).await
    }
}
