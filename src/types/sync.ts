export interface RefreshResult {
  paperId: string;
  status: "refreshed" | "missing" | "failed" | "rebound";
  message: string;
}

export interface ProjectRefreshReport {
  projectId: string;
  refreshed: number;
  missing: number;
  failed: number;
  results: RefreshResult[];
}

export interface RebindCandidate {
  itemKey: string;
  title: string;
  creators: string;
  year: number | null;
  doi: string;
  matchReasons: string[];
}

export interface ZoteroCollectionItem {
  key: string;
  name: string;
  parentKey: string | null;
  path: string;
}
