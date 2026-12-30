use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tokio::sync::{Mutex, watch};

use super::App;
use crate::bus::Event;
use crate::domain::agent::guard::{cap, leak};
use crate::domain::agent::{Answer, Ask, Note, Outcome, Reply, now};
use crate::domain::cell::Cell;
use crate::domain::conn::Conn;
use crate::domain::edit::Step;
use crate::domain::grid::Grid;
use crate::domain::perm::{Actor, Op, Verdict, sql};
use crate::domain::schema::{Shape, Table, Target};
use crate::driver::Mode;
use crate::err::{Error, Result};

const MASK: &str = "••••";
const WAIT: Duration = Duration::from_secs(110);
const TTL: Duration = Duration::from_secs(15 * 60);
const AUTO: &str = "agent.auto";
const LATE: &str = "o pedido expirou sem aprovação. Rode de novo quando o usuário puder aprovar; com o dumb.db sem janela, peça a ele para ligar o Modo auto.";
const ALONE: &str = "precisa de aprovação, mas o dumb.db está rodando sem janela e o Modo auto está desligado: ninguém vai ver a fila. \
Peça ao usuário para abrir o dumb.db e rode de novo, ou para ligar o Modo auto (tela Agente do dumb.db) ou desligar \"Pedir aprovação antes\" nesta conexão.";

pub struct Desk {
    asks: Mutex<Vec<(Ask, watch::Sender<Option<Reply>>)>>,
    done: Mutex<HashMap<String, Reply>>,
    ttl: AtomicU64,
}

impl Default for Desk {
    fn default() -> Self {
        Desk { asks: Mutex::default(), done: Mutex::default(), ttl: AtomicU64::new(TTL.as_millis() as u64) }
    }
}

impl Desk {
    pub fn ttl(&self, d: Duration) {
        self.ttl.store(d.as_millis() as u64, Ordering::Relaxed);
    }

    pub fn life(&self) -> u64 {
        self.ttl.load(Ordering::Relaxed)
    }

    pub async fn empty(&self) -> bool {
        self.asks.lock().await.is_empty()
    }

    pub async fn find(&self, id: &str) -> Option<Ask> {
        self.asks.lock().await.iter().find(|(a, _)| a.id == id).map(|(a, _)| a.clone())
    }
}

#[derive(Debug, Serialize)]
pub struct Seen {
    pub id: String,
    pub name: String,
    pub engine: crate::domain::engine::Engine,
}

fn exposed(c: &Conn) -> bool {
    c.policy.base.agent.expose || c.policy.dbs.values().any(|r| r.agent.expose)
}

fn hidden(c: &Conn) -> Vec<String> {
    let mut v: Vec<String> = c.mask.iter().map(|s| s.col.clone()).collect();
    v.sort();
    v.dedup();
    v
}

fn vet(c: &Conn, db: Option<&str>, text: &str, read: bool) -> Result<(Vec<Op>, Verdict)> {
    if text.trim().is_empty() {
        return Err(Error::Msg("SQL vazio".into()));
    }
    let s = sql::scan(c.engine, text);
    if !s.hops.is_empty() {
        return Err(Error::Denied("o agente não troca de banco pelo SQL (USE, search_path, ATTACH): passe o banco no argumento banco".into()));
    }
    if s.bare && c.home(db).is_none() {
        return Err(Error::Denied("sem banco: passe o argumento banco ou qualifique as tabelas (banco.tabela)".into()));
    }
    let v = c.policy.check(Actor::Agent, &c.reach(db, &s), &s.ops)?;
    let ops = s.ops;
    if read && ops.iter().any(|o| o.writes()) {
        return Err(Error::Denied("consultar só lê; para escrever use executar".into()));
    }
    if let Some(col) = leak(c.engine, text, &hidden(c)) {
        return Err(Error::Denied(format!("{col} é sensível: não pode ser usada em filtro, junção, ordenação ou expressão")));
    }
    Ok((ops, v))
}

fn masked(c: &Conn, db: Option<&str>, g: &Grid) -> Vec<bool> {
    g.cols
        .iter()
        .map(|col| {
            let Some(o) = &col.origin else { return false };
            let (odb, table) = o.table.rsplit_once('.').map(|(a, b)| (Some(a), b)).unwrap_or((None, o.table.as_str()));
            let odb = odb.or(db);
            c.mask.iter().any(|s| s.table.eq_ignore_ascii_case(table) && s.col.eq_ignore_ascii_case(&o.col) && odb.is_none_or(|d| d == s.db))
        })
        .collect()
}

impl App {
    async fn note(&self, client: &str, tool: &str, conn: &str, db: Option<&str>, text: &str, tag: Option<String>, bad: bool) {
        let n = Note { at: now(), client: client.into(), tool: tool.into(), conn: conn.into(), db: db.map(str::to_string), text: text.into(), tag: tag.clone(), bad };
        let _ = self.store.log(&n).await;
        self.bus.emit(Event::Agent { tool: tool.into(), conn: conn.into(), note: tag.unwrap_or_default() });
    }

    async fn keep(&self, id: String, r: Reply) {
        let mut done = self.desk.done.lock().await;
        if done.len() > 100 {
            done.clear();
        }
        done.insert(id, r);
    }

    pub async fn prune(&self) {
        let cut = now().saturating_sub(self.desk.life());
        let gone: Vec<_> = {
            let mut q = self.desk.asks.lock().await;
            let (old, live) = q.drain(..).partition(|(a, _)| a.at <= cut);
            *q = live;
            old
        };
        if gone.is_empty() {
            return;
        }
        for (a, tx) in gone {
            let r = Reply::from(Outcome::Expired { reason: LATE.into() });
            let _ = tx.send(Some(r.clone()));
            let _ = self.store.unpost(&a.id).await;
            self.keep(a.id.clone(), r).await;
            self.note(&a.client, a.tool(), &a.name, a.db.as_deref(), &a.sql, Some("expirou sem decisão".into()), true).await;
        }
        let size = self.desk.asks.lock().await.len();
        self.bus.emit(Event::Queue { size });
    }

    async fn pick(&self, who: &str) -> Result<Conn> {
        self.store
            .conns()
            .await?
            .into_iter()
            .filter(exposed)
            .find(|c| c.id == who || c.name.eq_ignore_ascii_case(who))
            .ok_or_else(|| Error::Denied(format!("conexão {who} não existe ou não está exposta ao agente")))
    }

    pub async fn auto(&self) -> bool {
        self.store.get(AUTO).await.ok().flatten().is_some_and(|v| v == "1")
    }

    pub async fn auto_switch(&self, on: bool) -> Result<bool> {
        self.store.set(AUTO, if on { "1" } else { "0" }).await?;
        Ok(on)
    }

    pub async fn seen(&self) -> Result<Vec<Seen>> {
        Ok(self.store.conns().await?.into_iter().filter(exposed).map(|c| Seen { id: c.id, name: c.name, engine: c.engine }).collect())
    }

    pub async fn agent_tables(&self, client: &str, who: &str, db: &str) -> Result<Vec<Table>> {
        let c = self.pick(who).await?;
        c.policy.check(Actor::Agent, &[db], &[Op::Read])?;
        let (_, d) = self.live(&c.id).await?;
        let t = d.tables(db).await?;
        self.note(client, "listar_tabelas", &c.name, Some(db), db, None, false).await;
        Ok(t)
    }

    pub async fn agent_shape(&self, client: &str, who: &str, t: &Target) -> Result<(Shape, Vec<String>)> {
        let c = self.pick(who).await?;
        c.policy.check(Actor::Agent, &[&t.db], &[Op::Read])?;
        let (_, d) = self.live(&c.id).await?;
        let s = d.shape(t).await?;
        let hid = s.columns.iter().filter(|x| c.masked(&t.db, &t.table, &x.name)).map(|x| x.name.clone()).collect();
        self.note(client, "descrever_tabela", &c.name, Some(&t.db), &t.table, None, false).await;
        Ok((s, hid))
    }

    pub async fn agent_query(&self, client: &str, who: &str, db: Option<&str>, text: &str, why: Option<String>, limit: u64) -> Result<Reply> {
        self.request(client, who, db, text, why, Some(limit)).await
    }

    pub async fn agent_exec(&self, client: &str, who: &str, db: Option<&str>, text: &str, why: Option<String>) -> Result<Reply> {
        self.request(client, who, db, text, why, None).await
    }

    async fn request(&self, client: &str, who: &str, db: Option<&str>, text: &str, why: Option<String>, limit: Option<u64>) -> Result<Reply> {
        let c = self.pick(who).await?;
        let tool = if limit.is_some() { "consultar" } else { "executar" };
        let (ops, v) = match vet(&c, db, text, limit.is_some()) {
            Ok(x) => x,
            Err(e) => {
                self.note(client, tool, &c.name, db, text, Some(format!("recusado: {e}")), true).await;
                return Err(e);
            }
        };
        let auto = v == Verdict::Queue && self.auto().await;
        if v == Verdict::Allow || auto {
            let o = self.run(&c, db, text, limit).await;
            let tag = if auto { format!("modo auto · {}", o.tag()) } else { o.tag() };
            self.note(client, tool, &c.name, db, text, Some(tag), !o.ok()).await;
            return Ok(o.into());
        }
        if self.headless && !self.watched() {
            let e = Error::Denied(ALONE.into());
            self.note(client, tool, &c.name, db, text, Some(format!("recusado: {e}")), true).await;
            return Err(e);
        }
        let ask = Ask {
            id: uuid::Uuid::new_v4().to_string(),
            client: client.into(),
            conn: c.id.clone(),
            name: c.name.clone(),
            db: db.map(str::to_string),
            sql: text.into(),
            why,
            ops,
            rows: self.guess(&c, db, text).await,
            limit,
            at: now(),
        };
        let (id, at) = (ask.id.clone(), ask.at);
        if self.headless {
            self.store.post(&ask).await?;
        }
        let (tx, rx) = watch::channel(None);
        let size = {
            let mut q = self.desk.asks.lock().await;
            q.push((ask, tx));
            q.len()
        };
        self.bus.emit(Event::Queue { size });
        self.note(client, tool, &c.name, db, text, Some("na fila".into()), false).await;
        Ok(self.wait_on(id, at, rx).await)
    }

    async fn wait_on(&self, id: String, at: u64, mut rx: watch::Receiver<Option<Reply>>) -> Reply {
        let left = Duration::from_millis((at + self.desk.life()).saturating_sub(now()) + 50);
        let got = match tokio::time::timeout(WAIT.min(left), rx.wait_for(|o| o.is_some())).await {
            Ok(Ok(o)) => o.clone(),
            _ => None,
        };
        if let Some(r) = got {
            return r;
        }
        self.prune().await;
        self.desk.done.lock().await.get(&id).cloned().unwrap_or_else(|| Outcome::Waiting { id }.into())
    }

    pub async fn agent_wait(&self, id: &str) -> Result<Reply> {
        self.prune().await;
        if let Some(o) = self.desk.done.lock().await.get(id) {
            return Ok(o.clone());
        }
        let found = self.desk.asks.lock().await.iter().find(|(a, _)| a.id == id).map(|(a, tx)| (a.at, tx.subscribe()));
        match found {
            Some((at, rx)) => Ok(self.wait_on(id.to_string(), at, rx).await),
            None => Err(Error::Msg(format!(
                "pedido {id} não encontrado: expirou ou o dumb.db reiniciou. Rode o SQL de novo; com o dumb.db sem janela, peça ao usuário para ligar o Modo auto."
            ))),
        }
    }

    async fn run(&self, c: &Conn, db: Option<&str>, text: &str, limit: Option<u64>) -> Outcome {
        match limit {
            Some(n) => match self.fetch(c, db, text, n).await {
                Ok(results) => Outcome::Read { results },
                Err(e) => Outcome::Failed { error: e.to_string() },
            },
            None => self.write(c, db, text).await,
        }
    }

    async fn fetch(&self, c: &Conn, db: Option<&str>, text: &str, limit: u64) -> Result<Vec<Answer>> {
        let (_, d) = self.live(&c.id).await?;
        let grids = d.run(c.home(db), &cap(c.engine, text, limit + 1), Mode::AGENT).await?;
        Ok(grids
            .into_iter()
            .map(|g| {
                let hide = masked(c, db, &g);
                let cut = g.rows.len() as u64 > limit;
                let rows = g
                    .rows
                    .iter()
                    .take(limit as usize)
                    .map(|r| r.iter().zip(&hide).map(|(v, h)| if *h && *v != Cell::Null { Cell::text(MASK) } else { v.clone() }).collect())
                    .collect();
                Answer {
                    masked: g.cols.iter().zip(&hide).filter(|(_, h)| **h).map(|(c, _)| c.name.clone()).collect(),
                    cols: g.cols.into_iter().map(|c| c.name).collect(),
                    rows,
                    affected: g.affected,
                    cut,
                }
            })
            .collect())
    }

    async fn guess(&self, c: &Conn, db: Option<&str>, text: &str) -> Option<i64> {
        let (_, d) = self.live(&c.id).await.ok()?;
        let mut total = 0;
        for s in d.dialect().split(text) {
            let q = match c.engine {
                crate::domain::engine::Engine::Mysql => format!("EXPLAIN {s}"),
                crate::domain::engine::Engine::Postgres => format!("EXPLAIN (FORMAT JSON) {s}"),
                crate::domain::engine::Engine::Sqlite => return None,
            };
            let g = d.run(c.home(db), &q, Mode::READ).await.ok()?.pop()?;
            total += match c.engine {
                crate::domain::engine::Engine::Mysql => {
                    let i = g.cols.iter().position(|x| x.name == "rows")?;
                    g.rows.iter().filter_map(|r| match &r[i] {
                        Cell::Text(t) => t.parse::<i64>().ok(),
                        _ => None,
                    }).max()?
                }
                _ => match g.rows.first()?.first()? {
                    Cell::Text(t) => serde_json::from_str::<serde_json::Value>(t).ok()?[0]["Plan"]["Plan Rows"].as_f64()? as i64,
                    _ => return None,
                },
            };
        }
        Some(total)
    }

    async fn write(&self, c: &Conn, db: Option<&str>, text: &str) -> Outcome {
        let run = async {
            let (_, d) = self.live(&c.id).await?;
            let pre: Vec<String> = c.home(db).and_then(|x| d.dialect().fence(x)).into_iter().collect();
            let steps: Vec<Step> = d.dialect().split(text).into_iter().map(|sql| Step { sql, want: None }).collect();
            d.apply(&pre, &steps, &[]).await
        };
        match run.await {
            Ok(affected) => Outcome::Done { affected },
            Err(e) => Outcome::Failed { error: e.to_string() },
        }
    }

    pub async fn asks(&self) -> Vec<Ask> {
        self.prune().await;
        let mut v: Vec<Ask> = self.desk.asks.lock().await.iter().map(|(a, _)| a.clone()).collect();
        v.extend(self.posted().await);
        v
    }

    pub async fn notes(&self) -> Result<Vec<Note>> {
        self.store.logs().await
    }

    pub async fn decide(&self, id: &str, ok: bool, sql: Option<String>) -> Result<Outcome> {
        self.prune().await;
        let own = self.desk.find(id).await;
        let relayed = own.is_none();
        let ask = match own {
            Some(a) => Some(a),
            None => self.posted().await.into_iter().find(|a| a.id == id),
        };
        let ask = ask.ok_or_else(|| Error::Msg("o pedido não está mais na fila: expirou ou já foi decidido".into()))?;
        let c = self.store.conn(&ask.conn).await?;
        let edited = sql.filter(|s| ok && s.trim() != ask.sql.trim());
        if let Some(s) = &edited {
            vet(&c, ask.db.as_deref(), s, ask.limit.is_some()).map_err(|e| Error::Denied(format!("SQL editado: {e}")))?;
        }
        if relayed {
            self.rule(id, ok, edited.as_deref()).await?;
            self.bus.emit(Event::Queue { size: self.asks().await.len() });
            return Ok(if ok { Outcome::Waiting { id: ask.id } } else { Outcome::Refused });
        }
        let tx = {
            let mut q = self.desk.asks.lock().await;
            let i = q.iter().position(|(a, _)| a.id == id).ok_or_else(|| Error::Msg(format!("pedido {id} não encontrado")))?;
            q.remove(i).1
        };
        let _ = self.store.unpost(id).await;
        let text = edited.as_deref().unwrap_or(&ask.sql);
        let o = if ok { self.run(&c, ask.db.as_deref(), text, ask.limit).await } else { Outcome::Refused };
        let tag = match (o.ok(), edited.is_some()) {
            (true, true) => format!("editado e aprovado · {}", o.tag()),
            (true, false) => format!("aprovado · {}", o.tag()),
            _ => o.tag(),
        };
        self.note(&ask.client, ask.tool(), &c.name, ask.db.as_deref(), text, Some(tag), !o.ok()).await;
        let r = Reply { out: o.clone(), edited };
        let _ = tx.send(Some(r.clone()));
        self.keep(ask.id, r).await;
        let size = self.desk.asks.lock().await.len();
        self.bus.emit(Event::Queue { size });
        Ok(o)
    }
}
