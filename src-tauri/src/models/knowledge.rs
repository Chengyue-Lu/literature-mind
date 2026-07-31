use serde::{Deserialize, Serialize};

use crate::models::library::PaperAttachment;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperInfo {
    pub id: String,
    pub item_type: String,
    pub title: String,
    pub short_title: String,
    pub creators_display: String,
    pub year: Option<i64>,
    pub publication_title: String,
    pub impact_factor_value: String,
    pub impact_factor_year: String,
    pub journal_quartile: String,
    pub extra_raw: String,
    pub journal_metric_raw: String,
    pub doi: String,
    pub url: String,
    pub abstract_note: String,
    pub zotero_item_key: String,
    pub collections_json: String,
    pub tags_json: String,
    pub zotero_date_modified: Option<String>,
    pub refreshed_at: String,
    pub source_state: String,
    pub attachments: Vec<PaperAttachment>,
    pub zotero_notes: Vec<ZoteroNote>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperProjectMembership {
    pub project_id: String,
    pub project_name: String,
    pub project_status: String,
    pub importance: i64,
    pub project_role: String,
    pub tags: Vec<String>,
    pub module_ids: Vec<String>,
    pub module_names: Vec<String>,
    pub modules: Vec<PaperModuleMembership>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperModuleMembership {
    pub module_id: String,
    pub module_name: String,
    pub lane_id: Option<String>,
    pub lane_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperModuleAssignmentInput {
    pub module_id: String,
    pub lane_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePaperProjectInput {
    pub paper_id: String,
    pub project_id: String,
    pub importance: i64,
    pub tags: Vec<String>,
    pub modules: Vec<PaperModuleAssignmentInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZoteroNote {
    pub id: String,
    pub zotero_note_key: String,
    pub html_raw: String,
    pub plain_text: String,
    pub refreshed_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEntry {
    pub id: String,
    pub paper_id: String,
    pub entry_type: String,
    pub title: String,
    pub content_md: String,
    pub sort_order: i64,
    pub is_promoted: bool,
    pub source: Option<KnowledgeEntrySource>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEntrySource {
    pub source_kind: String,
    pub item_key: String,
    pub attachment_key: String,
    pub page_index: Option<i64>,
    pub page_label: Option<String>,
    pub annotation_key: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEntrySourceInput {
    pub source_kind: String,
    pub item_key: String,
    pub attachment_key: String,
    pub page_index: Option<i64>,
    pub page_label: Option<String>,
    pub annotation_key: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KnowledgeEntryInput {
    pub paper_id: String,
    pub entry_type: String,
    pub title: String,
    pub content_md: String,
    #[serde(default)]
    pub source: Option<KnowledgeEntrySourceInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub paper_id: String,
    pub parent_note_id: Option<String>,
    pub title: String,
    pub content_md: String,
    pub note_type: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteInput {
    pub paper_id: String,
    pub parent_note_id: Option<String>,
    pub title: String,
    pub content_md: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNote {
    pub id: String,
    pub title: String,
    pub content_md: String,
    pub note_kind: String,
    pub project_id: Option<String>,
    pub module_id: Option<String>,
    pub evidence_lane_id: Option<String>,
    pub links: Vec<StandaloneNoteLink>,
    pub references: Vec<StandaloneNoteReference>,
    pub positions: Vec<StandaloneNotePosition>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNoteReference {
    pub id: String,
    pub source_note_id: String,
    pub source_note_title: String,
    pub target_type: String,
    pub target_ref_id: String,
    pub label: String,
    pub occurrence_index: i64,
    pub start_offset: i64,
    pub end_offset: i64,
    pub context: String,
    pub target_exists: bool,
    pub target_title: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNotePosition {
    pub note_id: String,
    pub layer_key: String,
    pub x: f64,
    pub y: f64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNotePositionInput {
    pub note_id: String,
    pub layer_key: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNoteLink {
    pub id: String,
    pub note_id: String,
    pub target_type: String,
    pub target_ref_id: String,
    pub label: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNoteLinkInput {
    pub target_type: String,
    pub target_ref_id: String,
    pub label: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StandaloneNoteInput {
    pub title: String,
    pub content_md: String,
    pub note_kind: String,
    pub project_id: Option<String>,
    pub module_id: Option<String>,
    pub evidence_lane_id: Option<String>,
    pub links: Vec<StandaloneNoteLinkInput>,
}
