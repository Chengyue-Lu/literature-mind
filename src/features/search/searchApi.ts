import { invoke } from "@tauri-apps/api/core";

import type { RebuildIndexResult, SearchRequest, SearchResponse } from "../../types/localSearch";

export const searchApi = {
  search: (request: SearchRequest) => invoke<SearchResponse>("search_local_knowledge", { request }),
  rebuild: () => invoke<RebuildIndexResult>("rebuild_search_index"),
};
