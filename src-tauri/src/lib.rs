mod commands;
pub mod error;
mod search;
mod zotero;

pub use search::{run_fts5_probe_impl, FtsProbeResult};
pub use zotero::{
    run_probe, sanitized_fixture, validate_sanitized_fixture, MetricMatch, ProbeReport,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::zotero_check_connection,
            commands::zotero_run_probe,
            commands::run_fts5_probe,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run LiteratureMind");
}
