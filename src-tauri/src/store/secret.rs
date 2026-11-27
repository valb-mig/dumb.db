use keyring::Entry;

use crate::err::{Error, Result};

const SERVICE: &str = "dumb.db";
const OLD: &str = "dump.db";

fn entry(id: &str) -> Result<Entry> {
    Entry::new(SERVICE, id).map_err(|e| Error::Secret(e.to_string()))
}

fn read(id: &str) -> Option<String> {
    if let Ok(p) = entry(id).ok()?.get_password() {
        return Some(p);
    }
    let old = Entry::new(OLD, id).ok()?;
    let p = old.get_password().ok()?;
    entry(id).ok()?.set_password(&p).ok()?;
    let _ = old.delete_credential();
    Some(p)
}

pub async fn get(id: String) -> Option<String> {
    tokio::task::spawn_blocking(move || read(&id)).await.ok().flatten()
}

pub async fn set(id: String, pass: String) -> Result<()> {
    tokio::task::spawn_blocking(move || entry(&id)?.set_password(&pass).map_err(|e| Error::Secret(e.to_string())))
        .await
        .map_err(|e| Error::Secret(e.to_string()))?
}

pub async fn drop(id: String) {
    let _ = tokio::task::spawn_blocking(move || {
        let _ = entry(&id).map(|e| e.delete_credential());
        let _ = Entry::new(OLD, &id).map(|e| e.delete_credential());
    })
    .await;
}
