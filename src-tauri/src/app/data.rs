use super::App;
use crate::dialect::Page;
use crate::domain::edit::{Batch, Change};
use crate::domain::grid::Grid;
use crate::domain::perm::{Actor, sql};
use crate::domain::schema::Target;
use crate::driver::Mode;
use crate::err::{Error, Result};

impl App {
    pub async fn page(&self, id: &str, t: &Target, p: &Page) -> Result<Grid> {
        let (c, d) = self.live(id).await?;
        let q = d.dialect().page(t, p);
        c.policy.check(Actor::Me, &[&t.db], &sql::ops(c.engine, &q))?;
        let mut g = d.run(None, &q, Mode::READ).await?;
        g.pop().ok_or_else(|| Error::Msg("sem resultado".into()))
    }

    pub async fn preview(&self, id: &str, b: &Batch) -> Result<Vec<String>> {
        let (_, d) = self.live(id).await?;
        Ok(d.dialect().steps(b).into_iter().map(|s| s.sql).collect())
    }

    pub async fn apply(&self, id: &str, b: &Batch) -> Result<Vec<u64>> {
        let (c, d) = self.live(id).await?;
        c.policy.check(Actor::Me, &[&b.target.db], &b.ops())?;
        let keyless = b.changes.iter().any(|ch| match ch {
            Change::Update { key, .. } | Change::Delete { key } => key.is_empty(),
            Change::Insert { .. } => false,
        });
        if keyless {
            return Err(Error::Denied("tabela sem chave primária: edição bloqueada".into()));
        }
        let r = d.save(b).await;
        let all = d.dialect().steps(b).iter().map(|s| s.sql.as_str()).collect::<Vec<_>>().join(";\n");
        self.store.note(id, Some(&b.target.db), &all, None, r.is_ok()).await?;
        r
    }
}
