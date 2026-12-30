mod gate;
mod knock;
mod tools;

use std::sync::Arc;

use axum::Router;
use axum::extract::{Request, State};
use axum::http::StatusCode;
use axum::middleware::{self, Next};
use axum::response::Response;
use rmcp::transport::streamable_http_server::session::local::LocalSessionManager;
use rmcp::transport::streamable_http_server::{StreamableHttpServerConfig, StreamableHttpService};
use serde::Serialize;
use tokio_util::sync::CancellationToken;

pub use tools::Tools;

use crate::app::App;
use crate::err::{Error, Result};

pub const PORT: u16 = 7433;

#[derive(Default)]
pub struct Server {
    ct: Option<CancellationToken>,
    port: u16,
    error: Option<String>,
    away: bool,
}

impl Server {
    pub fn away(&self) -> bool {
        self.away
    }
}

#[derive(Debug, Serialize)]
pub struct Status {
    pub on: bool,
    pub url: String,
    pub token: String,
    pub error: Option<String>,
    pub away: bool,
}

fn fresh() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

pub async fn token(app: &App) -> Result<String> {
    match app.store.get("mcp.token").await? {
        Some(t) => Ok(t),
        None => {
            let t = fresh();
            app.store.set("mcp.token", &t).await?;
            Ok(t)
        }
    }
}

async fn port(app: &App) -> u16 {
    app.store.get("mcp.port").await.ok().flatten().and_then(|p| p.parse().ok()).unwrap_or(PORT)
}

async fn guard(State(app): State<Arc<App>>, req: Request, next: Next) -> std::result::Result<Response, StatusCode> {
    if !gate::local(req.headers()) {
        return Err(StatusCode::FORBIDDEN);
    }
    let key = token(&app).await.map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
    if !gate::bearer(req.headers(), &key) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(next.run(req).await)
}

pub async fn start(app: Arc<App>) -> Result<u16> {
    stop(&app).await;
    let key = token(&app).await?;
    let want = port(&app).await;
    let ct = CancellationToken::new();
    let cfg = StreamableHttpServerConfig::default().with_cancellation_token(ct.child_token()).enforce_origin_validation();
    let a = app.clone();
    let svc: StreamableHttpService<Tools, LocalSessionManager> = StreamableHttpService::new(move || Ok(Tools::new(a.clone())), Default::default(), cfg);
    let router = Router::new().nest_service("/mcp", svc).layer(middleware::from_fn_with_state(app.clone(), guard));
    let bound = tokio::net::TcpListener::bind(("127.0.0.1", want)).await;
    let listener = match bound {
        Ok(l) => l,
        Err(e) => {
            let away = e.kind() == std::io::ErrorKind::AddrInUse && knock::ours(want, &key).await;
            let msg = if away { format!("porta {want} já atendida por outro dumb.db") } else { format!("porta {want}: {e}") };
            let mut s = app.server.lock().await;
            s.port = want;
            s.away = away;
            s.error = (!away).then(|| msg.clone());
            return Err(Error::Msg(msg));
        }
    };
    let port = listener.local_addr().map(|a| a.port()).unwrap_or(want);
    let done = ct.clone();
    tokio::spawn(async move {
        let _ = axum::serve(listener, router).with_graceful_shutdown(async move { done.cancelled_owned().await }).await;
    });
    *app.server.lock().await = Server { ct: Some(ct), port, error: None, away: false };
    Ok(port)
}

pub async fn stop(app: &App) {
    let mut s = app.server.lock().await;
    if let Some(ct) = s.ct.take() {
        ct.cancel();
    }
    s.error = None;
    s.away = false;
}

pub async fn boot(app: Arc<App>) {
    let on = app.store.get("mcp.on").await.ok().flatten().is_none_or(|v| v == "1");
    if on {
        let _ = start(app).await;
    }
}

pub async fn status(app: &App) -> Result<Status> {
    let s = app.server.lock().await;
    let port = if s.port == 0 { port(app).await } else { s.port };
    Ok(Status { on: s.ct.is_some(), url: format!("http://127.0.0.1:{port}/mcp"), token: token(app).await?, error: s.error.clone(), away: s.away || (s.ct.is_none() && app.served()) })
}

pub async fn switch(app: Arc<App>, on: bool) -> Result<Status> {
    app.store.set("mcp.on", if on { "1" } else { "0" }).await?;
    if on {
        let _ = start(app.clone()).await;
    } else {
        stop(&app).await;
    }
    status(&app).await
}

pub async fn renew(app: Arc<App>) -> Result<Status> {
    app.store.set("mcp.token", &fresh()).await?;
    status(&app).await
}
