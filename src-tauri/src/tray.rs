use std::sync::Arc;

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, Wry};

use crate::bus::{Event, Sink};

const DOT: [u8; 4] = [0xe2, 0xa3, 0x36, 0xff];
const RIM: [u8; 4] = [0x0a, 0x0a, 0x0a, 0xff];

pub fn text(n: usize) -> String {
    match n {
        0 => "Nenhum pedido do agente".into(),
        1 => "1 pedido esperando aprovação".into(),
        n => format!("{n} pedidos esperando aprovação"),
    }
}

pub fn badge(img: &Image<'_>) -> Image<'static> {
    let (w, h) = (img.width(), img.height());
    let mut px = img.rgba().to_vec();
    let r = w.min(h) as f32 / 4.0;
    let rim = (r / 4.0).max(1.0);
    let (cx, cy) = (w as f32 - r, r);
    for y in 0..h {
        for x in 0..w {
            let d = ((x as f32 + 0.5 - cx).powi(2) + (y as f32 + 0.5 - cy).powi(2)).sqrt();
            let i = ((y * w + x) * 4) as usize;
            if d <= r - rim {
                px[i..i + 4].copy_from_slice(&DOT);
            } else if d <= r {
                px[i..i + 4].copy_from_slice(&RIM);
            }
        }
    }
    Image::new_owned(px, w, h)
}

pub fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

struct Tray {
    icon: TrayIcon,
    asks: MenuItem<Wry>,
    plain: Image<'static>,
    dot: Image<'static>,
}

impl Sink for Tray {
    fn send(&self, e: &Event) {
        if let Event::Queue { size } = e {
            let _ = self.asks.set_text(text(*size));
            let _ = self.asks.set_enabled(*size > 0);
            let _ = self.icon.set_icon(Some(if *size > 0 { self.dot.clone() } else { self.plain.clone() }));
        }
    }
}

pub fn build(app: &AppHandle) -> tauri::Result<Arc<dyn Sink>> {
    let plain = app.default_window_icon().cloned().map(Image::to_owned).ok_or_else(|| tauri::Error::InvalidIcon(std::io::Error::other("sem ícone")))?;
    let open = MenuItem::with_id(app, "open", "Abrir dumb.db", true, None::<&str>)?;
    let asks = MenuItem::with_id(app, "asks", text(0), false, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &asks, &PredefinedMenuItem::separator(app)?, &quit])?;
    let icon = TrayIconBuilder::with_id("main")
        .icon(plain.clone())
        .tooltip("dumb.db")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" | "asks" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(Arc::new(Tray { icon, asks, dot: badge(&plain), plain }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn menu_counts_the_asks_waiting_for_the_user() {
        assert_eq!(text(0), "Nenhum pedido do agente");
        assert_eq!(text(1), "1 pedido esperando aprovação");
        assert_eq!(text(3), "3 pedidos esperando aprovação");
    }

    #[test]
    fn icon_with_asks_waiting_gets_a_dot_in_the_corner_and_keeps_the_rest() {
        let plain = Image::new_owned(vec![0x20; 32 * 32 * 4], 32, 32);
        let dot = badge(&plain);
        let at = |x: u32, y: u32| &dot.rgba()[((y * 32 + x) * 4) as usize..][..4];
        assert_eq!(at(24, 8), DOT);
        assert_eq!(at(4, 28), [0x20; 4]);
        assert_eq!((dot.width(), dot.height()), (32, 32));
    }
}
