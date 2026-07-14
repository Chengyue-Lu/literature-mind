use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportInfo {
    pub format: String,
    pub path: String,
    pub size_bytes: u64,
    pub exported_at: String,
}
