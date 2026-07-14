use serde::{Deserialize, Serialize};

use crate::zotero::MetricMatch;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroSearchResult {
    pub item_key: String,
    pub item_type: String,
    pub title: String,
    pub creators: String,
    pub year: Option<u16>,
    pub publication_title: String,
    pub impact_factor: Option<MetricMatch>,
    pub quartile: Option<MetricMatch>,
    pub collection_paths: Vec<String>,
    pub pdf_count: usize,
    pub local_paper_id: Option<String>,
    pub in_current_project: bool,
    pub other_project_count: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPaperInput {
    pub project_id: String,
    pub module_ids: Vec<String>,
    pub item_key: String,
    pub importance: i64,
    pub project_role: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedPaper {
    pub paper_id: String,
    pub item_key: String,
    pub title: String,
    pub created_global: bool,
    pub created_project_membership: bool,
    pub attachment_count: usize,
    pub note_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperAttachment {
    pub id: String,
    pub paper_id: String,
    pub title: String,
    pub filename: String,
    pub content_type: String,
    pub local_path_available: bool,
    pub is_primary: bool,
}
