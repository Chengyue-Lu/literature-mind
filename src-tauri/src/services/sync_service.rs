use std::collections::HashMap;

use rusqlite::{Connection, TransactionBehavior};

use crate::config::FieldMapping;
use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::sync::{
    ProjectRefreshReport, RebindCandidate, RefreshResult, RefreshTarget, ZoteroCollectionItem,
};
use crate::repositories::{library_repository, workspace_repository};
use crate::zotero::client::ZoteroClient;
use crate::zotero::parser::{is_bibliographic_item, LibraryPaperData, RawCollection, RawItem};

pub enum FetchedRefresh {
    Available(RefreshTarget, Box<LibraryPaperData>),
    Missing(RefreshTarget),
    Failed(RefreshTarget, String),
}

pub async fn fetch_refresh(
    client: &ZoteroClient,
    target: RefreshTarget,
    mapping: &FieldMapping,
) -> FetchedRefresh {
    match super::library_service::fetch_paper(client, &target.item_key, mapping).await {
        Ok(paper) => FetchedRefresh::Available(target, Box::new(paper)),
        Err(AppError::ZoteroApi(404)) => FetchedRefresh::Missing(target),
        Err(error) => FetchedRefresh::Failed(target, error.to_string()),
    }
}

pub fn apply_refreshes(
    connection: &mut Connection,
    paths: &DataPaths,
    project_id: Option<String>,
    fetched: Vec<FetchedRefresh>,
) -> Result<ProjectRefreshReport, AppError> {
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let mut results = Vec::new();
    let mut refreshed = 0;
    let mut missing = 0;
    let mut failed = 0;
    for result in fetched {
        match result {
            FetchedRefresh::Available(target, paper) => {
                let (paper_id, _) = library_repository::upsert_paper(&transaction, &paper, &now)?;
                if paper_id != target.paper_id {
                    return Err(AppError::Validation(
                        "刷新目标与 Zotero key 绑定不一致".to_string(),
                    ));
                }
                library_repository::replace_creators(&transaction, &paper_id, &paper)?;
                library_repository::replace_attachments(&transaction, &paper_id, &paper, &now)?;
                library_repository::replace_zotero_notes(&transaction, &paper_id, &paper, &now)?;
                refreshed += 1;
                results.push(RefreshResult {
                    paper_id,
                    status: "refreshed".to_string(),
                    message: "Zotero 元数据已刷新".to_string(),
                });
            }
            FetchedRefresh::Missing(target) => {
                library_repository::mark_paper_missing(&transaction, &target.paper_id, &now)?;
                missing += 1;
                results.push(RefreshResult {
                    paper_id: target.paper_id,
                    status: "missing".to_string(),
                    message: "Zotero 中已找不到该条目；本地数据已保留，可手动重新绑定".to_string(),
                });
            }
            FetchedRefresh::Failed(target, message) => {
                failed += 1;
                results.push(RefreshResult {
                    paper_id: target.paper_id,
                    status: "failed".to_string(),
                    message,
                });
            }
        }
    }
    transaction.commit()?;
    Ok(ProjectRefreshReport {
        project_id: project_id.unwrap_or_default(),
        refreshed,
        missing,
        failed,
        results,
    })
}

pub fn targets_for_project(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<RefreshTarget>, AppError> {
    workspace_repository::get_project(connection, project_id)?;
    library_repository::project_refresh_targets(connection, project_id)
}

pub fn target_for_paper(
    connection: &Connection,
    paper_id: &str,
) -> Result<RefreshTarget, AppError> {
    library_repository::refresh_target(connection, paper_id)
}

pub async fn find_rebind_candidates(
    client: &ZoteroClient,
    metadata: (String, String, Option<i64>),
) -> Result<Vec<RebindCandidate>, AppError> {
    let (title, doi, year) = metadata;
    let query = if doi.trim().is_empty() {
        title.clone()
    } else {
        doi.clone()
    };
    let items = client.search_top(&query, 25).await?;
    Ok(items
        .into_iter()
        .filter(is_bibliographic_item)
        .map(|item| candidate_from_item(item, &title, &doi, year))
        .collect())
}

pub fn rebind_metadata(
    connection: &Connection,
    paper_id: &str,
) -> Result<(String, String, Option<i64>), AppError> {
    library_repository::paper_rebind_metadata(connection, paper_id)
}

pub fn apply_rebind(
    connection: &mut Connection,
    paths: &DataPaths,
    paper_id: String,
    paper: &LibraryPaperData,
) -> Result<RefreshResult, AppError> {
    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    library_repository::rebind_item_key(&transaction, &paper_id, &paper.item_key)?;
    let (bound_id, _) = library_repository::upsert_paper(&transaction, paper, &now)?;
    if bound_id != paper_id {
        return Err(AppError::Validation(
            "重新绑定未能保留本地文献 ID".to_string(),
        ));
    }
    library_repository::replace_creators(&transaction, &paper_id, paper)?;
    library_repository::replace_attachments(&transaction, &paper_id, paper, &now)?;
    library_repository::replace_zotero_notes(&transaction, &paper_id, paper, &now)?;
    transaction.commit()?;
    Ok(RefreshResult {
        paper_id,
        status: "rebound".to_string(),
        message: "已手动重新绑定并刷新 Zotero 元数据；本地知识数据保持不变".to_string(),
    })
}

pub fn collection_items(collections: Vec<RawCollection>) -> Vec<ZoteroCollectionItem> {
    let by_key = collections
        .iter()
        .map(|collection| (collection.key.clone(), collection))
        .collect::<HashMap<_, _>>();
    let mut output = collections
        .iter()
        .map(|collection| {
            let name = json_string(&collection.data, "name");
            let parent_key = collection
                .data
                .get("parentCollection")
                .and_then(|value| value.as_str())
                .map(ToString::to_string);
            let mut names = vec![name.clone()];
            let mut cursor = parent_key.as_deref();
            let mut guard = 0;
            while let Some(key) = cursor {
                if guard > collections.len() {
                    break;
                }
                let Some(parent) = by_key.get(key) else {
                    break;
                };
                names.push(json_string(&parent.data, "name"));
                cursor = parent
                    .data
                    .get("parentCollection")
                    .and_then(|value| value.as_str());
                guard += 1;
            }
            names.reverse();
            ZoteroCollectionItem {
                key: collection.key.clone(),
                name,
                parent_key,
                path: names.join(" / "),
            }
        })
        .collect::<Vec<_>>();
    output.sort_by(|left, right| left.path.cmp(&right.path));
    output
}

fn candidate_from_item(
    item: RawItem,
    local_title: &str,
    local_doi: &str,
    local_year: Option<i64>,
) -> RebindCandidate {
    let title = json_string(&item.data, "title");
    let doi = json_string(&item.data, "DOI");
    let date = json_string(&item.data, "date");
    let year = date.get(..4).and_then(|value| value.parse::<i64>().ok());
    let creators = item
        .data
        .get("creators")
        .and_then(|value| value.as_array())
        .map(|values| {
            values
                .iter()
                .map(|creator| {
                    creator
                        .get("name")
                        .or_else(|| creator.get("lastName"))
                        .and_then(|value| value.as_str())
                        .unwrap_or_default()
                })
                .filter(|value| !value.is_empty())
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    let mut reasons = Vec::new();
    if !local_doi.is_empty() && doi.eq_ignore_ascii_case(local_doi) {
        reasons.push("DOI 完全一致".to_string());
    }
    if title.eq_ignore_ascii_case(local_title) {
        reasons.push("标题完全一致".to_string());
    }
    if local_year.is_some() && year == local_year {
        reasons.push("年份一致".to_string());
    }
    RebindCandidate {
        item_key: item.key,
        title,
        creators,
        year,
        doi,
        match_reasons: reasons,
    }
}

fn json_string(value: &serde_json::Value, key: &str) -> String {
    value
        .get(key)
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .to_string()
}
