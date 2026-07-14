use std::collections::HashMap;

use rusqlite::{Connection, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::workspace::{GraphView, Module, NodePositionInput, Project, ProjectGraph};
use crate::repositories::workspace_repository as repository;

pub fn list_projects(connection: &Connection) -> Result<Vec<Project>, AppError> {
    repository::list_projects(connection)
}

pub fn create_project(
    connection: &mut Connection,
    paths: &DataPaths,
    name: String,
    description: String,
) -> Result<Project, AppError> {
    let name = validate_name(name, "项目名称")?;
    let description = validate_description(description)?;
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let sort_order = repository::next_project_sort_order(connection)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_project(
        &transaction,
        repository::NewProject {
            id: &id,
            name: &name,
            description: &description,
            sort_order,
            now: &now,
        },
    )?;
    transaction.commit()?;
    repository::get_project(connection, &id)
}

pub fn update_project(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    name: String,
    description: String,
) -> Result<Project, AppError> {
    let name = validate_name(name, "项目名称")?;
    let description = validate_description(description)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_project(&transaction, &id, &name, &description, &now_utc())?;
    transaction.commit()?;
    repository::get_project(connection, &id)
}

pub fn archive_project(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<Project, AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::archive_project(&transaction, &id, &now_utc())?;
    transaction.commit()?;
    repository::get_project(connection, &id)
}

pub fn delete_project(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_project(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn list_modules(connection: &Connection, project_id: String) -> Result<Vec<Module>, AppError> {
    repository::get_project(connection, &project_id)?;
    repository::list_modules(connection, &project_id)
}

pub struct ModuleInput {
    pub project_id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub description: String,
    pub color_key: String,
}

pub fn create_module(
    connection: &mut Connection,
    paths: &DataPaths,
    input: ModuleInput,
) -> Result<Module, AppError> {
    let name = validate_name(input.name, "模块名称")?;
    let description = validate_description(input.description)?;
    let color_key = validate_color_key(input.color_key)?;
    repository::get_project(connection, &input.project_id)?;
    validate_parent_project(connection, &input.project_id, input.parent_id.as_deref())?;
    prepare_write(connection, paths)?;
    let sort_order = repository::next_module_sort_order(
        connection,
        &input.project_id,
        input.parent_id.as_deref(),
    )?;
    let module_count = repository::module_count(connection, &input.project_id)?;
    let column = module_count % 5;
    let row = module_count / 5;
    let x = 240.0 + column as f64 * 170.0;
    let y = -260.0 + row as f64 * 150.0;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_module(
        &transaction,
        repository::NewModule {
            id: &id,
            project_id: &input.project_id,
            parent_id: input.parent_id.as_deref(),
            name: &name,
            description: &description,
            color_key: &color_key,
            sort_order,
            x,
            y,
            now: &now,
        },
    )?;
    transaction.commit()?;
    find_module(connection, &input.project_id, &id)
}

pub fn update_module(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    name: String,
    description: String,
    color_key: String,
) -> Result<Module, AppError> {
    let name = validate_name(name, "模块名称")?;
    let description = validate_description(description)?;
    let color_key = validate_color_key(color_key)?;
    let project_id = repository::module_project_id(connection, &id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_module(
        &transaction,
        &id,
        &name,
        &description,
        &color_key,
        &now_utc(),
    )?;
    transaction.commit()?;
    find_module(connection, &project_id, &id)
}

pub fn move_module(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    parent_id: Option<String>,
) -> Result<Module, AppError> {
    let project_id = repository::module_project_id(connection, &id)?;
    if parent_id.as_deref() == Some(id.as_str()) {
        return Err(AppError::Validation(
            "模块不能成为自己的父模块。".to_string(),
        ));
    }
    validate_parent_project(connection, &project_id, parent_id.as_deref())?;
    if let Some(parent) = parent_id.as_deref() {
        if repository::parent_would_create_cycle(connection, &id, parent)? {
            return Err(AppError::Validation(
                "移动会形成模块循环，操作已取消。".to_string(),
            ));
        }
    }
    prepare_write(connection, paths)?;
    let sort_order =
        repository::next_module_sort_order(connection, &project_id, parent_id.as_deref())?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::move_module(
        &transaction,
        &id,
        parent_id.as_deref(),
        sort_order,
        &now_utc(),
    )?;
    transaction.commit()?;
    find_module(connection, &project_id, &id)
}

pub fn delete_module(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_module_tree(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn get_project_graph(
    connection: &Connection,
    project_id: String,
) -> Result<ProjectGraph, AppError> {
    repository::get_project_graph(connection, &project_id)
}

pub fn save_node_positions(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    positions: Vec<NodePositionInput>,
) -> Result<ProjectGraph, AppError> {
    if positions.len() > 2000 {
        return Err(AppError::Validation(
            "单次位置保存不能超过 2000 个节点。".to_string(),
        ));
    }
    for position in &positions {
        if !matches!(
            position.node_type.as_str(),
            "project" | "module" | "paper" | "knowledge"
        ) {
            return Err(AppError::Validation(
                "只允许保存项目、模块、文献和关键条目节点位置。".to_string(),
            ));
        }
        if !position.x.is_finite()
            || !position.y.is_finite()
            || position.x.abs() > 10_000_000.0
            || position.y.abs() > 10_000_000.0
        {
            return Err(AppError::Validation("节点坐标无效。".to_string()));
        }
    }
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    for position in positions {
        repository::update_node_position(
            &transaction,
            &project_id,
            &position.node_type,
            &position.ref_id,
            position.x,
            position.y,
            &now,
        )?;
    }
    transaction.commit()?;
    repository::get_project_graph(connection, &project_id)
}

pub fn auto_arrange_graph(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
) -> Result<ProjectGraph, AppError> {
    let graph = repository::get_project_graph(connection, &project_id)?;
    let modules = graph
        .nodes
        .iter()
        .filter(|node| node.node_type == "module")
        .collect::<Vec<_>>();
    let mut centers = HashMap::new();
    centers.insert(project_id.clone(), (0.0, 0.0));
    let module_count = modules.len().max(1);
    let mut positions = Vec::new();
    for (index, node) in modules.iter().enumerate() {
        if node.pinned {
            centers.insert(node.ref_id.clone(), (node.x, node.y));
            continue;
        }
        let angle = std::f64::consts::TAU * index as f64 / module_count as f64;
        let position = (angle.cos() * 280.0, angle.sin() * 280.0);
        centers.insert(node.ref_id.clone(), position);
        positions.push(NodePositionInput {
            node_type: "module".to_string(),
            ref_id: node.ref_id.clone(),
            x: position.0,
            y: position.1,
        });
    }
    let mut parent_by_paper = HashMap::new();
    for edge in &graph.edges {
        if graph
            .nodes
            .iter()
            .any(|node| node.ref_id == edge.target_ref_id && node.node_type == "paper")
        {
            parent_by_paper
                .entry(edge.target_ref_id.clone())
                .or_insert_with(|| edge.source_ref_id.clone());
        }
    }
    let mut group_indexes: HashMap<String, usize> = HashMap::new();
    for node in graph.nodes.iter().filter(|node| node.node_type == "paper") {
        if node.pinned {
            continue;
        }
        let parent = parent_by_paper
            .get(&node.ref_id)
            .cloned()
            .unwrap_or_else(|| project_id.clone());
        let index = group_indexes.entry(parent.clone()).or_default();
        let ring = *index / 10;
        let slot = *index % 10;
        let radius = 115.0 + ring as f64 * 72.0;
        let angle = std::f64::consts::TAU * slot as f64 / 10.0 + ring as f64 * 0.22;
        let center = centers.get(&parent).copied().unwrap_or((0.0, 0.0));
        positions.push(NodePositionInput {
            node_type: "paper".to_string(),
            ref_id: node.ref_id.clone(),
            x: center.0 + angle.cos() * radius,
            y: center.1 + angle.sin() * radius,
        });
        *index += 1;
    }
    save_node_positions(connection, paths, project_id, positions)
}

pub fn set_node_hidden(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    node_type: String,
    ref_id: String,
    hidden: bool,
) -> Result<ProjectGraph, AppError> {
    if !matches!(node_type.as_str(), "module" | "paper" | "knowledge") {
        return Err(AppError::Validation("项目根节点不能隐藏".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_node_hidden(
        &transaction,
        &project_id,
        &node_type,
        &ref_id,
        hidden,
        &now_utc(),
    )?;
    transaction.commit()?;
    repository::get_project_graph(connection, &project_id)
}

pub fn save_graph_view(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    view: GraphView,
) -> Result<ProjectGraph, AppError> {
    if !view.viewport_x.is_finite()
        || !view.viewport_y.is_finite()
        || !view.zoom.is_finite()
        || !(0.05..=10.0).contains(&view.zoom)
    {
        return Err(AppError::Validation("图谱视口参数无效。".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_graph_view(&transaction, &project_id, &view, &now_utc())?;
    transaction.commit()?;
    repository::get_project_graph(connection, &project_id)
}

fn validate_name(value: String, label: &str) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 120 {
        return Err(AppError::Validation(format!(
            "{label}必须为 1–120 个字符。"
        )));
    }
    Ok(trimmed.to_string())
}

fn validate_description(value: String) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.chars().count() > 10_000 {
        return Err(AppError::Validation(
            "说明不能超过 10000 个字符。".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_color_key(value: String) -> Result<String, AppError> {
    let trimmed = value.trim();
    let valid = !trimmed.is_empty()
        && trimmed.len() <= 32
        && trimmed
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_'));
    if !valid {
        return Err(AppError::Validation(
            "模块颜色键只能包含字母、数字、连字符和下划线。".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_parent_project(
    connection: &Connection,
    project_id: &str,
    parent_id: Option<&str>,
) -> Result<(), AppError> {
    if let Some(parent_id) = parent_id {
        let parent_project = repository::module_project_id(connection, parent_id)?;
        if parent_project != project_id {
            return Err(AppError::Validation("父模块不属于当前项目。".to_string()));
        }
    }
    Ok(())
}

fn find_module(connection: &Connection, project_id: &str, id: &str) -> Result<Module, AppError> {
    repository::list_modules(connection, project_id)?
        .into_iter()
        .find(|module| module.id == id)
        .ok_or_else(|| AppError::NotFound(format!("模块 {id}")))
}
