use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreferences {
    pub title_language: String,
    pub motion_level: String,
    pub remember_workspace: bool,
    pub font_scale: String,
    pub ui_density: String,
    pub sidebar_collapsed: bool,
    pub inspector_collapsed: bool,
    pub inspector_width: i64,
    pub workspace_mode: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAppPreferencesInput {
    pub title_language: String,
    pub motion_level: String,
    pub remember_workspace: bool,
    pub font_scale: String,
    pub ui_density: String,
    pub sidebar_collapsed: bool,
    pub inspector_collapsed: bool,
    pub inspector_width: i64,
    pub workspace_mode: String,
}
