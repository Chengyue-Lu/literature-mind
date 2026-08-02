import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import type { AppPreferences, AppStatus, BackupInfo, ExportInfo, PluginBridgeInfo } from "../../types/app";

export function getAppStatus(): Promise<AppStatus> {
  return invoke<AppStatus>("get_app_status");
}

export function getAppPreferences(): Promise<AppPreferences> {
  return invoke<AppPreferences>("get_app_preferences");
}

export function updateAppPreferences(preferences: AppPreferences): Promise<AppPreferences> {
  return invoke<AppPreferences>("update_app_preferences", { input: preferences });
}

export async function chooseAndInitializeDataRoot(): Promise<AppStatus | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "选择 LiteratureMind 科研数据目录",
  });
  if (typeof selected !== "string") {
    return null;
  }
  return invoke<AppStatus>("initialize_data_root", { selectedRoot: selected });
}

export function createManualBackup(): Promise<BackupInfo> {
  return invoke<BackupInfo>("create_manual_backup");
}

export function listBackups(): Promise<BackupInfo[]> {
  return invoke<BackupInfo[]>("list_backups");
}

export function restoreBackup(backupName: string): Promise<AppStatus> {
  return invoke<AppStatus>("restore_backup", { backupName });
}

export function getPluginBridgeInfo(): Promise<PluginBridgeInfo> {
  return invoke<PluginBridgeInfo>("get_plugin_bridge_info");
}

export function regeneratePluginBridgeToken(): Promise<PluginBridgeInfo> {
  return invoke<PluginBridgeInfo>("regenerate_plugin_bridge_token");
}

export function startPluginPairing(): Promise<PluginBridgeInfo> {
  return invoke<PluginBridgeInfo>("start_plugin_pairing");
}

export function cancelPluginPairing(): Promise<PluginBridgeInfo> {
  return invoke<PluginBridgeInfo>("cancel_plugin_pairing");
}

export function exportProjectJson(projectId: string, includeImages = false): Promise<ExportInfo> {
  return invoke<ExportInfo>("export_project_json", { projectId, includeImages });
}

export function exportProjectMarkdown(projectId: string, includeImages = false): Promise<ExportInfo> {
  return invoke<ExportInfo>("export_project_markdown", { projectId, includeImages });
}
