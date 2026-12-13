//! Alle Anfragen an Mailserver und Anbieter laufen hier im Rust-Teil. So sieht die Oberfläche keine Tokens,
//! und es gibt keine CORS-Probleme.

use crate::{config, secrets};
use reqwest::{Client, Method};
use serde_json::Value;
use std::time::Duration;
use tauri::{AppHandle, State};

pub struct Http(pub Client);

impl Http {
    pub fn new() -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(20))
            .connect_timeout(Duration::from_secs(8))
            .user_agent(concat!("mallu-desktop/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("HTTP-Client");
        Self(client)
    }
}

const QUICKSRV_API: &str = "https://api.prod.quicksrv.io/api/v1";
/// AffordableBytes-Panel-API (Betreiber ByteHosting). Jede Anfrage braucht zusätzlich den Interface-Header.
const AB_API: &str = "https://backend.panel.affordablebytes.com";
const AB_INTERFACE: &str = "panel.affordablebytes.com";

fn method(m: &str) -> Result<Method, String> {
    match m {
        "GET" => Ok(Method::GET),
        "POST" => Ok(Method::POST),
        "PATCH" => Ok(Method::PATCH),
        "PUT" => Ok(Method::PUT),
        "DELETE" => Ok(Method::DELETE),
        _ => Err(format!("Methode {m} nicht erlaubt")),
    }
}

/// Pfade nur relativ zur API, damit niemand über die Oberfläche Anfragen an fremde Server mit Token schickt.
fn check_path(path: &str) -> Result<(), String> {
    if !path.starts_with('/') || path.starts_with("//") || path.contains("..") || path.contains('#') || path.contains('\\') {
        return Err(format!("Ungültiger Pfad {path}"));
    }
    Ok(())
}

async fn send(req: reqwest::RequestBuilder) -> Result<Value, String> {
    let res = req.send().await.map_err(net_error)?;
    let status = res.status();
    let text = res.text().await.map_err(|e| e.to_string())?;
    let body: Value = if text.trim().is_empty() { Value::Null } else { serde_json::from_str(&text).unwrap_or(Value::String(text.clone())) };
    if status.is_success() {
        return Ok(body);
    }
    // mallu-mail antwortet mit {"error": …}, quicksrv mit {"detail": …} (bei Validierung als Liste).
    let msg = body
        .get("error")
        .or_else(|| body.get("detail"))
        .map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string()))
        .unwrap_or_else(|| text.chars().take(300).collect());
    Err(format!("HTTP {}: {}", status.as_u16(), msg))
}

/// reqwest nennt die eigentliche Ursache (DNS, TLS, Verbindung abgelehnt) nur in der Fehlerkette.
fn net_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        return "Zeitüberschreitung".into();
    }
    let mut msg = if e.is_connect() { "Nicht erreichbar".to_string() } else { "Anfrage fehlgeschlagen".to_string() };
    let mut src = std::error::Error::source(&e);
    let mut last = String::new();
    while let Some(s) = src {
        last = s.to_string();
        src = s.source();
    }
    if !last.is_empty() {
        msg.push_str(": ");
        msg.push_str(&last);
    }
    msg
}

/// Öffentlicher Gesundheitscheck eines Nodes, ohne Token.
#[tauri::command]
pub async fn node_health(app: AppHandle, http: State<'_, Http>, id: String) -> Result<Value, String> {
    let node = config::node(&app, &id)?;
    let base = node.api_url.trim_end_matches('/');
    if base.is_empty() {
        return Err("Keine API-Adresse eingetragen".into());
    }
    // /health liefert bei Problemen 503 mit Inhalt, das ist hier kein Fehler.
    let started = std::time::Instant::now();
    let res = http.0.get(format!("{base}/health")).send().await.map_err(net_error)?;
    let latency = started.elapsed().as_millis() as u64;
    let code = res.status().as_u16();
    let mut v: Value = res.json().await.unwrap_or(Value::Null);
    if let Some(o) = v.as_object_mut() {
        o.insert("http_status".into(), code.into());
        o.insert("latency_ms".into(), latency.into());
    }
    Ok(v)
}

/// Admin-API eines mallu-mail Nodes (https://<host>/api/v1).
#[tauri::command]
pub async fn node_api(app: AppHandle, http: State<'_, Http>, id: String, method_name: String, path: String, body: Option<Value>) -> Result<Value, String> {
    check_path(&path)?;
    let node = config::node(&app, &id)?;
    let token = secrets::get(&format!("node:{id}"))?;
    let base = node.api_url.trim_end_matches('/');
    let mut req = http.0.request(method(&method_name)?, format!("{base}/api/v1{path}")).bearer_auth(token);
    if method_name != "GET" {
        req = req.header("X-Requested-With", "ferromail");
    }
    if let Some(b) = body {
        req = req.json(&b);
    }
    send(req).await
}

/// quicksrv.io-API. Bestellungen tragen einen Idempotency-Key, damit ein wiederholter Klick nicht doppelt bezahlt.
#[tauri::command]
pub async fn quicksrv(http: State<'_, Http>, method_name: String, path: String, body: Option<Value>, idempotency_key: Option<String>) -> Result<Value, String> {
    check_path(&path)?;
    let key = secrets::get("quicksrv")?;
    let mut req = http.0.request(method(&method_name)?, format!("{QUICKSRV_API}{path}")).bearer_auth(key);
    if let Some(k) = idempotency_key {
        req = req.header("Idempotency-Key", k);
    }
    if let Some(b) = body {
        req = req.json(&b);
    }
    send(req).await
}

/// AffordableBytes-API. Pfade beginnen mit /auth/ oder /user/, wie in deren API-Referenz.
#[tauri::command]
pub async fn affordablebytes(http: State<'_, Http>, method_name: String, path: String, body: Option<Value>) -> Result<Value, String> {
    check_path(&path)?;
    if !(path.starts_with("/auth/") || path.starts_with("/user/")) {
        return Err(format!("Ungültiger Pfad {path}"));
    }
    let key = secrets::get("affordablebytes")?;
    let mut req = http.0.request(method(&method_name)?, format!("{AB_API}{path}")).bearer_auth(key).header("interface", AB_INTERFACE);
    if let Some(b) = body {
        req = req.json(&b);
    }
    send(req).await
}

#[tauri::command]
pub fn new_uuid() -> String {
    uuid::Uuid::new_v4().to_string()
}
