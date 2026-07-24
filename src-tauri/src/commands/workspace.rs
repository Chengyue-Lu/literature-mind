use tauri::State;

use crate::models::workspace::{
    EvidenceItemInput, GraphView, Module, ModuleEvidenceBoard, NodePositionInput,
    PaperDeletionImpact, Project, ProjectGraph, WorkspaceSessionState, WorkspaceViewState,
};
use crate::services::workspace_service::{self, ModuleInput};
use crate::state::AppState;

#[tauri::command]
pub fn list_projects(state: State<'_, AppState>) -> Result<Vec<Project>, String> {
    state
        .with_runtime(|runtime| workspace_service::list_projects(&runtime.database.connection))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_project(
    name: String,
    description: String,
    state: State<'_, AppState>,
) -> Result<Project, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::create_project(
            &mut runtime.database.connection,
            &paths,
            name,
            description,
        )
    })
}

#[tauri::command]
pub fn update_project(
    id: String,
    name: String,
    description: String,
    state: State<'_, AppState>,
) -> Result<Project, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::update_project(
            &mut runtime.database.connection,
            &paths,
            id,
            name,
            description,
        )
    })
}

#[tauri::command]
pub fn archive_project(id: String, state: State<'_, AppState>) -> Result<Project, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::archive_project(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn delete_project(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::delete_project(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn list_modules(project_id: String, state: State<'_, AppState>) -> Result<Vec<Module>, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::list_modules(&runtime.database.connection, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn get_module_evidence_board(
    module_id: String,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::get_module_evidence_board(&runtime.database.connection, module_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_evidence_lane(
    module_id: String,
    title: String,
    description: String,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::create_evidence_lane(
            &mut runtime.database.connection,
            &paths,
            module_id,
            title,
            description,
        )
    })
}

#[tauri::command]
pub fn update_evidence_lane(
    id: String,
    title: String,
    description: String,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::update_evidence_lane(
            &mut runtime.database.connection,
            &paths,
            id,
            title,
            description,
        )
    })
}

#[tauri::command]
pub fn delete_evidence_lane(
    id: String,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::delete_evidence_lane(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn reorder_evidence_lanes(
    module_id: String,
    lane_ids: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::reorder_evidence_lanes(
            &mut runtime.database.connection,
            &paths,
            module_id,
            lane_ids,
        )
    })
}

#[tauri::command]
pub fn assign_evidence_lane_batch(
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
    lane_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::assign_evidence_lane_batch(
            &mut runtime.database.connection,
            &paths,
            project_id,
            module_id,
            paper_ids,
            lane_id,
        )
    })
}

#[tauri::command]
pub fn assign_evidence_items_batch(
    project_id: String,
    module_id: String,
    items: Vec<EvidenceItemInput>,
    lane_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::assign_evidence_items_batch(
            &mut runtime.database.connection,
            &paths,
            project_id,
            module_id,
            items,
            lane_id,
        )
    })
}

#[tauri::command]
pub fn set_paper_importance_batch(
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
    importance: i64,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::set_paper_importance_batch(
            &mut runtime.database.connection,
            &paths,
            project_id,
            module_id,
            paper_ids,
            importance,
        )
    })
}

#[tauri::command]
pub fn move_papers_between_modules_batch(
    project_id: String,
    source_module_id: String,
    target_module_id: String,
    paper_ids: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::move_papers_between_modules_batch(
            &mut runtime.database.connection,
            &paths,
            project_id,
            source_module_id,
            target_module_id,
            paper_ids,
        )
    })
}

#[tauri::command]
pub fn remove_papers_from_module_batch(
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::remove_papers_from_module_batch(
            &mut runtime.database.connection,
            &paths,
            project_id,
            module_id,
            paper_ids,
        )
    })
}

#[tauri::command]
pub fn move_evidence_paper(
    source_project_id: String,
    source_module_id: String,
    paper_id: String,
    target_project_id: String,
    target_module_id: String,
    state: State<'_, AppState>,
) -> Result<ModuleEvidenceBoard, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::move_evidence_paper(
            &mut runtime.database.connection,
            &paths,
            source_project_id,
            source_module_id,
            paper_id,
            target_project_id,
            target_module_id,
        )
    })
}

#[tauri::command]
pub fn delete_paper_permanently(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::delete_paper_permanently(
            &mut runtime.database.connection,
            &paths,
            paper_id,
        )
    })
}

#[tauri::command]
pub fn get_paper_deletion_impact(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<PaperDeletionImpact, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::get_paper_deletion_impact(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_module(
    project_id: String,
    parent_id: Option<String>,
    name: String,
    description: String,
    color_key: String,
    state: State<'_, AppState>,
) -> Result<Module, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::create_module(
            &mut runtime.database.connection,
            &paths,
            ModuleInput {
                project_id,
                parent_id,
                name,
                description,
                color_key,
            },
        )
    })
}

#[tauri::command]
pub fn update_module(
    id: String,
    name: String,
    description: String,
    color_key: String,
    state: State<'_, AppState>,
) -> Result<Module, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::update_module(
            &mut runtime.database.connection,
            &paths,
            id,
            name,
            description,
            color_key,
        )
    })
}

#[tauri::command]
pub fn move_module(
    id: String,
    parent_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Module, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::move_module(&mut runtime.database.connection, &paths, id, parent_id)
    })
}

#[tauri::command]
pub fn delete_module(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::delete_module(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn get_project_graph(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::get_project_graph(&runtime.database.connection, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_node_positions(
    project_id: String,
    positions: Vec<NodePositionInput>,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::save_node_positions(
            &mut runtime.database.connection,
            &paths,
            project_id,
            positions,
        )
    })
}

#[tauri::command]
pub fn save_graph_view(
    project_id: String,
    view: GraphView,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::save_graph_view(
            &mut runtime.database.connection,
            &paths,
            project_id,
            view,
        )
    })
}

#[tauri::command]
pub fn list_workspace_views(state: State<'_, AppState>) -> Result<Vec<WorkspaceViewState>, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::list_workspace_views(&runtime.database.connection)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn get_workspace_session(state: State<'_, AppState>) -> Result<WorkspaceSessionState, String> {
    state
        .with_runtime(|runtime| {
            workspace_service::get_workspace_session(&runtime.database.connection)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn save_workspace_view_state(
    view: WorkspaceViewState,
    state: State<'_, AppState>,
) -> Result<WorkspaceViewState, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::save_workspace_view_state(&mut runtime.database.connection, &paths, view)
    })
}

#[tauri::command]
pub fn save_workspace_session(
    session: WorkspaceSessionState,
    state: State<'_, AppState>,
) -> Result<WorkspaceSessionState, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::save_workspace_session(&mut runtime.database.connection, &paths, session)
    })
}

#[tauri::command]
pub fn reset_workspace_persistence(state: State<'_, AppState>) -> Result<(), String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::reset_workspace_persistence(&mut runtime.database.connection, &paths)
    })
}

#[tauri::command]
pub fn auto_arrange_graph(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::auto_arrange_graph(&mut runtime.database.connection, &paths, project_id)
    })
}

#[tauri::command]
pub fn set_graph_node_hidden(
    project_id: String,
    node_type: String,
    ref_id: String,
    hidden: bool,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    write_command(&state, |runtime| {
        let paths = runtime.paths.clone();
        workspace_service::set_node_hidden(
            &mut runtime.database.connection,
            &paths,
            project_id,
            node_type,
            ref_id,
            hidden,
        )
    })
}

fn write_command<T>(
    state: &State<'_, AppState>,
    operation: impl FnOnce(&mut crate::state::AppRuntime) -> Result<T, crate::error::AppError>,
) -> Result<T, String> {
    state.with_runtime_mut(operation).map_err(|error| {
        state.log_error(&error.to_string());
        error.to_string()
    })
}
