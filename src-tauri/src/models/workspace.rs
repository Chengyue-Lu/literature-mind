use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    pub id: String,
    pub name: String,
    pub description: String,
    pub status: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
    pub module_count: i64,
    pub paper_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Module {
    pub id: String,
    pub project_id: String,
    pub parent_id: Option<String>,
    pub name: String,
    pub description: String,
    pub color_key: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceLane {
    pub id: String,
    pub module_id: String,
    pub title: String,
    pub description: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceAssignment {
    pub paper_id: String,
    pub lane_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteEvidenceAssignment {
    pub note_id: String,
    pub lane_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceItemInput {
    pub item_type: String,
    pub id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModuleEvidenceBoard {
    pub module_id: String,
    pub lanes: Vec<EvidenceLane>,
    pub assignments: Vec<EvidenceAssignment>,
    pub note_assignments: Vec<NoteEvidenceAssignment>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperDeletionImpact {
    pub project_count: i64,
    pub module_count: i64,
    pub note_count: i64,
    pub knowledge_count: i64,
    pub relation_count: i64,
    pub board_item_count: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphNode {
    pub node_type: String,
    pub ref_id: String,
    pub label: String,
    pub title: String,
    pub translated_title: String,
    pub parent_ref_id: Option<String>,
    pub x: f64,
    pub y: f64,
    pub pinned: bool,
    pub collapsed: bool,
    pub hidden: bool,
    pub importance: Option<i64>,
    pub reading_level: Option<i64>,
    pub color_keys: Vec<String>,
    pub module_ids: Vec<String>,
    pub source_state: Option<String>,
    pub has_pdf: bool,
    pub in_multiple_projects: bool,
    pub project_role: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphEdge {
    pub id: String,
    pub source_ref_id: String,
    pub target_ref_id: String,
    pub edge_type: String,
    pub label: String,
    pub relation_class: String,
    pub relation_type: String,
    pub scope_project_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphView {
    pub viewport_x: f64,
    pub viewport_y: f64,
    pub zoom: f64,
    pub show_membership_edges: bool,
    pub show_relation_labels: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectGraph {
    pub project_id: String,
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
    pub view: GraphView,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodePositionInput {
    pub node_type: String,
    pub ref_id: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceViewState {
    pub layer_key: String,
    pub viewport_x: f64,
    pub viewport_y: f64,
    pub zoom: f64,
    pub show_membership_edges: bool,
    pub show_relation_labels: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceSessionState {
    pub level: String,
    pub project_id: Option<String>,
    pub module_id: Option<String>,
    pub paper_id: Option<String>,
}
