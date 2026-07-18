export interface AppStatus {
  configured: boolean;
  dataRoot: string | null;
  schemaVersion: number | null;
  instanceUuid: string | null;
  databaseStatus: string;
  startupError: string | null;
}

export interface AppPreferences {
  titleLanguage: "english" | "chinese";
  motionLevel: "off" | "subtle" | "full";
  rememberWorkspace: boolean;
  uiScale: "90" | "100" | "110" | "125";
  uiDensity: "compact" | "balanced" | "comfortable";
  sidebarCollapsed: boolean;
  workspaceMode: "home" | "structure" | "evidence" | "graph" | "paper";
}

export interface BackupInfo {
  name: string;
  kind: "auto" | "manual";
  path: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface ExportInfo {
  format: "json" | "md";
  path: string;
  sizeBytes: number;
  exportedAt: string;
}
