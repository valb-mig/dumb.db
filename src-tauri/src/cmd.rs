use std::sync::Arc;

use tauri::State;

use crate::app::App;
use crate::app::conns::Overview;
use crate::app::export::{Done, Format, Src};
use crate::dialect::Page;
use crate::domain::conn::Conn;
use crate::domain::edit::Batch;
use crate::domain::agent::{Ask, Note, Outcome};
use crate::domain::grid::Grid;
use crate::domain::job::{Job, Report};
use crate::domain::schema::{Shape, Table, Target};
use crate::err::Result;
use crate::mcp::{self, Status};
use crate::store::Entry;

type S<'a> = State<'a, Arc<App>>;

#[tauri::command]
pub async fn conns(app: S<'_>) -> Result<Vec<Conn>> {
    app.conns().await
}

#[tauri::command]
pub async fn conn_save(app: S<'_>, conn: Conn, pass: Option<String>) -> Result<Conn> {
    app.save(conn, pass).await
}

#[tauri::command]
pub async fn conn_remove(app: S<'_>, id: String) -> Result<()> {
    app.remove(&id).await
}

#[tauri::command]
pub async fn conn_order(app: S<'_>, ids: Vec<String>) -> Result<()> {
    app.store.order(&ids).await
}

#[tauri::command]
pub async fn conn_probe(app: S<'_>, conn: Conn, pass: Option<String>) -> Result<String> {
    app.probe(conn, pass).await
}

#[tauri::command]
pub async fn connect(app: S<'_>, id: String) -> Result<Overview> {
    app.connect(&id).await
}

#[tauri::command]
pub async fn disconnect(app: S<'_>, id: String) -> Result<()> {
    app.disconnect(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn tables(app: S<'_>, id: String, db: String) -> Result<Vec<Table>> {
    app.tables(&id, &db).await
}

#[tauri::command]
pub async fn shape(app: S<'_>, id: String, target: Target) -> Result<Shape> {
    app.shape(&id, &target).await
}

#[tauri::command]
pub async fn page(app: S<'_>, id: String, target: Target, page: Page) -> Result<Grid> {
    app.page(&id, &target, &page).await
}

#[tauri::command]
pub async fn export(app: S<'_>, id: String, src: Src, format: Format, head: bool, path: Option<String>) -> Result<Done> {
    app.export(&id, src, format, head, path).await
}

#[tauri::command]
pub async fn preview(app: S<'_>, id: String, batch: Batch) -> Result<Vec<String>> {
    app.preview(&id, &batch).await
}

#[tauri::command]
pub async fn apply(app: S<'_>, id: String, batch: Batch) -> Result<Vec<u64>> {
    app.apply(&id, &batch).await
}

#[tauri::command]
pub async fn query(app: S<'_>, id: String, db: Option<String>, sql: String) -> Result<Vec<Grid>> {
    app.query(&id, db.as_deref(), &sql).await
}

#[tauri::command]
pub async fn history(app: S<'_>, id: String) -> Result<Vec<Entry>> {
    app.history(&id).await
}

#[tauri::command]
pub async fn migrate(app: S<'_>, job: Job) -> Result<Report> {
    app.migrate(job).await
}

#[tauri::command]
pub async fn migrate_cancel(app: S<'_>, id: String) -> Result<()> {
    app.cancel(&id).await;
    Ok(())
}

#[tauri::command]
pub async fn mcp_status(app: S<'_>) -> Result<Status> {
    mcp::status(&app).await
}

#[tauri::command]
pub async fn mcp_switch(app: S<'_>, on: bool) -> Result<Status> {
    mcp::switch(app.inner().clone(), on).await
}

#[tauri::command]
pub async fn mcp_renew(app: S<'_>) -> Result<Status> {
    mcp::renew(app.inner().clone()).await
}

#[tauri::command]
pub async fn auto(app: S<'_>) -> Result<bool> {
    Ok(app.auto().await)
}

#[tauri::command]
pub async fn auto_switch(app: S<'_>, on: bool) -> Result<bool> {
    app.auto_switch(on).await
}

#[tauri::command]
pub async fn asks(app: S<'_>) -> Result<Vec<Ask>> {
    Ok(app.asks().await)
}

#[tauri::command]
pub async fn decide(app: S<'_>, id: String, ok: bool, sql: Option<String>) -> Result<Outcome> {
    app.decide(&id, ok, sql).await
}

#[tauri::command]
pub async fn notes(app: S<'_>) -> Result<Vec<Note>> {
    Ok(app.notes().await)
}
