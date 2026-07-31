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
  fontScale: "90" | "100" | "110" | "120";
  uiDensity: "compact" | "balanced" | "comfortable";
  sidebarCollapsed: boolean;
  inspectorCollapsed: boolean;
  inspectorWidth: number;
  workspaceMode: "home" | "structure" | "evidence" | "graph" | "notes" | "paper" | "board";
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

export interface PluginBridgeInfo {
  host: string;
  port: number;
  token: string;
  pairingActive: boolean;
  pairingExpiresAt: string | null;
  connected: boolean;
  lastSeenAt: string | null;
}

export interface PluginCaptureEvent {
  paperId: string;
  paperTitle: string;
  knowledgeEntryId: string | null;
  projectId: string;
  moduleIds: string[];
}
