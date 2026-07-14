pub(crate) mod client;
mod fixture;
pub(crate) mod parser;

pub use fixture::{sanitized_fixture, validate_sanitized_fixture};
pub use parser::MetricMatch;

use serde::Serialize;

use crate::error::AppError;
use client::ZoteroClient;
use parser::{build_collection_index, parse_probe_paper, RawCollection, RawItem};

pub const ZOTERO_API_BASE: &str = "http://127.0.0.1:23119/api";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionReport {
    pub connected: bool,
    pub endpoint: &'static str,
    pub sample_count: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeReport {
    pub connection: ConnectionReport,
    pub papers: Vec<parser::ProbePaper>,
    pub collection_count: usize,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchSmokeReport {
    pub matched_top_items: usize,
    pub bibliographic_items: usize,
    pub first_match_children: usize,
    pub collection_count: usize,
}

pub async fn check_connection() -> Result<ConnectionReport, AppError> {
    let client = ZoteroClient::new()?;
    let samples: Vec<RawItem> = client.connection_sample().await?;
    Ok(ConnectionReport {
        connected: true,
        endpoint: ZOTERO_API_BASE,
        sample_count: samples.len(),
        message: "已连接到 Zotero Desktop Local API；探针仅执行 GET 请求。".to_string(),
    })
}

pub async fn run_probe() -> Result<ProbeReport, AppError> {
    let client = ZoteroClient::new()?;
    run_probe_with_client(&client).await
}

pub async fn run_search_smoke() -> Result<SearchSmokeReport, AppError> {
    let client = ZoteroClient::new()?;
    let seed = client.top_items(1).await?;
    let first = seed.first().ok_or_else(|| {
        AppError::ZoteroData("真实 Zotero 库没有可用于搜索复验的顶层条目".to_string())
    })?;
    let query = first
        .data
        .get("title")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|title| !title.is_empty())
        .ok_or_else(|| AppError::ZoteroData("顶层条目没有标题，无法执行搜索复验".to_string()))?;
    let matched = client.search_top(query, 5).await?;
    let bibliographic_items = matched
        .iter()
        .filter(|item| parser::is_bibliographic_item(item))
        .count();
    let first_match_children = if let Some(item) = matched.first() {
        client.children(&item.key).await?.len()
    } else {
        0
    };
    let collection_count = client.all_collections().await?.len();
    Ok(SearchSmokeReport {
        matched_top_items: matched.len(),
        bibliographic_items,
        first_match_children,
        collection_count,
    })
}

async fn run_probe_with_client(client: &ZoteroClient) -> Result<ProbeReport, AppError> {
    let items = client.top_items(3).await?;
    let collections: Vec<RawCollection> = client.collections().await?;
    let collection_index = build_collection_index(&collections);
    let mut warnings = Vec::new();
    let mut papers = Vec::with_capacity(items.len());

    for item in items {
        let children = match client.children(&item.key).await {
            Ok(children) => children,
            Err(error) => {
                warnings.push(format!("条目 {} 的 children 读取失败：{}", item.key, error));
                Vec::new()
            }
        };
        papers.push(parse_probe_paper(&item, &children, &collection_index));
    }

    if papers.len() < 3 {
        warnings.push(format!(
            "Zotero 只返回了 {} 篇顶层文献，未达到三篇样本目标。",
            papers.len()
        ));
    }

    Ok(ProbeReport {
        connection: ConnectionReport {
            connected: true,
            endpoint: ZOTERO_API_BASE,
            sample_count: papers.len(),
            message: "技术探针完成；未向 Zotero 发送任何写请求。".to_string(),
        },
        papers,
        collection_count: collections.len(),
        warnings,
    })
}
