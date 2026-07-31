import { invoke } from "@tauri-apps/api/core";

import type {
  ImportPaperInput,
  ImportedPaper,
  PaperAttachment,
  ZoteroSearchResult,
} from "../../types/library";
import type { ProjectGraph } from "../../types/workspace";

export const libraryApi = {
  searchZotero: (query: string, projectId: string, collectionKey?: string) =>
    invoke<ZoteroSearchResult[]>("search_zotero", {
      query,
      projectId,
      collectionKey: collectionKey ?? null,
    }),
  importPaper: (input: ImportPaperInput) =>
    invoke<ImportedPaper>("import_zotero_paper", { input }),
  listAttachments: (paperId: string) =>
    invoke<PaperAttachment[]>("list_paper_attachments", { paperId }),
  openAttachment: (attachmentId: string) =>
    invoke<void>("open_local_attachment", { attachmentId }),
  openZoteroLocation: (attachmentKey: string, pageIndex: number | null, annotationKey: string | null) =>
    invoke<void>("open_zotero_location", { attachmentKey, pageIndex, annotationKey }),
  removeFromProject: (projectId: string, paperId: string) =>
    invoke<void>("remove_paper_from_project", { projectId, paperId }),
  updateVisualAttributes: (
    projectId: string,
    paperId: string,
    importance: number,
    readingLevel: number,
  ) => invoke<ProjectGraph>("update_paper_visual_attributes", {
    projectId,
    paperId,
    importance,
    readingLevel,
  }),
  movePaperToModules: (projectId: string, paperId: string, moduleIds: string[]) =>
    invoke<ProjectGraph>("move_paper_to_modules", { projectId, paperId, moduleIds }),
};
