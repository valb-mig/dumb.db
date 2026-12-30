use std::ffi::OsString;
use std::future::Future;
use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::Duration;

use crate::app::App;
use crate::{mcp, store};

const CONF: &str = include_str!("../tauri.conf.json");
const RETRY: Duration = Duration::from_secs(10);

pub fn id() -> String {
    serde_json::from_str::<serde_json::Value>(CONF).ok().and_then(|v| v["identifier"].as_str().map(str::to_string)).unwrap_or_default()
}

pub fn dir(xdg: Option<OsString>, home: Option<OsString>, id: &str) -> Option<PathBuf> {
    let base = xdg
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| home.map(PathBuf::from).filter(|p| p.is_absolute()).map(|h| h.join(".local/share")))?;
    Some(base.join(id))
}

pub fn run() -> ExitCode {
    let Some(dir) = dir(std::env::var_os("XDG_DATA_HOME"), std::env::var_os("HOME"), &id()) else {
        eprintln!("dumb.db: sem HOME, não sei onde ficam os dados");
        return ExitCode::FAILURE;
    };
    let rt = match tokio::runtime::Builder::new_multi_thread().enable_all().build() {
        Ok(rt) => rt,
        Err(e) => {
            eprintln!("dumb.db: {e}");
            return ExitCode::FAILURE;
        }
    };
    let code = rt.block_on(serve(dir, quit()));
    rt.shutdown_timeout(Duration::from_secs(3));
    code
}

pub async fn serve(dir: PathBuf, quit: impl Future<Output = ()>) -> ExitCode {
    store::adopt(&dir);
    let mut app = match App::open(&dir).await {
        Ok(a) => a,
        Err(e) => {
            eprintln!("dumb.db: {}: {e}", dir.display());
            return ExitCode::FAILURE;
        }
    };
    app.headless = true;
    let app = Arc::new(app);
    tokio::pin!(quit);
    let mut said = false;
    loop {
        let r = mcp::start(app.clone()).await;
        let away = app.server.lock().await.away();
        match r {
            Ok(port) => {
                eprintln!("dumb.db: MCP em http://127.0.0.1:{port}/mcp, sem janela");
                break;
            }
            Err(e) if away => {
                if !said {
                    eprintln!("dumb.db: {e}; tento de novo a cada {} s", RETRY.as_secs());
                    said = true;
                }
            }
            Err(e) => {
                eprintln!("dumb.db: {e}");
                return ExitCode::FAILURE;
            }
        }
        tokio::select! {
            _ = &mut quit => return ExitCode::SUCCESS,
            _ = tokio::time::sleep(RETRY) => {}
        }
    }
    tokio::select! {
        _ = quit => {}
        _ = app.clone().heed() => {}
    }
    let _ = app.store.wipe().await;
    mcp::stop(&app).await;
    app.hub.close().await;
    eprintln!("dumb.db: parado");
    ExitCode::SUCCESS
}

#[cfg(unix)]
async fn quit() {
    use tokio::signal::unix::{SignalKind, signal};
    match signal(SignalKind::terminate()) {
        Ok(mut term) => {
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = term.recv() => {}
            }
        }
        Err(_) => {
            let _ = tokio::signal::ctrl_c().await;
        }
    }
}

#[cfg(not(unix))]
async fn quit() {
    let _ = tokio::signal::ctrl_c().await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn service_reads_the_same_data_folder_as_the_window() {
        assert_eq!(id(), "com.valbmig.dumbdb");
        assert_eq!(dir(None, Some("/home/user".into()), &id()), Some(PathBuf::from("/home/user/.local/share/com.valbmig.dumbdb")));
        assert_eq!(dir(Some("/dados".into()), Some("/home/user".into()), &id()), Some(PathBuf::from("/dados/com.valbmig.dumbdb")));
    }

    #[test]
    fn relative_or_missing_xdg_falls_back_to_home() {
        assert_eq!(dir(Some("".into()), Some("/home/user".into()), "x"), Some(PathBuf::from("/home/user/.local/share/x")));
        assert_eq!(dir(Some("dados".into()), Some("/home/user".into()), "x"), Some(PathBuf::from("/home/user/.local/share/x")));
        assert_eq!(dir(None, None, "x"), None);
    }
}
