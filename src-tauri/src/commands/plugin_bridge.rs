use tauri::State;

use crate::config::{ensure_config, regenerate_plugin_bridge_token as regenerate_bridge_token};
use crate::models::plugin_bridge::PluginBridgeInfo;
use crate::plugin_bridge::{PLUGIN_BRIDGE_HOST, PLUGIN_BRIDGE_PORT};
use crate::state::AppState;

#[tauri::command]
pub fn get_plugin_bridge_info(state: State<'_, AppState>) -> Result<PluginBridgeInfo, String> {
    state
        .with_runtime(|runtime| {
            let config = ensure_config(&runtime.paths.config)?;
            Ok(PluginBridgeInfo {
                host: PLUGIN_BRIDGE_HOST.to_string(),
                port: PLUGIN_BRIDGE_PORT,
                token: config.plugin_bridge.token,
            })
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn regenerate_plugin_bridge_token(
    state: State<'_, AppState>,
) -> Result<PluginBridgeInfo, String> {
    state
        .with_runtime(|runtime| {
            let config = regenerate_bridge_token(&runtime.paths.config)?;
            Ok(PluginBridgeInfo {
                host: PLUGIN_BRIDGE_HOST.to_string(),
                port: PLUGIN_BRIDGE_PORT,
                token: config.plugin_bridge.token,
            })
        })
        .map_err(|error| error.to_string())
}
