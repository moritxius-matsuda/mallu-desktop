mod config;
mod http;
mod material;
mod secrets;
mod ssh;
mod windows;

pub fn run() {
    tauri::Builder::default()
        .manage(http::Http::new())
        .manage(ssh::Sessions::default())
        .setup(|app| {
            material::apply(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            config::config_get,
            config::config_save,
            secrets::secret_set,
            secrets::secret_has,
            secrets::secret_delete,
            http::node_health,
            http::node_api,
            http::quicksrv,
            http::affordablebytes,
            http::new_uuid,
            ssh::ssh_open,
            ssh::ssh_write,
            ssh::ssh_resize,
            ssh::ssh_close,
            windows::open_site,
            material::window_material,
        ])
        .run(tauri::generate_context!())
        .expect("mallu Desktop konnte nicht starten");
}
