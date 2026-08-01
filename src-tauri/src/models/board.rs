use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoardSummary {
    pub id: String,
    pub project_id: String,
    pub module_id: Option<String>,
    pub name: String,
    pub description: String,
    pub template_type: String,
    pub item_count: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoard {
    pub id: String,
    pub project_id: String,
    pub module_id: Option<String>,
    pub name: String,
    pub description: String,
    pub template_type: String,
    pub pan_x: f64,
    pub pan_y: f64,
    pub zoom: f64,
    pub items: Vec<ResearchBoardItem>,
    pub edges: Vec<ResearchBoardEdge>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoardItem {
    pub id: String,
    pub board_id: String,
    pub item_type: String,
    pub ref_id: Option<String>,
    pub asset_id: Option<String>,
    pub resource_kind: String,
    pub resource_uri: String,
    pub title: String,
    pub body_md: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    pub parent_item_id: Option<String>,
    pub layout_mode: String,
    pub dock_order: i64,
    pub sources: Vec<ResearchBoardItemSource>,
    pub reference_title: Option<String>,
    pub reference_body_md: Option<String>,
    pub reference_missing: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoardItemSource {
    pub id: String,
    pub board_id: String,
    pub board_item_id: String,
    pub source_type: String,
    pub source_id: String,
    pub source_kind: String,
    pub paper_id: Option<String>,
    pub title: String,
    pub body_md: String,
    pub snapshot_title: String,
    pub snapshot_body_md: String,
    pub is_frozen: bool,
    pub is_missing: bool,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoardEdge {
    pub id: String,
    pub board_id: String,
    pub source_item_id: String,
    pub target_item_id: String,
    pub relation_type: String,
    pub label: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchAsset {
    pub id: String,
    pub content_hash: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub width: i64,
    pub height: i64,
    pub original_name: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateResearchBoardInput {
    pub project_id: String,
    pub module_id: Option<String>,
    pub name: String,
    pub description: String,
    pub template_type: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResearchBoardInput {
    pub id: String,
    pub module_id: Option<String>,
    pub name: String,
    pub description: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateResearchBoardItemInput {
    pub board_id: String,
    pub item_type: String,
    pub ref_id: Option<String>,
    pub asset_id: Option<String>,
    #[serde(default)]
    pub resource_kind: String,
    #[serde(default)]
    pub resource_uri: String,
    pub title: String,
    pub body_md: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub parent_item_id: Option<String>,
    #[serde(default = "default_layout_mode")]
    pub layout_mode: String,
    #[serde(default)]
    pub dock_order: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResearchBoardItemInput {
    pub id: String,
    pub title: String,
    pub body_md: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub z_index: i64,
    #[serde(default)]
    pub parent_item_id: Option<String>,
    #[serde(default = "default_layout_mode")]
    pub layout_mode: String,
    #[serde(default)]
    pub dock_order: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliverResearchBoardSourceInput {
    pub board_id: String,
    pub paper_id: String,
    pub source_type: String,
    pub source_id: String,
    pub target_item_id: Option<String>,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FreezeResearchBoardSourceInput {
    pub id: String,
    pub is_frozen: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateResearchBoardSourceInput {
    pub id: String,
    pub title: String,
    pub body_md: String,
    pub sort_order: i64,
    pub is_frozen: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ResearchBoardSourceOption {
    pub source_type: String,
    pub source_id: String,
    pub paper_id: String,
    pub title: String,
    pub body_md: String,
    pub source_kind: String,
    pub kind_label: String,
}

fn default_layout_mode() -> String {
    "free".to_string()
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateResearchBoardEdgeInput {
    pub board_id: String,
    pub source_item_id: String,
    pub target_item_id: String,
    pub relation_type: String,
    pub label: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BoardViewportInput {
    pub board_id: String,
    pub pan_x: f64,
    pub pan_y: f64,
    pub zoom: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResearchAssetInput {
    pub original_name: String,
    pub mime_type: String,
    pub bytes: Vec<u8>,
}
