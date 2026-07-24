import { invoke } from "@tauri-apps/api/core";

import type { ProjectGraph } from "../../types/workspace";
import type { PaperRelation, RelationInput, RelationPaper } from "../../types/relation";

export const relationApi = {
  searchPapers: (paperId: string, projectId: string | null, query: string) =>
    invoke<RelationPaper[]>("search_relation_papers", { paperId, projectId, query }),
  listRelations: (paperId: string, projectId: string | null) =>
    invoke<PaperRelation[]>("list_paper_relations", { paperId, projectId }),
  createRelation: (input: RelationInput) =>
    invoke<PaperRelation>("create_paper_relation", { input }),
  updateRelation: (id: string, input: RelationInput) =>
    invoke<PaperRelation>("update_paper_relation", { id, input }),
  deleteRelation: (id: string) => invoke<void>("delete_paper_relation", { id }),
  getExpandedGraph: (projectId: string) =>
    invoke<ProjectGraph>("get_expanded_project_graph", { projectId }),
  addPaperToProject: (projectId: string, paperId: string, tags: string[] = []) =>
    invoke<ProjectGraph>("add_related_paper_to_project", { projectId, paperId, tags }),
};
