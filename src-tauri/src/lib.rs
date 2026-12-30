pub mod app;
pub mod bus;
mod cmd;
pub mod dialect;
pub mod domain;
pub mod driver;
pub mod err;
pub mod headless;
pub mod mcp;
pub mod store;
mod tray;

use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager, Url, WindowEvent};

struct Tauri(AppHandle);

impl bus::Sink for Tauri {
    fn send(&self, e: &bus::Event) {
        let _ = self.0.emit("bus", e);
    }
}

fn home(u: &Url) -> bool {
    u.scheme() == "tauri" || u.host_str() == Some("tauri.localhost") || (tauri::is_dev() && u.host_str() == Some("localhost"))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(
            tauri::plugin::Builder::<_, ()>::new("adopt")
                .setup(|app, _| {
                    store::adopt(&app.path().app_data_dir()?);
                    Ok(())
                })
                .build(),
        )
        .plugin(tauri::plugin::Builder::<_, ()>::new("home").on_navigation(|_, u| home(u)).build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            let state = tauri::async_runtime::block_on(app::App::open(&dir))?;
            state.bus.on(Arc::new(Tauri(app.handle().clone())));
            if let Ok(t) = tray::build(app.handle()) {
                state.bus.on(t);
            }
            if let Ok(seat) = state.sit() {
                app.manage(seat);
            }
            let state = Arc::new(state);
            tauri::async_runtime::spawn(mcp::boot(state.clone()));
            tauri::async_runtime::spawn(state.clone().follow());
            app.manage(state);
            Ok(())
        })
        .on_window_event(|w, e| {
            if let WindowEvent::CloseRequested { api, .. } = e
                && w.app_handle().tray_by_id("main").is_some()
            {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            cmd::conns,
            cmd::conn_save,
            cmd::conn_remove,
            cmd::conn_order,
            cmd::conn_probe,
            cmd::connect,
            cmd::disconnect,
            cmd::tables,
            cmd::shape,
            cmd::page,
            cmd::export,
            cmd::preview,
            cmd::apply,
            cmd::query,
            cmd::history,
            cmd::migrate,
            cmd::migrate_cancel,
            cmd::mcp_status,
            cmd::mcp_switch,
            cmd::mcp_renew,
            cmd::auto,
            cmd::auto_switch,
            cmd::asks,
            cmd::decide,
            cmd::notes,
        ])
        .run(tauri::generate_context!())
        .expect("dumb.db");
}
