//! SSH-Terminal: startet das ssh-Programm des Systems (OpenSSH, unter Windows 10/11 eingebaut) in einem Pseudo-Terminal.
//! So gelten ~/.ssh/config, Schlüssel, Agent und known_hosts wie gewohnt. Ausgabe geht per Event nur an das Hauptfenster (xterm.js), nie an Fenster mit fremden Seiten.

use crate::config;
use base64::Engine;
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

struct Session {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn Child + Send + Sync>,
}

#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, Session>>);

fn safe(s: &str) -> bool {
    !s.is_empty() && !s.starts_with('-') && s.chars().all(|c| c.is_ascii_alphanumeric() || ".-_:".contains(c))
}

#[tauri::command]
pub fn ssh_open(app: AppHandle, sessions: State<'_, Sessions>, id: String, cols: u16, rows: u16) -> Result<String, String> {
    let node = config::node(&app, &id)?;
    let user = if node.ssh_user.is_empty() { "root".to_string() } else { node.ssh_user.clone() };
    if !safe(&node.ssh_host) || !safe(&user) {
        return Err("SSH-Host oder Benutzer fehlt oder enthält ungültige Zeichen".into());
    }
    let port = if node.ssh_port == 0 { 22 } else { node.ssh_port };

    let pty = native_pty_system()
        .openpty(PtySize { rows: rows.max(5), cols: cols.max(20), pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;
    let mut cmd = CommandBuilder::new("ssh");
    cmd.args(["-p", &port.to_string(), "-o", "ServerAliveInterval=30", "-l", &user, "--", &node.ssh_host]);
    cmd.env("TERM", "xterm-256color");
    let child = pty.slave.spawn_command(cmd).map_err(|e| format!("ssh konnte nicht gestartet werden (OpenSSH installiert?): {e}"))?;
    drop(pty.slave);

    let mut reader = pty.master.try_clone_reader().map_err(|e| e.to_string())?;
    let writer = pty.master.take_writer().map_err(|e| e.to_string())?;
    let sid = uuid::Uuid::new_v4().simple().to_string();

    let (app2, sid2) = (app.clone(), sid.clone());
    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let data = base64::engine::general_purpose::STANDARD.encode(&buf[..n]);
                    let _ = app2.emit_to("main", &format!("ssh-data:{sid2}"), data);
                }
            }
        }
        let _ = app2.emit_to("main", &format!("ssh-exit:{sid2}"), ());
    });

    sessions.0.lock().unwrap().insert(sid.clone(), Session { master: pty.master, writer, child });
    Ok(sid)
}

#[tauri::command]
pub fn ssh_write(sessions: State<'_, Sessions>, sid: String, data: String) -> Result<(), String> {
    let mut map = sessions.0.lock().unwrap();
    let s = map.get_mut(&sid).ok_or("Sitzung beendet")?;
    s.writer.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    s.writer.flush().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ssh_resize(sessions: State<'_, Sessions>, sid: String, cols: u16, rows: u16) -> Result<(), String> {
    let map = sessions.0.lock().unwrap();
    let s = map.get(&sid).ok_or("Sitzung beendet")?;
    s.master.resize(PtySize { rows: rows.max(5), cols: cols.max(20), pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ssh_close(sessions: State<'_, Sessions>, sid: String) {
    if let Some(mut s) = sessions.0.lock().unwrap().remove(&sid) {
        let _ = s.child.kill();
    }
}
