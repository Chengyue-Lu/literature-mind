use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchRequest {
    pub query: String,
    pub scope: String,
    pub current_project_id: Option<String>,
    pub current_paper_id: Option<String>,
    pub entity_types: Vec<String>,
    pub project_id: Option<String>,
    pub module_id: Option<String>,
    pub reading_level: Option<i64>,
    pub importance: Option<i64>,
    pub project_tag: Option<String>,
    pub year_from: Option<i64>,
    pub year_to: Option<i64>,
    pub publication_title: Option<String>,
    pub relation_type: Option<String>,
    pub offset: i64,
    pub limit: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub entity_type: String,
    pub entity_id: String,
    pub paper_id: Option<String>,
    pub paper_title: String,
    pub title: String,
    pub snippet: String,
    pub matched_field: String,
    pub project_ids: Vec<String>,
    pub in_current_project: bool,
    pub score: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResponse {
    pub results: Vec<SearchResult>,
    pub next_offset: i64,
    pub has_more: bool,
    pub elapsed_ms: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentPaper {
    pub paper_id: String,
    pub title: String,
    pub snippet: String,
    pub project_ids: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RebuildIndexResult {
    pub document_count: i64,
    pub elapsed_ms: f64,
}
