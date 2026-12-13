//! Fenster-Material: unter Windows 11 Mica, unter Windows 10 Acrylic, sonst ein deckender Hintergrund.
//! Die Oberfläche fragt ab, was greift, und macht ihre Flächen nur dann durchscheinend.

use std::sync::OnceLock;
use tauri::{AppHandle, Manager};

static MATERIAL: OnceLock<&'static str> = OnceLock::new();

pub fn apply(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let _ = MATERIAL.set(pick(&window));
}

#[cfg(windows)]
fn pick(window: &tauri::WebviewWindow) -> &'static str {
    use window_vibrancy::{apply_acrylic, apply_mica};
    if apply_mica(window, Some(true)).is_ok() {
        "mica"
    } else if apply_acrylic(window, Some((12, 12, 14, 170))).is_ok() {
        "acrylic"
    } else {
        "none"
    }
}

#[cfg(not(windows))]
fn pick(_window: &tauri::WebviewWindow) -> &'static str {
    // Linux kann keinen echten Fensterhintergrund weichzeichnen; das Glas entsteht dort in der Oberfläche.
    "none"
}

#[tauri::command]
pub fn window_material() -> &'static str {
    MATERIAL.get().copied().unwrap_or("none")
}
