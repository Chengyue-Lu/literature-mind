use tauri::State;

use crate::config::ensure_config;
use crate::models::library::{
    ImportPaperInput, ImportedPaper, PaperAttachment, ZoteroSearchResult,
};
use crate::services::library_service;
use crate::state::AppState;
use crate::zotero::client::ZoteroClient;

#[tauri::command]
pub async fn search_zotero(
    query: String,
    project_id: String,
    collection_key: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<ZoteroSearchResult>, String> {
    let mapping = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.field_mapping))
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    let candidates = library_service::fetch_search_candidates(
        &client,
        &query,
        collection_key.as_deref(),
        &mapping,
    )
    .await
    .map_err(|error| {
        state.log_error(&error.to_string());
        error.to_string()
    })?;
    state
        .with_runtime(|runtime| {
            library_service::enrich_search_results(
                &runtime.database.connection,
                &project_id,
                candidates,
            )
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn import_zotero_paper(
    input: ImportPaperInput,
    state: State<'_, AppState>,
) -> Result<ImportedPaper, String> {
    let mapping = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.field_mapping))
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    let paper = library_service::fetch_paper(&client, &input.item_key, &mapping)
        .await
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })?;
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            library_service::import_paper(&mut runtime.database.connection, &paths, input, &paper)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn list_paper_attachments(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<PaperAttachment>, String> {
    state
        .with_runtime(|runtime| {
            library_service::list_attachments(&runtime.database.connection, &paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn open_local_attachment(
    attachment_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state
        .with_runtime(|runtime| {
            library_service::open_attachment(&runtime.database.connection, &attachment_id)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn open_zotero_location(
    attachment_key: String,
    page_index: Option<i64>,
    annotation_key: Option<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    library_service::open_zotero_location(&attachment_key, page_index, annotation_key.as_deref())
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn remove_paper_from_project(
    project_id: String,
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            library_service::remove_from_project(
                &mut runtime.database.connection,
                &paths,
                project_id,
                paper_id,
            )
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_paper_visual_attributes(
    project_id: String,
    paper_id: String,
    importance: i64,
    reading_level: i64,
    state: State<'_, AppState>,
) -> Result<crate::models::workspace::ProjectGraph, String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            library_service::update_visual_attributes(
                &mut runtime.database.connection,
                &paths,
                project_id,
                paper_id,
                importance,
                reading_level,
            )
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn move_paper_to_modules(
    project_id: String,
    paper_id: String,
    module_ids: Vec<String>,
    state: State<'_, AppState>,
) -> Result<crate::models::workspace::ProjectGraph, String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            library_service::move_paper_to_modules(
                &mut runtime.database.connection,
                &paths,
                project_id,
                paper_id,
                module_ids,
            )
        })
        .map_err(|error| error.to_string())
}
