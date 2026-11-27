use std::sync::Arc;

use async_trait::async_trait;
use tokio::io::{AsyncWriteExt, BufWriter};

use crate::domain::edit::Step;
use crate::driver::Driver;
use crate::err::{Error, Result};

#[async_trait]
pub trait Out: Send {
    async fn raw(&mut self, sql: Vec<String>) -> Result<()>;
    async fn put(&mut self, sql: Vec<String>) -> Result<()>;
    async fn end(&mut self) -> Result<Option<String>>;
}

fn steps(sql: Vec<String>) -> Vec<Step> {
    sql.into_iter().map(|sql| Step { sql, want: None }).collect()
}

pub struct Live {
    pub d: Arc<dyn Driver>,
    pub pre: Vec<String>,
    pub post: Vec<String>,
}

#[async_trait]
impl Out for Live {
    async fn raw(&mut self, sql: Vec<String>) -> Result<()> {
        self.d.apply(&[], &steps(sql), &[]).await.map(|_| ())
    }

    async fn put(&mut self, sql: Vec<String>) -> Result<()> {
        if sql.is_empty() {
            return Ok(());
        }
        self.d.apply(&self.pre, &steps(sql), &self.post).await.map(|_| ())
    }

    async fn end(&mut self) -> Result<Option<String>> {
        Ok(None)
    }
}

pub struct File {
    w: BufWriter<tokio::fs::File>,
    tail: Vec<String>,
}

impl File {
    pub async fn open(path: &str, head: Vec<String>, tail: Vec<String>) -> Result<Self> {
        let f = tokio::fs::File::create(path).await.map_err(|e| Error::Msg(format!("{path}: {e}")))?;
        let mut me = File { w: BufWriter::new(f), tail };
        me.put(head).await?;
        Ok(me)
    }
}

#[async_trait]
impl Out for File {
    async fn raw(&mut self, sql: Vec<String>) -> Result<()> {
        self.put(sql).await
    }

    async fn put(&mut self, sql: Vec<String>) -> Result<()> {
        for s in sql {
            self.w.write_all(format!("{s};\n").as_bytes()).await.map_err(|e| Error::Msg(e.to_string()))?;
        }
        Ok(())
    }

    async fn end(&mut self) -> Result<Option<String>> {
        let tail = std::mem::take(&mut self.tail);
        self.put(tail).await?;
        self.w.flush().await.map_err(|e| Error::Msg(e.to_string()))?;
        Ok(None)
    }
}

pub struct Text {
    s: String,
    tail: Vec<String>,
}

impl Text {
    pub fn new(head: Vec<String>, tail: Vec<String>) -> Self {
        let mut s = String::new();
        for h in head {
            s += &format!("{h};\n");
        }
        Text { s, tail }
    }
}

#[async_trait]
impl Out for Text {
    async fn raw(&mut self, sql: Vec<String>) -> Result<()> {
        self.put(sql).await
    }

    async fn put(&mut self, sql: Vec<String>) -> Result<()> {
        for x in sql {
            self.s += &format!("{x};\n");
        }
        Ok(())
    }

    async fn end(&mut self) -> Result<Option<String>> {
        for x in std::mem::take(&mut self.tail) {
            self.s += &format!("{x};\n");
        }
        Ok(Some(std::mem::take(&mut self.s)))
    }
}
