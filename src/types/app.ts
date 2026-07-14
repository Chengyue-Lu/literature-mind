export interface AppStatus {
  configured: boolean;
  dataRoot: string | null;
  schemaVersion: number | null;
  instanceUuid: string | null;
  databaseStatus: string;
  startupError: string | null;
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
