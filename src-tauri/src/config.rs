//! Einstellungen der App als JSON im Konfigurationsordner. Geheimnisse (Tokens, API-Schlüssel) stehen nie hier,
//! sondern im Schlüsselbund des Betriebssystems (siehe secrets.rs).

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Node {
    /// Kurze, feste Kennung, z. B. "node1". Unter ihr liegt das Admin-Token im Schlüsselbund.
    pub id: String,
    pub name: String,
    /// Anbieter zur Anzeige: "affordablebytes", "quicksrv" oder frei.
    pub provider: String,
    /// Basisadresse des Mailservers ohne /api/v1, z. B. https://mx1.mal.lu
    pub api_url: String,
    pub ssh_host: String,
    pub ssh_user: String,
    pub ssh_port: u16,
    /// Ländercode (ISO 3166-1, z. B. DE) und Ort, nur zur Anzeige.
    pub country: String,
    pub city: String,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Config {
    pub nodes: Vec<Node>,
    pub admin_url: String,
    pub quicksrv_panel: String,
    pub affordablebytes_panel: String,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            nodes: Vec::new(),
            admin_url: "https://mal.lu/admin".into(),
            quicksrv_panel: "https://quicksrv.io".into(),
            affordablebytes_panel: "https://affordablebytes.com".into(),
        }
    }
}

fn path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("config.json"))
}

pub fn load(app: &AppHandle) -> Config {
    path(app)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn node(app: &AppHandle, id: &str) -> Result<Node, String> {
    load(app).nodes.into_iter().find(|n| n.id == id).ok_or_else(|| format!("Node „{id}“ ist nicht eingerichtet"))
}

#[tauri::command]
pub fn config_get(app: AppHandle) -> Config {
    load(&app)
}

#[tauri::command]
pub fn config_save(app: AppHandle, config: Config) -> Result<(), String> {
    for n in &config.nodes {
        if n.id.is_empty() || !n.id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return Err(format!("Ungültige Node-Kennung „{}“: nur Buchstaben, Ziffern, - und _", n.id));
        }
        if !n.api_url.is_empty() && !n.api_url.starts_with("https://") {
            return Err(format!("Die API-Adresse von {} muss mit https:// beginnen", n.name));
        }
    }
    let json = serde_json::to_string_pretty(&config).map_err(|e| e.to_string())?;
    std::fs::write(path(&app)?, json).map_err(|e| e.to_string())
}
