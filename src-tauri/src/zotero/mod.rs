mod client;
mod fixture;
mod parser;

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
