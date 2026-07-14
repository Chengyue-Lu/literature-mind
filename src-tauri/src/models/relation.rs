use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationPaper {
    pub id: String,
    pub title: String,
    pub creators_display: String,
    pub year: Option<i64>,
    pub in_current_project: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaperRelation {
    pub id: String,
    pub scope_project_id: Option<String>,
    pub relation_class: String,
    pub relation_type: String,
    pub source_paper_id: String,
    pub source_title: String,
    pub source_in_current_project: bool,
    pub target_paper_id: String,
    pub target_title: String,
    pub target_in_current_project: bool,
    pub description_md: String,
    pub evidence_location: String,
    pub custom_label: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationInput {
    pub scope_project_id: Option<String>,
    pub relation_class: String,
    pub relation_type: String,
    pub source_paper_id: String,
    pub target_paper_id: String,
    pub description_md: String,
    pub evidence_location: String,
    pub custom_label: String,
}
