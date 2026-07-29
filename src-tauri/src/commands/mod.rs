pub mod app;
pub mod board;
pub mod export;
pub mod knowledge;
pub mod library;
pub mod plugin_bridge;
pub mod relation;
pub mod search;
pub mod sync;
pub mod workspace;

use crate::search::{run_fts5_probe_impl, FtsProbeResult};
use crate::zotero::{check_connection, run_probe, ConnectionReport, ProbeReport};

#[tauri::command]
pub async fn zotero_check_connection() -> Result<ConnectionReport, String> {
    check_connection().await.map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn zotero_run_probe() -> Result<ProbeReport, String> {
    run_probe().await.map_err(|error| error.to_string())
}

#[tauri::command]
pub fn run_fts5_probe() -> Result<FtsProbeResult, String> {
    run_fts5_probe_impl().map_err(|error| error.to_string())
}
