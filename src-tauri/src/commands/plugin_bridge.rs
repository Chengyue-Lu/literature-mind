use tauri::State;

use crate::config::{ensure_config, regenerate_plugin_bridge_token as regenerate_bridge_token};
use crate::models::plugin_bridge::PluginBridgeInfo;
use crate::plugin_bridge::{PLUGIN_BRIDGE_HOST, PLUGIN_BRIDGE_PORT};
use crate::state::AppState;

#[tauri::command]
pub fn get_plugin_bridge_info(state: State<'_, AppState>) -> Result<PluginBridgeInfo, String> {
    let token = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.plugin_bridge.token))
        .map_err(|error| error.to_string())?;
    plugin_bridge_info(&state, token).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn regenerate_plugin_bridge_token(
    state: State<'_, AppState>,
) -> Result<PluginBridgeInfo, String> {
    let token = state
        .with_runtime(|runtime| {
            Ok(regenerate_bridge_token(&runtime.paths.config)?
                .plugin_bridge
                .token)
        })
        .map_err(|error| error.to_string())?;
    plugin_bridge_info(&state, token).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn start_plugin_pairing(state: State<'_, AppState>) -> Result<PluginBridgeInfo, String> {
    state
        .start_plugin_pairing()
        .map_err(|error| error.to_string())?;
    let token = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.plugin_bridge.token))
        .map_err(|error| error.to_string())?;
    plugin_bridge_info(&state, token).map_err(|error| error.to_string())
}

#[tauri::command]
pub fn cancel_plugin_pairing(state: State<'_, AppState>) -> Result<PluginBridgeInfo, String> {
    state
        .cancel_plugin_pairing()
        .map_err(|error| error.to_string())?;
    let token = state
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.plugin_bridge.token))
        .map_err(|error| error.to_string())?;
    plugin_bridge_info(&state, token).map_err(|error| error.to_string())
}

fn plugin_bridge_info(
    state: &AppState,
    token: String,
) -> Result<PluginBridgeInfo, crate::error::AppError> {
    let (pairing_active, pairing_expires_at, connected, last_seen_at) =
        state.plugin_connection_state()?;
    Ok(PluginBridgeInfo {
        host: PLUGIN_BRIDGE_HOST.to_string(),
        port: PLUGIN_BRIDGE_PORT,
        token,
        pairing_active,
        pairing_expires_at,
        connected,
        last_seen_at,
    })
}
