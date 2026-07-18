use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::knowledge::{
    KnowledgeEntry, KnowledgeEntryInput, Note, NoteInput, PaperInfo, PaperProjectMembership,
    StandaloneNote, StandaloneNoteInput, StandaloneNotePositionInput, UpdatePaperProjectInput,
};
use crate::repositories::knowledge_repository as repository;
use crate::repositories::workspace_repository;

pub fn get_paper_info(connection: &Connection, paper_id: String) -> Result<PaperInfo, AppError> {
    repository::get_paper_info(connection, &paper_id)
}

pub fn list_paper_projects(
    connection: &Connection,
    paper_id: String,
) -> Result<Vec<PaperProjectMembership>, AppError> {
    repository::get_paper_info(connection, &paper_id)?;
    repository::list_paper_projects(connection, &paper_id)
}

pub fn update_paper_project(
    connection: &mut Connection,
    paths: &DataPaths,
    input: UpdatePaperProjectInput,
) -> Result<Vec<PaperProjectMembership>, AppError> {
    if !(1..=5).contains(&input.importance) {
        return Err(AppError::Validation("项目重要度必须为 1–5".to_string()));
    }
    const ROLES: &[&str] = &[
        "core",
        "supporting",
        "review",
        "method",
        "data",
        "validation",
        "comparison",
        "candidate",
    ];
    if !ROLES.contains(&input.project_role.as_str()) {
        return Err(AppError::Validation(format!(
            "未知项目角色 {}",
            input.project_role
        )));
    }
    let unique = input.module_ids.iter().collect::<HashSet<_>>();
    if unique.len() != input.module_ids.len() {
        return Err(AppError::Validation("目标模块不能重复".to_string()));
    }
    for module_id in &input.module_ids {
        if workspace_repository::module_project_id(connection, module_id)? != input.project_id {
            return Err(AppError::Validation(format!(
                "模块 {module_id} 不属于当前项目"
            )));
        }
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_paper_project(
        &transaction,
        &input.paper_id,
        &input.project_id,
        input.importance,
        &input.project_role,
        &input.module_ids,
        &now_utc(),
    )?;
    transaction.commit()?;
    repository::list_paper_projects(connection, &input.paper_id)
}

pub fn list_knowledge_entries(
    connection: &Connection,
    paper_id: String,
) -> Result<Vec<KnowledgeEntry>, AppError> {
    repository::get_paper_info(connection, &paper_id)?;
    repository::list_knowledge_entries(connection, &paper_id)
}

pub fn create_knowledge_entry(
    connection: &mut Connection,
    paths: &DataPaths,
    input: KnowledgeEntryInput,
) -> Result<KnowledgeEntry, AppError> {
    validate_entry(&input.entry_type, &input.title, &input.content_md)?;
    repository::get_paper_info(connection, &input.paper_id)?;
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let sort_order = repository::next_knowledge_sort_order(connection, &input.paper_id)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_knowledge_entry(
        &transaction,
        repository::NewKnowledgeEntry {
            id: &id,
            paper_id: &input.paper_id,
            entry_type: &input.entry_type,
            title: input.title.trim(),
            content_md: input.content_md.trim(),
            sort_order,
            now: &now,
        },
    )?;
    transaction.commit()?;
    find_entry(connection, &input.paper_id, &id)
}

pub fn update_knowledge_entry(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    entry_type: String,
    title: String,
    content_md: String,
) -> Result<KnowledgeEntry, AppError> {
    validate_entry(&entry_type, &title, &content_md)?;
    let paper_id = entry_paper_id(connection, &id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_knowledge_entry(
        &transaction,
        &id,
        &entry_type,
        title.trim(),
        content_md.trim(),
        &now_utc(),
    )?;
    transaction.commit()?;
    find_entry(connection, &paper_id, &id)
}

pub fn delete_knowledge_entry(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_knowledge_entry(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn reorder_knowledge_entries(
    connection: &mut Connection,
    paths: &DataPaths,
    paper_id: String,
    ordered_ids: Vec<String>,
) -> Result<Vec<KnowledgeEntry>, AppError> {
    let existing = repository::list_knowledge_entries(connection, &paper_id)?;
    let expected = existing
        .iter()
        .map(|entry| entry.id.as_str())
        .collect::<HashSet<_>>();
    let actual = ordered_ids
        .iter()
        .map(String::as_str)
        .collect::<HashSet<_>>();
    if expected != actual || ordered_ids.len() != actual.len() {
        return Err(AppError::Validation(
            "排序列表必须且只能包含该文献的全部关键条目".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::reorder_knowledge_entries(&transaction, &paper_id, &ordered_ids, &now_utc())?;
    transaction.commit()?;
    repository::list_knowledge_entries(connection, &paper_id)
}

pub fn promote_knowledge_entry(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    promoted: bool,
) -> Result<KnowledgeEntry, AppError> {
    let paper_id = entry_paper_id(connection, &id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::promote_knowledge_entry(&transaction, &id, promoted, &now_utc())?;
    transaction.commit()?;
    find_entry(connection, &paper_id, &id)
}

pub fn list_notes(connection: &Connection, paper_id: String) -> Result<Vec<Note>, AppError> {
    repository::get_paper_info(connection, &paper_id)?;
    repository::list_notes(connection, &paper_id)
}

pub fn create_note(
    connection: &mut Connection,
    paths: &DataPaths,
    input: NoteInput,
) -> Result<Note, AppError> {
    validate_note(&input.title, &input.content_md)?;
    repository::get_paper_info(connection, &input.paper_id)?;
    validate_note_parent(
        connection,
        &input.paper_id,
        input.parent_note_id.as_deref(),
        None,
    )?;
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let sort_order = repository::next_note_sort_order(
        connection,
        &input.paper_id,
        input.parent_note_id.as_deref(),
    )?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_note(
        &transaction,
        repository::NewNote {
            id: &id,
            paper_id: &input.paper_id,
            parent_note_id: input.parent_note_id.as_deref(),
            title: input.title.trim(),
            content_md: &input.content_md,
            sort_order,
            now: &now,
        },
    )?;
    transaction.commit()?;
    find_note(connection, &input.paper_id, &id)
}

pub fn update_note(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    parent_note_id: Option<String>,
    title: String,
    content_md: String,
) -> Result<Note, AppError> {
    validate_note(&title, &content_md)?;
    let paper_id = repository::note_paper_id(connection, &id)?;
    validate_note_parent(connection, &paper_id, parent_note_id.as_deref(), Some(&id))?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_note(
        &transaction,
        &id,
        parent_note_id.as_deref(),
        title.trim(),
        &content_md,
        &now_utc(),
    )?;
    transaction.commit()?;
    find_note(connection, &paper_id, &id)
}

pub fn delete_note(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_note_tree(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn list_standalone_notes(connection: &Connection) -> Result<Vec<StandaloneNote>, AppError> {
    repository::list_standalone_notes(connection)
}

pub fn create_standalone_note(
    connection: &mut Connection,
    paths: &DataPaths,
    input: StandaloneNoteInput,
) -> Result<StandaloneNote, AppError> {
    validate_note(&input.title, &input.content_md)?;
    validate_standalone_scope_and_links(connection, &input, None)?;
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let sort_order = repository::next_standalone_note_sort_order(connection)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_standalone_note(
        &transaction,
        repository::NewStandaloneNote {
            id: &id,
            title: input.title.trim(),
            content_md: &input.content_md,
            project_id: input.project_id.as_deref(),
            module_id: input.module_id.as_deref(),
            sort_order,
            now: &now,
        },
    )?;
    repository::replace_standalone_note_links(&transaction, &id, &input.links, &now)?;
    transaction.commit()?;
    find_standalone_note(connection, &id)
}

pub fn update_standalone_note(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    input: StandaloneNoteInput,
) -> Result<StandaloneNote, AppError> {
    validate_note(&input.title, &input.content_md)?;
    find_standalone_note(connection, &id)?;
    validate_standalone_scope_and_links(connection, &input, Some(&id))?;
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_standalone_note(
        &transaction,
        &id,
        input.title.trim(),
        &input.content_md,
        input.project_id.as_deref(),
        input.module_id.as_deref(),
        &now,
    )?;
    repository::replace_standalone_note_links(&transaction, &id, &input.links, &now)?;
    transaction.commit()?;
    find_standalone_note(connection, &id)
}

pub fn delete_standalone_note(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_standalone_note(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn save_standalone_note_position(
    connection: &mut Connection,
    paths: &DataPaths,
    input: StandaloneNotePositionInput,
) -> Result<StandaloneNote, AppError> {
    find_standalone_note(connection, &input.note_id)?;
    validate_standalone_layer_key(connection, &input.layer_key)?;
    if !input.x.is_finite()
        || !input.y.is_finite()
        || input.x.abs() > 10_000_000.0
        || input.y.abs() > 10_000_000.0
    {
        return Err(AppError::Validation("独立笔记坐标无效".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::save_standalone_note_position(
        &transaction,
        &input.note_id,
        &input.layer_key,
        input.x,
        input.y,
        &now_utc(),
    )?;
    transaction.commit()?;
    find_standalone_note(connection, &input.note_id)
}

fn validate_standalone_layer_key(connection: &Connection, layer_key: &str) -> Result<(), AppError> {
    if layer_key == "universe" {
        return Ok(());
    }
    let exists: bool = if let Some(project_id) = layer_key.strip_prefix("project:") {
        if project_id.is_empty() {
            return Err(AppError::Validation("独立笔记层级缺少目标".to_string()));
        }
        connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
            rusqlite::params![project_id],
            |row| row.get(0),
        )?
    } else if let Some(scope) = layer_key.strip_prefix("module:") {
        let Some((project_id, module_id)) = scope.split_once(':') else {
            return Err(AppError::Validation("模块层级缺少项目范围".to_string()));
        };
        if project_id.is_empty() || module_id.is_empty() || module_id.contains(':') {
            return Err(AppError::Validation("独立笔记模块层级无效".to_string()));
        }
        if module_id == "__unassigned__" {
            connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
                rusqlite::params![project_id],
                |row| row.get(0),
            )?
        } else {
            connection.query_row(
                "SELECT EXISTS(SELECT 1 FROM modules WHERE id = ?1 AND project_id = ?2)",
                rusqlite::params![module_id, project_id],
                |row| row.get(0),
            )?
        }
    } else {
        return Err(AppError::Validation("未知的独立笔记层级".to_string()));
    };
    if !exists {
        return Err(AppError::Validation("独立笔记层级目标不存在".to_string()));
    }
    Ok(())
}

fn validate_entry(entry_type: &str, title: &str, content: &str) -> Result<(), AppError> {
    const TYPES: &[&str] = &[
        "conclusion",
        "reference_idea",
        "method",
        "data",
        "limitation",
        "question",
    ];
    if !TYPES.contains(&entry_type) {
        return Err(AppError::Validation("未知关键条目类型".to_string()));
    }
    if title.trim().chars().count() > 120 {
        return Err(AppError::Validation("短标题不能超过 120 字符".to_string()));
    }
    if content.trim().is_empty() || content.chars().count() > 100_000 {
        return Err(AppError::Validation(
            "关键条目 Markdown 必须为 1–100000 字符".to_string(),
        ));
    }
    Ok(())
}

fn validate_note(title: &str, content: &str) -> Result<(), AppError> {
    if title.trim().is_empty() || title.trim().chars().count() > 120 {
        return Err(AppError::Validation(
            "笔记标题必须为 1–120 字符".to_string(),
        ));
    }
    if content.chars().count() > 500_000 {
        return Err(AppError::Validation(
            "笔记 Markdown 不能超过 500000 字符".to_string(),
        ));
    }
    Ok(())
}

fn validate_standalone_scope_and_links(
    connection: &Connection,
    input: &StandaloneNoteInput,
    note_id: Option<&str>,
) -> Result<(), AppError> {
    if let Some(project_id) = input.project_id.as_deref() {
        let exists: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
            rusqlite::params![project_id],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::Validation("独立笔记所属项目不存在".to_string()));
        }
    }
    if let Some(module_id) = input.module_id.as_deref() {
        let module_project = connection
            .query_row(
                "SELECT project_id FROM modules WHERE id = ?1",
                rusqlite::params![module_id],
                |row| row.get::<_, String>(0),
            )
            .optional()?
            .ok_or_else(|| AppError::Validation("独立笔记所属模块不存在".to_string()))?;
        if input.project_id.as_deref() != Some(module_project.as_str()) {
            return Err(AppError::Validation(
                "独立笔记所属模块必须位于所选项目中".to_string(),
            ));
        }
    }

    let mut targets = HashSet::new();
    for link in &input.links {
        if link.label.chars().count() > 80 {
            return Err(AppError::Validation(
                "笔记连接标签不能超过 80 字符".to_string(),
            ));
        }
        let key = (link.target_type.as_str(), link.target_ref_id.as_str());
        if !targets.insert(key) {
            return Err(AppError::Validation(
                "同一笔记不能重复连接同一目标".to_string(),
            ));
        }
        if link.target_type == "standalone_note" && note_id == Some(link.target_ref_id.as_str()) {
            return Err(AppError::Validation("独立笔记不能连接自身".to_string()));
        }
        let table = match link.target_type.as_str() {
            "project" => "projects",
            "module" => "modules",
            "paper" => "papers",
            "knowledge" => "knowledge_entries",
            "standalone_note" => "standalone_notes",
            _ => return Err(AppError::Validation("未知的笔记连接目标类型".to_string())),
        };
        let exists: bool = connection.query_row(
            &format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1)"),
            rusqlite::params![link.target_ref_id],
            |row| row.get(0),
        )?;
        if !exists {
            return Err(AppError::Validation("笔记连接目标不存在".to_string()));
        }
    }
    Ok(())
}

fn validate_note_parent(
    connection: &Connection,
    paper_id: &str,
    parent_id: Option<&str>,
    note_id: Option<&str>,
) -> Result<(), AppError> {
    if let Some(parent_id) = parent_id {
        if repository::note_paper_id(connection, parent_id)? != paper_id {
            return Err(AppError::Validation("父笔记不属于同一文献".to_string()));
        }
        if let Some(note_id) = note_id {
            if repository::parent_would_cycle(connection, note_id, parent_id)? {
                return Err(AppError::Validation("笔记层级不能形成循环".to_string()));
            }
        }
    }
    Ok(())
}

fn entry_paper_id(connection: &Connection, id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT paper_id FROM knowledge_entries WHERE id = ?1",
            rusqlite::params![id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("关键条目 {id}")))
}

fn find_entry(
    connection: &Connection,
    paper_id: &str,
    id: &str,
) -> Result<KnowledgeEntry, AppError> {
    repository::list_knowledge_entries(connection, paper_id)?
        .into_iter()
        .find(|entry| entry.id == id)
        .ok_or_else(|| AppError::NotFound(format!("关键条目 {id}")))
}

fn find_note(connection: &Connection, paper_id: &str, id: &str) -> Result<Note, AppError> {
    repository::list_notes(connection, paper_id)?
        .into_iter()
        .find(|note| note.id == id)
        .ok_or_else(|| AppError::NotFound(format!("笔记 {id}")))
}

fn find_standalone_note(connection: &Connection, id: &str) -> Result<StandaloneNote, AppError> {
    repository::list_standalone_notes(connection)?
        .into_iter()
        .find(|note| note.id == id)
        .ok_or_else(|| AppError::NotFound(format!("独立笔记 {id}")))
}
