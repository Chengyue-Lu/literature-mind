import { invoke } from "@tauri-apps/api/core";

import type {
  ImportPaperInput,
  ImportedPaper,
  PaperAttachment,
  ZoteroSearchResult,
} from "../../types/library";

export const libraryApi = {
  searchZotero: (query: string, projectId: string) =>
    invoke<ZoteroSearchResult[]>("search_zotero", { query, projectId }),
  importPaper: (input: ImportPaperInput) =>
    invoke<ImportedPaper>("import_zotero_paper", { input }),
  listAttachments: (paperId: string) =>
    invoke<PaperAttachment[]>("list_paper_attachments", { paperId }),
  openAttachment: (attachmentId: string) =>
    invoke<void>("open_local_attachment", { attachmentId }),
};
