use tauri::State;

use crate::models::local_search::{RebuildIndexResult, RecentPaper, SearchRequest, SearchResponse};
use crate::services::search_service;
use crate::state::AppState;

#[tauri::command]
pub fn search_local_knowledge(
    request: SearchRequest,
    state: State<'_, AppState>,
) -> Result<SearchResponse, String> {
    state
        .with_runtime(|runtime| {
            search_service::search_local_knowledge(&runtime.database.connection, request)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_recent_papers(
    limit: i64,
    state: State<'_, AppState>,
) -> Result<Vec<RecentPaper>, String> {
    state
        .with_runtime(|runtime| {
            search_service::list_recent_papers(&runtime.database.connection, limit)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn rebuild_search_index(state: State<'_, AppState>) -> Result<RebuildIndexResult, String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            search_service::rebuild_search_index(&mut runtime.database.connection, &paths)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}
