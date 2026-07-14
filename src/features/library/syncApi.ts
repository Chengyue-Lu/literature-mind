import { invoke } from "@tauri-apps/api/core";

import type {
  ProjectRefreshReport,
  RebindCandidate,
  RefreshResult,
  ZoteroCollectionItem,
} from "../../types/sync";

export const syncApi = {
  refreshPaper: (paperId: string) =>
    invoke<RefreshResult>("refresh_paper_zotero", { paperId }),
  refreshProject: (projectId: string) =>
    invoke<ProjectRefreshReport>("refresh_project_zotero", { projectId }),
  findRebindCandidates: (paperId: string) =>
    invoke<RebindCandidate[]>("find_rebind_candidates", { paperId }),
  rebindPaper: (paperId: string, newItemKey: string) =>
    invoke<RefreshResult>("rebind_paper_zotero", { paperId, newItemKey }),
  listCollections: () => invoke<ZoteroCollectionItem[]>("list_zotero_collections"),
};
