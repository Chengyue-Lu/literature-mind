import { invoke } from "@tauri-apps/api/core";

import type { RecentPaper, RebuildIndexResult, SearchRequest, SearchResponse } from "../../types/localSearch";

export const searchApi = {
  search: (request: SearchRequest) => invoke<SearchResponse>("search_local_knowledge", { request }),
  listRecentPapers: (limit = 5) => invoke<RecentPaper[]>("list_recent_papers", { limit }),
  rebuild: () => invoke<RebuildIndexResult>("rebuild_search_index"),
};
