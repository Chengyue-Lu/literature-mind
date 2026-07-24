use tauri::State;

use crate::models::knowledge::{
    KnowledgeEntry, KnowledgeEntryInput, Note, NoteInput, PaperInfo, PaperProjectMembership,
    StandaloneNote, StandaloneNoteInput, StandaloneNotePositionInput, StandaloneNoteReference,
    UpdatePaperProjectInput,
};
use crate::services::knowledge_service;
use crate::state::{AppRuntime, AppState};

#[tauri::command]
pub fn get_paper_info(paper_id: String, state: State<'_, AppState>) -> Result<PaperInfo, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::get_paper_info(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_paper_projects(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<PaperProjectMembership>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_paper_projects(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_project_paper_tags(
    project_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_project_paper_tags(&runtime.database.connection, project_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn update_paper_project(
    input: UpdatePaperProjectInput,
    state: State<'_, AppState>,
) -> Result<Vec<PaperProjectMembership>, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::update_paper_project(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn list_knowledge_entries(
    paper_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<KnowledgeEntry>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_knowledge_entries(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_knowledge_entry(
    input: KnowledgeEntryInput,
    state: State<'_, AppState>,
) -> Result<KnowledgeEntry, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::create_knowledge_entry(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_knowledge_entry(
    id: String,
    entry_type: String,
    title: String,
    content_md: String,
    state: State<'_, AppState>,
) -> Result<KnowledgeEntry, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::update_knowledge_entry(
            &mut runtime.database.connection,
            &paths,
            id,
            entry_type,
            title,
            content_md,
        )
    })
}

#[tauri::command]
pub fn delete_knowledge_entry(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::delete_knowledge_entry(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn reorder_knowledge_entries(
    paper_id: String,
    ordered_ids: Vec<String>,
    state: State<'_, AppState>,
) -> Result<Vec<KnowledgeEntry>, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::reorder_knowledge_entries(
            &mut runtime.database.connection,
            &paths,
            paper_id,
            ordered_ids,
        )
    })
}

#[tauri::command]
pub fn promote_knowledge_entry(
    id: String,
    promoted: bool,
    state: State<'_, AppState>,
) -> Result<KnowledgeEntry, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::promote_knowledge_entry(
            &mut runtime.database.connection,
            &paths,
            id,
            promoted,
        )
    })
}

#[tauri::command]
pub fn list_notes(paper_id: String, state: State<'_, AppState>) -> Result<Vec<Note>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_notes(&runtime.database.connection, paper_id)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_note(input: NoteInput, state: State<'_, AppState>) -> Result<Note, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::create_note(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_note(
    id: String,
    parent_note_id: Option<String>,
    title: String,
    content_md: String,
    state: State<'_, AppState>,
) -> Result<Note, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::update_note(
            &mut runtime.database.connection,
            &paths,
            id,
            parent_note_id,
            title,
            content_md,
        )
    })
}

#[tauri::command]
pub fn delete_note(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::delete_note(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn list_standalone_notes(state: State<'_, AppState>) -> Result<Vec<StandaloneNote>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_standalone_notes(&runtime.database.connection)
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn list_standalone_note_backlinks(
    target_type: String,
    target_ref_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<StandaloneNoteReference>, String> {
    state
        .with_runtime(|runtime| {
            knowledge_service::list_standalone_note_backlinks(
                &runtime.database.connection,
                target_type,
                target_ref_id,
            )
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn create_standalone_note(
    input: StandaloneNoteInput,
    state: State<'_, AppState>,
) -> Result<StandaloneNote, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::create_standalone_note(&mut runtime.database.connection, &paths, input)
    })
}

#[tauri::command]
pub fn update_standalone_note(
    id: String,
    input: StandaloneNoteInput,
    state: State<'_, AppState>,
) -> Result<StandaloneNote, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::update_standalone_note(
            &mut runtime.database.connection,
            &paths,
            id,
            input,
        )
    })
}

#[tauri::command]
pub fn delete_standalone_note(id: String, state: State<'_, AppState>) -> Result<(), String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::delete_standalone_note(&mut runtime.database.connection, &paths, id)
    })
}

#[tauri::command]
pub fn save_standalone_note_position(
    input: StandaloneNotePositionInput,
    state: State<'_, AppState>,
) -> Result<StandaloneNote, String> {
    write(&state, |runtime| {
        let paths = runtime.paths.clone();
        knowledge_service::save_standalone_note_position(
            &mut runtime.database.connection,
            &paths,
            input,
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
