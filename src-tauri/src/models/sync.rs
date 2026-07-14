use serde::Serialize;

#[derive(Debug, Clone)]
pub struct RefreshTarget {
    pub paper_id: String,
    pub item_key: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshResult {
    pub paper_id: String,
    pub status: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRefreshReport {
    pub project_id: String,
    pub refreshed: usize,
    pub missing: usize,
    pub failed: usize,
    pub results: Vec<RefreshResult>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RebindCandidate {
    pub item_key: String,
    pub title: String,
    pub creators: String,
    pub year: Option<i64>,
    pub doi: String,
    pub match_reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroCollectionItem {
    pub key: String,
    pub name: String,
    pub parent_key: Option<String>,
    pub path: String,
}
