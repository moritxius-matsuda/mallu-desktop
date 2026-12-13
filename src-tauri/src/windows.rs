//! Fremde Seiten (mal.lu-Admin, Anbieter-Panels) öffnen sich in eigenen Fenstern.
//! Diese Fenster haben keine App-Rechte (capabilities gelten nur für "main") und sehen keine Tokens.

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

#[tauri::command]
pub fn open_site(app: AppHandle, label: String, title: String, url: String) -> Result<(), String> {
    if !label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') || label == "main" {
        return Err("Ungültiges Fenster".into());
    }
    let parsed: url::Url = url.parse().map_err(|_| "Ungültige Adresse".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Nur https-Adressen".into());
    }
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.unminimize();
        return w.set_focus().map_err(|e| e.to_string());
    }
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::External(parsed))
        .title(title)
        .inner_size(1280.0, 860.0)
        .build()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
