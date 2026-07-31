use std::collections::HashSet;
#[cfg(not(target_os = "windows"))]
use std::process::Command;

use rusqlite::{Connection, TransactionBehavior};
#[cfg(target_os = "windows")]
use windows::core::HSTRING;
#[cfg(target_os = "windows")]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(target_os = "windows")]
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::config::FieldMapping;
use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::library::{
    ImportPaperInput, ImportedPaper, PaperAttachment, ZoteroSearchResult,
};
use crate::repositories::{library_repository as repository, workspace_repository};
use crate::zotero::client::ZoteroClient;
use crate::zotero::parser::{
    build_collection_index, is_bibliographic_item, parse_library_paper, LibraryPaperData,
};

pub async fn fetch_search_candidates(
    client: &ZoteroClient,
    query: &str,
    collection_key: Option<&str>,
    mapping: &FieldMapping,
) -> Result<Vec<LibraryPaperData>, AppError> {
    let items = if let Some(collection_key) = collection_key {
        client.collection_top(collection_key, 50).await?
    } else {
        client.search_top(query, 25).await?
    };
    let collections = client.all_collections().await?;
    let collection_index = build_collection_index(&collections);
    let mut papers = Vec::new();
    for item in items.iter().filter(|item| is_bibliographic_item(item)) {
        let children = client.children(&item.key).await?;
        papers.push(parse_library_paper(
            item,
            &children,
            &collection_index,
            mapping,
        ));
    }
    Ok(papers)
}

pub async fn fetch_paper(
    client: &ZoteroClient,
    item_key: &str,
    mapping: &FieldMapping,
) -> Result<LibraryPaperData, AppError> {
    let (item, children, collections) = tokio::try_join!(
        client.item(item_key),
        client.children(item_key),
        client.all_collections(),
    )?;
    if !is_bibliographic_item(&item) {
        return Err(AppError::Validation(
            "只能导入 Zotero 顶层书目条目".to_string(),
        ));
    }
    Ok(parse_library_paper(
        &item,
        &children,
        &build_collection_index(&collections),
        mapping,
    ))
}

pub fn enrich_search_results(
    connection: &Connection,
    project_id: &str,
    papers: Vec<LibraryPaperData>,
) -> Result<Vec<ZoteroSearchResult>, AppError> {
    workspace_repository::get_project(connection, project_id)?;
    papers
        .into_iter()
        .map(|paper| {
            let status = repository::local_paper_status(connection, &paper.item_key, project_id)?;
            Ok(ZoteroSearchResult {
                item_key: paper.item_key,
                item_type: paper.item_type,
                title: paper.title,
                creators: paper.creators_display,
                year: paper.year,
                publication_title: paper.publication_title,
                impact_factor: paper.impact_factor,
                quartile: paper.quartile,
                collection_paths: paper.collection_paths,
                pdf_count: paper
                    .attachments
                    .iter()
                    .filter(|attachment| {
                        attachment
                            .content_type
                            .eq_ignore_ascii_case("application/pdf")
                    })
                    .count(),
                local_paper_id: status.paper_id,
                in_current_project: status.in_current_project,
                other_project_count: status.other_project_count,
            })
        })
        .collect()
}

pub fn import_paper(
    connection: &mut Connection,
    paths: &DataPaths,
    input: ImportPaperInput,
    paper: &LibraryPaperData,
) -> Result<ImportedPaper, AppError> {
    validate_import(connection, &input)?;
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let (paper_id, created_global) = repository::upsert_paper(&transaction, paper, &now)?;
    repository::replace_creators(&transaction, &paper_id, paper)?;
    repository::replace_attachments(&transaction, &paper_id, paper, &now)?;
    repository::replace_zotero_notes(&transaction, &paper_id, paper, &now)?;
    let created_project_membership = repository::upsert_project_membership(
        &transaction,
        &input.project_id,
        &paper_id,
        input.importance,
        "supporting",
        &now,
    )?;
    repository::replace_project_tags(
        &transaction,
        &input.project_id,
        &paper_id,
        &input.tags,
        &now,
    )?;
    repository::replace_project_modules(
        &transaction,
        &input.project_id,
        &paper_id,
        &input.module_ids,
    )?;
    repository::ensure_paper_graph_node(
        &transaction,
        &input.project_id,
        &paper_id,
        &input.module_ids,
        &now,
    )?;
    transaction.commit()?;

    Ok(ImportedPaper {
        paper_id,
        item_key: paper.item_key.clone(),
        title: paper.title.clone(),
        created_global,
        created_project_membership,
        attachment_count: paper.attachments.len(),
        note_count: paper.notes.len(),
    })
}

pub fn list_attachments(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<PaperAttachment>, AppError> {
    repository::list_attachments(connection, paper_id)
}

pub fn open_attachment(connection: &Connection, attachment_id: &str) -> Result<(), AppError> {
    let attachment_key = repository::attachment_zotero_key(connection, attachment_id)?;
    open_zotero_location(&attachment_key, None, None)
}

pub fn open_zotero_location(
    attachment_key: &str,
    page_index: Option<i64>,
    annotation_key: Option<&str>,
) -> Result<(), AppError> {
    let url = zotero_open_pdf_location_url(attachment_key, page_index, annotation_key)?;
    launch_zotero_protocol_url(&url, attachment_key)
}

#[cfg(target_os = "windows")]
fn launch_zotero_protocol_url(url: &str, attachment_key: &str) -> Result<(), AppError> {
    let url = HSTRING::from(url);
    let result = unsafe { ShellExecuteW(None, None, &url, None, None, SW_SHOWNORMAL) };
    let status = result.0 as isize;
    if status <= 32 {
        return Err(AppError::Io {
            context: format!("无法通过 Zotero 打开附件 {attachment_key}"),
            source: std::io::Error::other(format!("Windows ShellExecuteW 返回状态 {status}")),
        });
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn launch_zotero_protocol_url(url: &str, attachment_key: &str) -> Result<(), AppError> {
    let launcher = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    Command::new(launcher)
        .arg(&url)
        .spawn()
        .map_err(|source| AppError::Io {
            context: format!("无法通过 Zotero 打开附件 {attachment_key}"),
            source,
        })?;
    Ok(())
}

#[cfg(test)]
pub fn zotero_open_pdf_url(attachment_key: &str) -> Result<String, AppError> {
    zotero_open_pdf_location_url(attachment_key, None, None)
}

pub fn zotero_open_pdf_location_url(
    attachment_key: &str,
    page_index: Option<i64>,
    annotation_key: Option<&str>,
) -> Result<String, AppError> {
    let key = attachment_key.trim();
    if key.len() != 8
        || !key
            .bytes()
            .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit())
    {
        return Err(AppError::Validation(
            "Zotero 附件 Key 必须是 8 位大写字母或数字".to_string(),
        ));
    }
    if page_index.is_some_and(|value| value < 0) {
        return Err(AppError::Validation(
            "Zotero PDF 页码索引不能小于 0".to_string(),
        ));
    }
    let annotation_key = annotation_key
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if annotation_key.is_some_and(|value| {
        value.len() != 8
            || !value
                .bytes()
                .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit())
    }) {
        return Err(AppError::Validation(
            "Zotero 标注 Key 必须是 8 位大写字母或数字".to_string(),
        ));
    }
    let mut parameters = Vec::new();
    if let Some(index) = page_index {
        parameters.push(format!("page={}", index + 1));
    }
    if let Some(annotation_key) = annotation_key {
        parameters.push(format!("annotation={annotation_key}"));
    }
    let query = if parameters.is_empty() {
        String::new()
    } else {
        format!("?{}", parameters.join("&"))
    };
    Ok(format!("zotero://open-pdf/library/items/{key}{query}"))
}

pub fn remove_from_project(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    paper_id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::remove_from_project(&transaction, &project_id, &paper_id)?;
    transaction.commit()?;
    Ok(())
}

pub fn update_visual_attributes(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    paper_id: String,
    importance: i64,
    reading_level: i64,
) -> Result<crate::models::workspace::ProjectGraph, AppError> {
    if !(1..=5).contains(&importance) {
        return Err(AppError::Validation("项目重要度必须为 1–5".to_string()));
    }
    if !(0..=4).contains(&reading_level) {
        return Err(AppError::Validation("阅读等级必须为 0–4".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_project_importance(
        &transaction,
        &project_id,
        &paper_id,
        importance,
        &now_utc(),
    )?;
    repository::update_reading_level(&transaction, &paper_id, reading_level)?;
    transaction.commit()?;
    workspace_repository::get_project_graph(connection, &project_id)
}

pub fn move_paper_to_modules(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: String,
    paper_id: String,
    module_ids: Vec<String>,
) -> Result<crate::models::workspace::ProjectGraph, AppError> {
    let mut unique = HashSet::new();
    for module_id in &module_ids {
        if !unique.insert(module_id) {
            return Err(AppError::Validation("目标模块不能重复".to_string()));
        }
        if workspace_repository::module_project_id(connection, module_id)? != project_id {
            return Err(AppError::Validation("目标模块不属于当前项目".to_string()));
        }
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::replace_project_modules(&transaction, &project_id, &paper_id, &module_ids)?;
    transaction.commit()?;
    workspace_repository::get_project_graph(connection, &project_id)
}

fn validate_import(connection: &Connection, input: &ImportPaperInput) -> Result<(), AppError> {
    workspace_repository::get_project(connection, &input.project_id)?;
    if !(1..=5).contains(&input.importance) {
        return Err(AppError::Validation("项目重要度必须为 1–5".to_string()));
    }
    if input.tags.len() > 20 {
        return Err(AppError::Validation("项目标签不能超过 20 个".to_string()));
    }
    let mut unique_tags = HashSet::new();
    for tag in &input.tags {
        let tag = tag.trim();
        if tag.is_empty() || tag.chars().count() > 24 || !unique_tags.insert(tag) {
            return Err(AppError::Validation(
                "项目标签为空、重复或超过 24 字符".to_string(),
            ));
        }
    }
    let mut unique = HashSet::new();
    for module_id in &input.module_ids {
        if !unique.insert(module_id) {
            return Err(AppError::Validation("目标模块不能重复".to_string()));
        }
        let module_project = workspace_repository::module_project_id(connection, module_id)?;
        if module_project != input.project_id {
            return Err(AppError::Validation(format!(
                "模块 {module_id} 不属于当前项目"
            )));
        }
    }
    Ok(())
}
