//! Tokens und API-Schlüssel im Schlüsselbund des Betriebssystems
//! (Windows-Anmeldeinformationsverwaltung, unter Linux Secret Service wie GNOME Keyring oder KWallet).
//! Die Oberfläche kann Geheimnisse setzen und löschen, aber nie zurücklesen.

const SERVICE: &str = "mallu-desktop";

fn valid(key: &str) -> Result<(), String> {
    let ok = key == "quicksrv"
        || key == "affordablebytes"
        || key.strip_prefix("node:").is_some_and(|id| !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
    if ok { Ok(()) } else { Err(format!("Unbekannter Schlüssel „{key}“")) }
}

fn entry(key: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(SERVICE, key).map_err(store_error)
}

fn store_error(e: keyring::Error) -> String {
    match e {
        keyring::Error::PlatformFailure(_) | keyring::Error::NoStorageAccess(_) => format!(
            "Kein Schlüsselbund erreichbar. Unter Linux muss ein Secret-Service laufen (GNOME Keyring oder KWallet) und entsperrt sein. ({e})"
        ),
        e => format!("Schlüsselbund: {e}"),
    }
}

pub fn get(key: &str) -> Result<String, String> {
    match entry(key)?.get_password() {
        Ok(v) => Ok(v),
        Err(keyring::Error::NoEntry) => Err(format!("Für „{key}“ ist kein Schlüssel hinterlegt (Einstellungen)")),
        Err(e) => Err(store_error(e)),
    }
}

#[tauri::command]
pub fn secret_set(key: String, value: String) -> Result<(), String> {
    valid(&key)?;
    let value = value.trim();
    if value.is_empty() {
        return Err("Leerer Schlüssel".into());
    }
    entry(&key)?.set_password(value).map_err(store_error)
}

#[tauri::command]
pub fn secret_has(key: String) -> Result<bool, String> {
    valid(&key)?;
    match entry(&key)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(store_error(e)),
    }
}

#[tauri::command]
pub fn secret_delete(key: String) -> Result<(), String> {
    valid(&key)?;
    match entry(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(store_error(e)),
    }
}
