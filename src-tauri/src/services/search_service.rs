use std::time::Instant;

use rusqlite::{Connection, TransactionBehavior};

use crate::data_root::DataPaths;
use crate::db::prepare_write;
use crate::error::AppError;
use crate::models::local_search::{RebuildIndexResult, RecentPaper, SearchRequest, SearchResponse};
use crate::repositories::search_repository;

pub fn list_recent_papers(
    connection: &Connection,
    limit: i64,
) -> Result<Vec<RecentPaper>, AppError> {
    search_repository::list_recent_papers(connection, limit.clamp(1, 20))
}

pub fn search_local_knowledge(
    connection: &Connection,
    mut request: SearchRequest,
) -> Result<SearchResponse, AppError> {
    let query = request.query.trim();
    if query.is_empty() {
        return Err(AppError::Validation("请输入搜索词".to_string()));
    }
    if query.chars().count() > 200 {
        return Err(AppError::Validation(
            "搜索词不能超过 200 个字符".to_string(),
        ));
    }
    request.query = query.to_string();
    request.limit = request.limit.clamp(1, 100);
    request.offset = request.offset.max(0);
    let started = Instant::now();
    let mut results = search_repository::search(connection, &request)?;
    let has_more = results.len() > request.limit as usize;
    if has_more {
        results.truncate(request.limit as usize);
    }
    let next_offset = request.offset + results.len() as i64;
    Ok(SearchResponse {
        results,
        next_offset,
        has_more,
        elapsed_ms: started.elapsed().as_secs_f64() * 1_000.0,
    })
}

pub fn rebuild_search_index(
    connection: &mut Connection,
    paths: &DataPaths,
) -> Result<RebuildIndexResult, AppError> {
    prepare_write(connection, paths)?;
    let started = Instant::now();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let document_count = search_repository::rebuild(&transaction)?;
    transaction.commit()?;
    Ok(RebuildIndexResult {
        document_count,
        elapsed_ms: started.elapsed().as_secs_f64() * 1_000.0,
    })
}
