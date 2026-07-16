import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

import type { AppPreferences, AppStatus, BackupInfo, ExportInfo } from "../../types/app";

export function getAppStatus(): Promise<AppStatus> {
  return invoke<AppStatus>("get_app_status");
}

export function getAppPreferences(): Promise<AppPreferences> {
  return invoke<AppPreferences>("get_app_preferences");
}

export function updateAppPreferences(titleLanguage: AppPreferences["titleLanguage"]): Promise<AppPreferences> {
  return invoke<AppPreferences>("update_app_preferences", { input: { titleLanguage } });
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

export function exportProjectJson(projectId: string): Promise<ExportInfo> {
  return invoke<ExportInfo>("export_project_json", { projectId });
}

export function exportProjectMarkdown(projectId: string): Promise<ExportInfo> {
  return invoke<ExportInfo>("export_project_markdown", { projectId });
}
