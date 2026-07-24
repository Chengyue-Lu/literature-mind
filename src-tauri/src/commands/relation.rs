use tauri::State;

use crate::models::relation::{PaperRelation, RelationInput, RelationPaper};
use crate::models::workspace::ProjectGraph;
use crate::services::relation_service;
use crate::state::{AppRuntime, AppState};

#[tauri::command]
pub fn search_relation_papers(
    paper_id: String,
    project_id: Option<String>,
    query: String,
    state: State<'_, AppState>,
) -> Result<Vec<RelationPaper>, String> {
    state
        .with_runtime(|runtime| {
            relation_service::search_relation_papers(
                &runtime.database.connection,
                paper_id,
                project_id,
                query,
            )
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_paper_relations(
    paper_id: String,
    project_id: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<PaperRelation>, String> {
    state
        .with_runtime(|runtime| {
            relation_service::list_relations(&runtime.database.connection, paper_id, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_paper_relation(
    input: RelationInput,
    state: State<'_, AppState>,
) -> Result<PaperRelation, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        relation_service::create_relation(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_paper_relation(
    id: String,
    input: RelationInput,
    state: State<'_, AppState>,
) -> Result<PaperRelation, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        relation_service::update_relation(&mut runtime.database.connection, &paths, id, input)
    })
}

#[tauri::command]
pub fn delete_paper_relation(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        relation_service::delete_relation(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn get_expanded_project_graph(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    state
        .with_runtime(|runtime| {
            relation_service::get_expanded_project_graph(&runtime.database.connection, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn add_related_paper_to_project(
    project_id: String,
    paper_id: String,
    tags: Vec<String>,
    state: State<'_, AppState>,
) -> Result<ProjectGraph, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        relation_service::add_related_paper_to_project(
            &mut runtime.database.connection,
            &paths,
            project_id,
            paper_id,
            tags,
        )
    })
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
