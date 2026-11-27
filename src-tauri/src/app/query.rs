use super::App;
use crate::domain::grid::Grid;
use crate::domain::perm::{Actor, Op, sql};
use crate::driver::Mode;
use crate::err::Result;
use crate::store::Entry;

impl App {
    pub async fn query(&self, id: &str, db: Option<&str>, text: &str) -> Result<Vec<Grid>> {
        let (c, d) = self.live(id).await?;
        let s = sql::scan(c.engine, text);
        let places = c.reach(db, &s);
        if let Err(e) = c.policy.check(Actor::Me, &places, &s.ops) {
            self.store.note(id, db, text, None, false).await?;
            return Err(e);
        }
        let guard = s.ops.iter().all(|o| *o == Op::Read) && c.policy.each(&places).iter().any(|(_, r)| !r.me.alter);
        let r = d.run(db, text, if guard { Mode::READ } else { Mode::WRITE }).await;
        let ms = r.as_ref().ok().map(|g| g.iter().map(|x| x.ms).sum());
        self.store.note(id, db, text, ms, r.is_ok()).await?;
        r
    }

    pub async fn history(&self, id: &str) -> Result<Vec<Entry>> {
        self.store.history(id, 200).await
    }
}
