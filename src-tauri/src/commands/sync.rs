use tauri::State;

use crate::config::ensure_config;
use crate::models::sync::{
    ProjectRefreshReport, RebindCandidate, RefreshResult, ZoteroCollectionItem,
};
use crate::services::{library_service, sync_service};
use crate::state::AppState;
use crate::zotero::client::ZoteroClient;

#[tauri::command]
pub async fn refresh_paper_zotero(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<RefreshResult, String> {
    let (target, mapping) = state
        .with_runtime(|runtime| {
            Ok((
                sync_service::target_for_paper(&runtime.database.connection, &paper_id)?,
                ensure_config(&runtime.paths.config)?.field_mapping,
            ))
        })
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    let fetched = sync_service::fetch_refresh(&client, target, &mapping).await;
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            let report = sync_service::apply_refreshes(
                &mut runtime.database.connection,
                &paths,
                None,
                vec![fetched],
            )?;
            report
                .results
                .into_iter()
                .next()
                .ok_or_else(|| crate::error::AppError::State("刷新未返回结果".to_string()))
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub async fn refresh_project_zotero(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<ProjectRefreshReport, String> {
    let (targets, mapping) = state
        .with_runtime(|runtime| {
            Ok((
                sync_service::targets_for_project(&runtime.database.connection, &project_id)?,
                ensure_config(&runtime.paths.config)?.field_mapping,
            ))
        })
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    let mut fetched = Vec::with_capacity(targets.len());
    for target in targets {
        fetched.push(sync_service::fetch_refresh(&client, target, &mapping).await);
    }
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            sync_service::apply_refreshes(
                &mut runtime.database.connection,
                &paths,
                Some(project_id),
                fetched,
            )
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub async fn find_rebind_candidates(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<RebindCandidate>, String> {
    let metadata = state
        .with_runtime(|runtime| {
            sync_service::rebind_metadata(&runtime.database.connection, &paper_id)
        })
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    sync_service::find_rebind_candidates(&client, metadata)
        .await
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub async fn rebind_paper_zotero(
    paper_id: String,
    new_item_key: String,
    state: State<'_, AppState>,
) -> Result<RefreshResult, String> {
    let mapping = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.field_mapping))
        .map_err(|error| error.to_string())?;
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    let paper = library_service::fetch_paper(&client, &new_item_key, &mapping)
        .await
        .map_err(|error| error.to_string())?;
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            sync_service::apply_rebind(&mut runtime.database.connection, &paths, paper_id, &paper)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub async fn list_zotero_collections(
    state: State<'_, AppState>,
) -> Result<Vec<ZoteroCollectionItem>, String> {
    let client = ZoteroClient::new().map_err(|error| error.to_string())?;
    client
        .all_collections()
        .await
        .map(sync_service::collection_items)
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}
