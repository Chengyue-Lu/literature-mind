use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::workspace::{
    EvidenceItemInput, EvidenceLane, GraphView, Module, ModuleEvidenceBoard, NodePositionInput,
    PaperDeletionImpact, Project, ProjectGraph, WorkspaceSessionState, WorkspaceViewState,
};
use crate::repositories::library_repository;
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

pub fn get_module_evidence_board(
    connection: &Connection,
    module_id: String,
) -> Result<ModuleEvidenceBoard, AppError> {
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn create_evidence_lane(
    connection: &mut Connection,
    paths: &DataPaths,
    module_id: String,
    title: String,
    description: String,
) -> Result<ModuleEvidenceBoard, AppError> {
    let title = validate_evidence_lane_title(title)?;
    let description = validate_evidence_lane_description(description)?;
    repository::module_project_id(connection, &module_id)?;
    prepare_write(connection, paths)?;
    let now = now_utc();
    let lane = EvidenceLane {
        id: Uuid::new_v4().to_string(),
        module_id: module_id.clone(),
        title,
        description,
        sort_order: repository::next_evidence_lane_sort_order(connection, &module_id)?,
        created_at: now.clone(),
        updated_at: now,
    };
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_evidence_lane(&transaction, &lane)?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn update_evidence_lane(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    title: String,
    description: String,
) -> Result<ModuleEvidenceBoard, AppError> {
    let title = validate_evidence_lane_title(title)?;
    let description = validate_evidence_lane_description(description)?;
    let module_id = repository::evidence_lane_module_id(connection, &id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_evidence_lane(&transaction, &id, &title, &description, &now_utc())?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn delete_evidence_lane(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<ModuleEvidenceBoard, AppError> {
    let module_id = repository::evidence_lane_module_id(connection, &id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_evidence_lane(&transaction, &id)?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn reorder_evidence_lanes(
    connection: &mut Connection,
    paths: &DataPaths,
    module_id: String,
    lane_ids: Vec<String>,
) -> Result<ModuleEvidenceBoard, AppError> {
    let current = repository::list_evidence_lane_ids(connection, &module_id)?;
    let current_set = current.iter().collect::<HashSet<_>>();
    let requested_set = lane_ids.iter().collect::<HashSet<_>>();
    if lane_ids.len() != current.len()
        || requested_set.len() != lane_ids.len()
        || current_set != requested_set
    {
        return Err(AppError::Validation(
            "分栏排序必须包含当前模块的全部分栏且不能重复。".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::reorder_evidence_lanes(&transaction, &lane_ids, &now_utc())?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn assign_evidence_lane_batch(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
    lane_id: Option<String>,
) -> Result<ModuleEvidenceBoard, AppError> {
    validate_paper_batch(&paper_ids)?;
    validate_module_project(connection, &module_id, &project_id)?;
    if let Some(lane_id) = lane_id.as_deref() {
        if repository::evidence_lane_module_id(connection, lane_id)? != module_id {
            return Err(AppError::Validation("证据分栏不属于当前模块。".to_string()));
        }
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::set_paper_evidence_lanes(
        &transaction,
        &project_id,
        &module_id,
        &paper_ids,
        lane_id.as_deref(),
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn assign_evidence_items_batch(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    module_id: String,
    items: Vec<EvidenceItemInput>,
    lane_id: Option<String>,
) -> Result<ModuleEvidenceBoard, AppError> {
    if items.is_empty() {
        return Err(AppError::Validation("至少选择一个分栏条目。".to_string()));
    }
    validate_module_project(connection, &module_id, &project_id)?;
    if let Some(lane_id) = lane_id.as_deref() {
        if repository::evidence_lane_module_id(connection, lane_id)? != module_id {
            return Err(AppError::Validation("证据分栏不属于当前模块。".to_string()));
        }
    }
    let mut seen = HashSet::new();
    let mut paper_ids = Vec::new();
    let mut note_ids = Vec::new();
    for item in items {
        if item.id.trim().is_empty() || !seen.insert((item.item_type.clone(), item.id.clone())) {
            return Err(AppError::Validation("分栏条目为空或重复。".to_string()));
        }
        match item.item_type.as_str() {
            "paper" => paper_ids.push(item.id),
            "note" => note_ids.push(item.id),
            _ => return Err(AppError::Validation("未知的分栏条目类型。".to_string())),
        }
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::set_paper_evidence_lanes(
        &transaction,
        &project_id,
        &module_id,
        &paper_ids,
        lane_id.as_deref(),
    )?;
    repository::set_note_evidence_lanes(
        &transaction,
        &project_id,
        &module_id,
        &note_ids,
        lane_id.as_deref(),
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn set_paper_importance_batch(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
    importance: i64,
) -> Result<ModuleEvidenceBoard, AppError> {
    validate_paper_batch(&paper_ids)?;
    validate_module_project(connection, &module_id, &project_id)?;
    if !(1..=5).contains(&importance) {
        return Err(AppError::Validation("项目重要度必须为 1–5。".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::set_project_paper_importance_batch(
        &transaction,
        &project_id,
        &paper_ids,
        importance,
        &now_utc(),
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn move_papers_between_modules_batch(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    source_module_id: String,
    target_module_id: String,
    paper_ids: Vec<String>,
) -> Result<ModuleEvidenceBoard, AppError> {
    validate_paper_batch(&paper_ids)?;
    validate_module_project(connection, &source_module_id, &project_id)?;
    validate_module_project(connection, &target_module_id, &project_id)?;
    if source_module_id == target_module_id {
        return Err(AppError::Validation(
            "目标模块不能与当前模块相同。".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::move_project_papers_between_modules(
        &transaction,
        &project_id,
        &source_module_id,
        &target_module_id,
        &paper_ids,
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &source_module_id)
}

pub fn remove_papers_from_module_batch(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    module_id: String,
    paper_ids: Vec<String>,
) -> Result<ModuleEvidenceBoard, AppError> {
    validate_paper_batch(&paper_ids)?;
    validate_module_project(connection, &module_id, &project_id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::remove_project_papers_from_module(
        &transaction,
        &project_id,
        &module_id,
        &paper_ids,
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &module_id)
}

pub fn move_evidence_paper(
    connection: &mut Connection,
    paths: &DataPaths,
    source_project_id: String,
    source_module_id: String,
    paper_id: String,
    target_project_id: String,
    target_module_id: String,
) -> Result<ModuleEvidenceBoard, AppError> {
    validate_module_project(connection, &source_module_id, &source_project_id)?;
    validate_module_project(connection, &target_module_id, &target_project_id)?;
    if source_project_id == target_project_id && source_module_id == target_module_id {
        return Err(AppError::Validation(
            "目标模块不能与当前模块相同。".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::move_evidence_paper(
        &transaction,
        &source_project_id,
        &source_module_id,
        &paper_id,
        &target_project_id,
        &target_module_id,
        &now,
    )?;
    library_repository::ensure_paper_graph_node(
        &transaction,
        &target_project_id,
        &paper_id,
        std::slice::from_ref(&target_module_id),
        &now,
    )?;
    transaction.commit()?;
    repository::list_module_evidence_board(connection, &source_module_id)
}

pub fn delete_paper_permanently(
    connection: &mut Connection,
    paths: &DataPaths,
    paper_id: String,
) -> Result<(), AppError> {
    if paper_id.trim().is_empty() {
        return Err(AppError::Validation("文献标识不能为空。".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_paper_permanently(&transaction, &paper_id)?;
    transaction.commit()?;
    Ok(())
}

pub fn get_paper_deletion_impact(
    connection: &Connection,
    paper_id: String,
) -> Result<PaperDeletionImpact, AppError> {
    repository::paper_deletion_impact(connection, &paper_id)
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
    repository::update_node_positions(&transaction, &project_id, &positions, &now)?;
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

pub fn list_workspace_views(connection: &Connection) -> Result<Vec<WorkspaceViewState>, AppError> {
    let mut statement = connection.prepare(
        "SELECT layer_key, viewport_x, viewport_y, zoom,
                show_membership_edges, show_relation_labels
         FROM workspace_view_states
         ORDER BY layer_key",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(WorkspaceViewState {
            layer_key: row.get(0)?,
            viewport_x: row.get(1)?,
            viewport_y: row.get(2)?,
            zoom: row.get(3)?,
            show_membership_edges: row.get::<_, i64>(4)? != 0,
            show_relation_labels: row.get::<_, i64>(5)? != 0,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn get_workspace_session(connection: &Connection) -> Result<WorkspaceSessionState, AppError> {
    connection
        .query_row(
            "SELECT level, project_id, module_id, paper_id
             FROM workspace_session_state WHERE singleton_id = 1",
            [],
            |row| {
                Ok(WorkspaceSessionState {
                    level: row.get(0)?,
                    project_id: row.get(1)?,
                    module_id: row.get(2)?,
                    paper_id: row.get(3)?,
                })
            },
        )
        .map_err(AppError::from)
}

pub fn save_workspace_view_state(
    connection: &mut Connection,
    paths: &DataPaths,
    view: WorkspaceViewState,
) -> Result<WorkspaceViewState, AppError> {
    validate_workspace_layer_key(&view.layer_key)?;
    if !view.viewport_x.is_finite()
        || !view.viewport_y.is_finite()
        || !view.zoom.is_finite()
        || view.viewport_x.abs() > 10_000_000.0
        || view.viewport_y.abs() > 10_000_000.0
        || !(0.05..=10.0).contains(&view.zoom)
    {
        return Err(AppError::Validation("工作区视口参数无效。".to_string()));
    }
    prepare_write(connection, paths)?;
    connection.execute(
        "INSERT INTO workspace_view_states(
            layer_key, viewport_x, viewport_y, zoom,
            show_membership_edges, show_relation_labels, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(layer_key) DO UPDATE SET
            viewport_x = excluded.viewport_x,
            viewport_y = excluded.viewport_y,
            zoom = excluded.zoom,
            show_membership_edges = excluded.show_membership_edges,
            show_relation_labels = excluded.show_relation_labels,
            updated_at = excluded.updated_at",
        params![
            view.layer_key,
            view.viewport_x,
            view.viewport_y,
            view.zoom,
            view.show_membership_edges,
            view.show_relation_labels,
            now_utc(),
        ],
    )?;
    Ok(view)
}

pub fn save_workspace_session(
    connection: &mut Connection,
    paths: &DataPaths,
    session: WorkspaceSessionState,
) -> Result<WorkspaceSessionState, AppError> {
    validate_workspace_session(&session)?;
    prepare_write(connection, paths)?;
    connection.execute(
        "UPDATE workspace_session_state
         SET level = ?1, project_id = ?2, module_id = ?3, paper_id = ?4, updated_at = ?5
         WHERE singleton_id = 1",
        params![
            session.level,
            session.project_id,
            session.module_id,
            session.paper_id,
            now_utc(),
        ],
    )?;
    get_workspace_session(connection)
}

pub fn reset_workspace_persistence(
    connection: &mut Connection,
    paths: &DataPaths,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    transaction.execute("DELETE FROM workspace_view_states", [])?;
    transaction.execute(
        "UPDATE workspace_session_state
         SET level = 'universe', project_id = NULL, module_id = NULL,
             paper_id = NULL, updated_at = ?1
         WHERE singleton_id = 1",
        params![now_utc()],
    )?;
    transaction.commit()?;
    Ok(())
}

fn validate_workspace_layer_key(layer_key: &str) -> Result<(), AppError> {
    let valid = layer_key == "universe"
        || layer_key
            .strip_prefix("project:")
            .is_some_and(|id| !id.is_empty())
        || layer_key.strip_prefix("module:").is_some_and(|scope| {
            let mut parts = scope.split(':');
            parts.next().is_some_and(|part| !part.is_empty())
                && parts.next().is_some_and(|part| !part.is_empty())
                && parts.next().is_none()
        });
    if !valid || layer_key.len() > 320 {
        return Err(AppError::Validation("工作区层级标识无效。".to_string()));
    }
    Ok(())
}

fn validate_workspace_session(session: &WorkspaceSessionState) -> Result<(), AppError> {
    let has_project = session
        .project_id
        .as_deref()
        .is_some_and(|id| !id.is_empty());
    let has_module = session
        .module_id
        .as_deref()
        .is_some_and(|id| !id.is_empty());
    let has_paper = session.paper_id.as_deref().is_some_and(|id| !id.is_empty());
    let valid = match session.level.as_str() {
        "universe" => true,
        "project" => has_project,
        "module" => has_project && has_module,
        "paper" => has_project && has_module && has_paper,
        _ => false,
    };
    if !valid {
        return Err(AppError::Validation("工作区恢复状态无效。".to_string()));
    }
    Ok(())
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

fn validate_evidence_lane_title(value: String) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().count() > 80 {
        return Err(AppError::Validation(
            "证据分栏名称必须为 1–80 个字符。".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_evidence_lane_description(value: String) -> Result<String, AppError> {
    let trimmed = value.trim();
    if trimmed.chars().count() > 1000 {
        return Err(AppError::Validation(
            "证据分栏说明不能超过 1000 个字符。".to_string(),
        ));
    }
    Ok(trimmed.to_string())
}

fn validate_paper_batch(paper_ids: &[String]) -> Result<(), AppError> {
    if paper_ids.is_empty() || paper_ids.len() > 2000 {
        return Err(AppError::Validation(
            "批量操作必须包含 1–2000 篇文献。".to_string(),
        ));
    }
    if paper_ids.iter().any(|id| id.trim().is_empty())
        || paper_ids.iter().collect::<HashSet<_>>().len() != paper_ids.len()
    {
        return Err(AppError::Validation(
            "批量文献 ID 不能为空或重复。".to_string(),
        ));
    }
    Ok(())
}

fn validate_module_project(
    connection: &Connection,
    module_id: &str,
    project_id: &str,
) -> Result<(), AppError> {
    if repository::module_project_id(connection, module_id)? != project_id {
        return Err(AppError::Validation("模块不属于当前项目。".to_string()));
    }
    Ok(())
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
