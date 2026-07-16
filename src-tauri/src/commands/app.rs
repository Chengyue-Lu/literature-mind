use std::path::PathBuf;

use tauri::State;

use crate::db::backup::{self, BackupInfo};
use crate::db::{initialize_database, LATEST_SCHEMA_VERSION};
use crate::models::app::{AppPreferences, UpdateAppPreferencesInput};
use crate::services::preferences_service;
use crate::state::{executable_directory, initialize_selected_root, AppState, AppStatus};

#[tauri::command]
pub fn initialize_data_root(
    selected_root: String,
    state: State<'_, AppState>,
) -> Result<AppStatus, String> {
    let result = executable_directory()
        .and_then(|directory| initialize_selected_root(&PathBuf::from(selected_root), &directory))
        .and_then(|runtime| state.replace_runtime(runtime))
        .and_then(|()| state.status());
    result.map_err(|error| {
        state.log_error(&error.to_string());
        error.to_string()
    })
}

#[tauri::command]
pub fn get_app_status(state: State<'_, AppState>) -> Result<AppStatus, String> {
    state.status().map_err(|error| error.to_string())
}

#[tauri::command]
pub fn get_app_preferences(state: State<'_, AppState>) -> Result<AppPreferences, String> {
    state
        .with_runtime(|runtime| preferences_service::get_preferences(&runtime.database.connection))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_app_preferences(
    input: UpdateAppPreferencesInput,
    state: State<'_, AppState>,
) -> Result<AppPreferences, String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            preferences_service::update_preferences(&mut runtime.database.connection, &paths, input)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn create_manual_backup(state: State<'_, AppState>) -> Result<BackupInfo, String> {
    state
        .with_runtime(|runtime| {
            backup::create_manual_backup(&runtime.database.connection, &runtime.paths)
        })
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn list_backups(state: State<'_, AppState>) -> Result<Vec<BackupInfo>, String> {
    state
        .with_runtime(|runtime| backup::list_backups(&runtime.paths))
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}

#[tauri::command]
pub fn restore_backup(
    backup_name: String,
    state: State<'_, AppState>,
) -> Result<AppStatus, String> {
    state
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            backup::restore_backup(
                &mut runtime.database.connection,
                &paths,
                &backup_name,
                LATEST_SCHEMA_VERSION,
            )?;
            runtime.database = initialize_database(&paths)?;
            Ok(())
        })
        .and_then(|()| state.status())
        .map_err(|error| {
            state.log_error(&error.to_string());
            error.to_string()
        })
}
