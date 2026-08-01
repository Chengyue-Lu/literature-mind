use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginBridgeInfo {
    pub host: String,
    pub port: u16,
    pub token: String,
    pub pairing_active: bool,
    pub pairing_expires_at: Option<String>,
    pub connected: bool,
    pub last_seen_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPairingResult {
    pub token: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginTargetProject {
    pub id: String,
    pub name: String,
    pub modules: Vec<PluginTargetModule>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginTargetModule {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPaperInput {
    pub item_key: String,
    pub project_id: String,
    #[serde(default)]
    pub module_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginExcerptInput {
    pub item_key: String,
    pub project_id: Option<String>,
    pub module_id: Option<String>,
    pub text: String,
    pub comment: Option<String>,
    pub page_label: Option<String>,
    pub page_index: Option<i64>,
    pub attachment_key: Option<String>,
    pub annotation_key: Option<String>,
    pub entry_type: String,
    pub title: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPaperStatus {
    pub imported: bool,
    pub paper_id: Option<String>,
    pub paper_title: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginCaptureResult {
    pub paper_id: String,
    pub paper_title: String,
    pub knowledge_entry_id: Option<String>,
    pub project_id: String,
    pub module_ids: Vec<String>,
}
