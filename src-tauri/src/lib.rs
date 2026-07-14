mod commands;
mod config;
mod data_root;
mod db;
pub mod error;
mod logging;
mod search;
mod state;
mod zotero;

pub use search::{run_fts5_probe_impl, FtsProbeResult};
pub use zotero::{
    run_probe, sanitized_fixture, validate_sanitized_fixture, MetricMatch, ProbeReport,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .setup(|app| {
            use tauri::Manager;
            let state = app.state::<state::AppState>();
            state::initialize_on_startup(app.handle(), &state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::initialize_data_root,
            commands::app::get_app_status,
            commands::app::create_manual_backup,
            commands::app::list_backups,
            commands::zotero_check_connection,
            commands::zotero_run_probe,
            commands::run_fts5_probe,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run LiteratureMind");
}
