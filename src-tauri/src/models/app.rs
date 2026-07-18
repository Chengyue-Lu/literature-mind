use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreferences {
    pub title_language: String,
    pub motion_level: String,
    pub remember_workspace: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAppPreferencesInput {
    pub title_language: String,
    pub motion_level: String,
    pub remember_workspace: bool,
}
