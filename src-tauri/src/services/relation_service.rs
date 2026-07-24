use std::collections::HashSet;

use rusqlite::{Connection, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::relation::{PaperRelation, RelationInput, RelationPaper};
use crate::models::workspace::ProjectGraph;
use crate::repositories::{relation_repository as repository, workspace_repository};

const CITATION_TYPES: &[&str] = &["cites"];
const INTELLECTUAL_TYPES: &[&str] = &[
    "extends",
    "supports",
    "contradicts",
    "reuses_method",
    "compares_with",
    "provides_data_for",
    "validates",
    "reviews",
    "similar_to",
];
const PROJECT_TYPES: &[&str] = &[
    "provides_parameter",
    "provides_validation",
    "replaces_baseline",
    "candidate_for_replication",
    "supports_module",
];

pub fn search_relation_papers(
    connection: &Connection,
    paper_id: String,
    project_id: Option<String>,
    query: String,
) -> Result<Vec<RelationPaper>, AppError> {
    require_paper(connection, &paper_id)?;
    repository::search_papers(connection, &paper_id, project_id.as_deref(), &query)
}

pub fn list_relations(
    connection: &Connection,
    paper_id: String,
    project_id: Option<String>,
) -> Result<Vec<PaperRelation>, AppError> {
    require_paper(connection, &paper_id)?;
    repository::list_relations(connection, &paper_id, project_id.as_deref())
}

pub fn create_relation(
    connection: &mut Connection,
    paths: &DataPaths,
    mut input: RelationInput,
) -> Result<PaperRelation, AppError> {
    normalize_and_validate(connection, &mut input, None)?;
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_relation(&transaction, new_relation(&id, &input, &now))?;
    transaction.commit()?;
    repository::get_relation(connection, &id)
}

pub fn update_relation(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
    mut input: RelationInput,
) -> Result<PaperRelation, AppError> {
    repository::get_relation(connection, &id)?;
    normalize_and_validate(connection, &mut input, Some(&id))?;
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_relation(&transaction, new_relation(&id, &input, &now))?;
    transaction.commit()?;
    repository::get_relation(connection, &id)
}

pub fn delete_relation(
    connection: &mut Connection,
    paths: &DataPaths,
    id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_relation(&transaction, &id)?;
    transaction.commit()?;
    Ok(())
}

pub fn get_expanded_project_graph(
    connection: &Connection,
    project_id: String,
) -> Result<ProjectGraph, AppError> {
    let mut graph = workspace_repository::get_project_graph(connection, &project_id)?;
    graph
        .nodes
        .extend(repository::list_external_nodes(connection, &project_id)?);
    graph.edges = repository::list_relation_edges(connection, &project_id, true)?
        .into_iter()
        .chain(
            graph
                .edges
                .into_iter()
                .filter(|edge| edge.edge_type == "membership"),
        )
        .collect();
    Ok(graph)
}

pub fn add_related_paper_to_project(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    paper_id: String,
    tags: Vec<String>,
) -> Result<ProjectGraph, AppError> {
    if !repository::project_exists(connection, &project_id)? {
        return Err(AppError::NotFound(format!("项目 {project_id}")));
    }
    require_paper(connection, &paper_id)?;
    let mut unique_tags = HashSet::new();
    if tags.len() > 20
        || tags.iter().any(|tag| {
            let value = tag.trim();
            value.is_empty() || value.chars().count() > 24 || !unique_tags.insert(value)
        })
    {
        return Err(AppError::Validation(
            "项目标签为空、重复、过长或超过 20 个".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::add_paper_to_project(&transaction, &project_id, &paper_id, &tags, &now_utc())?;
    transaction.commit()?;
    workspace_repository::get_project_graph(connection, &project_id)
}

fn normalize_and_validate(
    connection: &Connection,
    input: &mut RelationInput,
    exclude_id: Option<&str>,
) -> Result<(), AppError> {
    require_paper(connection, &input.source_paper_id)?;
    require_paper(connection, &input.target_paper_id)?;
    if input.source_paper_id == input.target_paper_id {
        return Err(AppError::Validation(
            "关系的起点和终点不能是同一文献".to_string(),
        ));
    }
    let allowed_types = match input.relation_class.as_str() {
        "citation" => CITATION_TYPES,
        "intellectual" => INTELLECTUAL_TYPES,
        "project" => PROJECT_TYPES,
        _ => return Err(AppError::Validation("未知关系类别".to_string())),
    };
    if !allowed_types.contains(&input.relation_type.as_str()) {
        return Err(AppError::Validation("关系类型与类别不匹配".to_string()));
    }
    if input.relation_class == "project" && input.scope_project_id.is_none() {
        return Err(AppError::Validation(
            "项目关系必须选择项目作用域".to_string(),
        ));
    }
    if let Some(project_id) = input.scope_project_id.as_deref() {
        if !repository::project_exists(connection, project_id)? {
            return Err(AppError::NotFound(format!("项目 {project_id}")));
        }
        let source_in =
            repository::paper_in_project(connection, project_id, &input.source_paper_id)?;
        let target_in =
            repository::paper_in_project(connection, project_id, &input.target_paper_id)?;
        if !source_in && !target_in {
            return Err(AppError::Validation(
                "项目关系至少有一个端点属于该项目".to_string(),
            ));
        }
    }
    if matches!(input.relation_type.as_str(), "similar_to" | "compares_with")
        && input.source_paper_id > input.target_paper_id
    {
        std::mem::swap(&mut input.source_paper_id, &mut input.target_paper_id);
    }
    if input.description_md.len() > 20_000
        || input.evidence_location.len() > 500
        || input.custom_label.len() > 80
    {
        return Err(AppError::Validation(
            "关系说明、证据位置或短标签过长".to_string(),
        ));
    }
    if repository::duplicate_exists(
        connection,
        exclude_id,
        input.scope_project_id.as_deref(),
        &input.relation_class,
        &input.relation_type,
        &input.source_paper_id,
        &input.target_paper_id,
    )? {
        return Err(AppError::Validation(
            "相同方向、类型和作用域的关系已存在".to_string(),
        ));
    }
    input.description_md = input.description_md.trim().to_string();
    input.evidence_location = input.evidence_location.trim().to_string();
    input.custom_label = input.custom_label.trim().to_string();
    Ok(())
}

fn new_relation<'a>(
    id: &'a str,
    input: &'a RelationInput,
    now: &'a str,
) -> repository::NewRelation<'a> {
    repository::NewRelation {
        id,
        scope_project_id: input.scope_project_id.as_deref(),
        relation_class: &input.relation_class,
        relation_type: &input.relation_type,
        source_paper_id: &input.source_paper_id,
        target_paper_id: &input.target_paper_id,
        description_md: &input.description_md,
        evidence_location: &input.evidence_location,
        custom_label: &input.custom_label,
        now,
    }
}

fn require_paper(connection: &Connection, paper_id: &str) -> Result<(), AppError> {
    if repository::paper_exists(connection, paper_id)? {
        Ok(())
    } else {
        Err(AppError::NotFound(format!("文献 {paper_id}")))
    }
}
