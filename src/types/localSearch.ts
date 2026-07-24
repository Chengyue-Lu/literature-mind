export type SearchScope = "current_project" | "all_projects" | "current_paper";
export type SearchEntityType = "paper" | "knowledge_entry" | "note" | "standalone_note" | "zotero_note" | "relation";

export interface SearchRequest {
  query: string;
  scope: SearchScope;
  currentProjectId: string | null;
  currentPaperId: string | null;
  entityTypes: SearchEntityType[];
  projectId: string | null;
  moduleId: string | null;
  readingLevel: number | null;
  importance: number | null;
  projectTag: string | null;
  yearFrom: number | null;
  yearTo: number | null;
  publicationTitle: string | null;
  relationType: string | null;
  offset: number;
  limit: number;
}

export interface SearchResult {
  entityType: SearchEntityType;
  entityId: string;
  paperId: string | null;
  paperTitle: string;
  title: string;
  snippet: string;
  matchedField: string;
  projectIds: string[];
  inCurrentProject: boolean;
  score: number;
}

export interface SearchResponse {
  results: SearchResult[];
  nextOffset: number;
  hasMore: boolean;
  elapsedMs: number;
}

export interface RecentPaper {
  paperId: string;
  title: string;
  snippet: string;
  projectIds: string[];
  updatedAt: string;
}

export interface RebuildIndexResult {
  documentCount: number;
  elapsedMs: number;
}
