use tauri::State;

use crate::models::board::{
    BoardViewportInput, CreateResearchBoardEdgeInput, CreateResearchBoardInput,
    CreateResearchBoardItemInput, DeliverResearchBoardSourceInput, FreezeResearchBoardSourceInput,
    ImportResearchAssetInput, ResearchAsset, ResearchBoard, ResearchBoardEdge, ResearchBoardItem,
    ResearchBoardItemSource, ResearchBoardSourceOption, ResearchBoardSummary,
    UpdateResearchBoardInput, UpdateResearchBoardItemInput, UpdateResearchBoardSourceInput,
};
use crate::services::board_service;
use crate::state::{AppRuntime, AppState};

#[tauri::command]
pub fn list_research_boards(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ResearchBoardSummary>, String> {
    state
        .with_runtime(|runtime| {
            board_service::list_boards(&runtime.database.connection, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn get_research_board(
    board_id: String,
    state: State<'_, AppState>,
) -> Result<ResearchBoard, String> {
    state
        .with_runtime(|runtime| board_service::get_board(&runtime.database.connection, board_id))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_research_board(
    input: CreateResearchBoardInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoard, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::create_board(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_research_board(
    input: UpdateResearchBoardInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoard, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::update_board(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn delete_research_board(board_id: String, state: State<'_, AppState>) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::delete_board(&mut runtime.database.connection, &paths, board_id)
    })
}

#[tauri::command]
pub fn create_research_board_item(
    input: CreateResearchBoardItemInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoardItem, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::create_item(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_research_board_item(
    input: UpdateResearchBoardItemInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoardItem, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::update_item(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn list_research_board_source_options(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ResearchBoardSourceOption>, String> {
    state
        .with_runtime(|runtime| {
            board_service::list_source_options(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn deliver_research_board_source(
    input: DeliverResearchBoardSourceInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoard, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::deliver_source(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn freeze_research_board_source(
    input: FreezeResearchBoardSourceInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoardItemSource, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::freeze_source(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_research_board_source(
    input: UpdateResearchBoardSourceInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoardItemSource, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::update_source_display(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn delete_research_board_source(
    source_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::delete_source(&mut runtime.database.connection, &paths, source_id)
    })
}

#[tauri::command]
pub fn delete_research_board_item(
    item_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::delete_item(&mut runtime.database.connection, &paths, item_id)
    })
}

#[tauri::command]
pub fn create_research_board_edge(
    input: CreateResearchBoardEdgeInput,
    state: State<'_, AppState>,
) -> Result<ResearchBoardEdge, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::create_edge(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn delete_research_board_edge(
    edge_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::delete_edge(&mut runtime.database.connection, &paths, edge_id)
    })
}

#[tauri::command]
pub fn save_research_board_viewport(
    input: BoardViewportInput,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::save_viewport(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn import_research_asset(
    input: ImportResearchAssetInput,
    state: State<'_, AppState>,
) -> Result<ResearchAsset, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::import_asset(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn import_research_asset_from_path(
    source_path: String,
    state: State<'_, AppState>,
) -> Result<ResearchAsset, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        board_service::import_asset_from_path(&mut runtime.database.connection, &paths, source_path)
    })
}

#[tauri::command]
pub fn get_research_asset_bytes(
    asset_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<u8>, String> {
    state
        .with_runtime(|runtime| {
            board_service::get_asset_bytes(&runtime.database.connection, &runtime.paths, asset_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn open_research_board_resource(
    resource_kind: String,
    resource_uri: String,
) -> Result<(), String> {
    board_service::open_resource(&resource_kind, &resource_uri).map_err(|error| error.to_string())
}

fn write<T>(
    state: &State<'_, AppState>,
    operation: impl FnOnce(&mut AppRuntime) -> Result<T, crate::error::AppError>,
) -> Result<T, String> {
    state.with_runtime_mut(operation).map_err(|error| {
        state.log_error(&error.to_string());
        error.to_string()
    })
}
