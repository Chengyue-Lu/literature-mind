use tauri::State;

use crate::models::export::ExportInfo;
use crate::services::export_service;
use crate::state::AppState;

#[tauri::command]
pub fn export_project_json(
    project_id: String,
    include_images: bool,
    state: State<'_, AppState>,
) -> Result<ExportInfo, String> {
    state
        .with_runtime(|runtime| {
            export_service::export_project_json(
                &runtime.database.connection,
                &runtime.paths,
                &project_id,
                include_images,
            )
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn export_project_markdown(
    project_id: String,
    include_images: bool,
    state: State<'_, AppState>,
) -> Result<ExportInfo, String> {
    state
        .with_runtime(|runtime| {
            export_service::export_project_markdown(
                &runtime.database.connection,
                &runtime.paths,
                &project_id,
                include_images,
            )
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}
