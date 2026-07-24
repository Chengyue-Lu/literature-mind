import { invoke } from "@tauri-apps/api/core";

import type {
  KnowledgeEntry,
  KnowledgeEntryType,
  Note,
  PaperInfo,
  PaperProjectMembership,
  StandaloneNote,
  StandaloneNoteInput,
  StandaloneNoteReference,
  UpdatePaperProjectInput,
} from "../../types/knowledge";

export const knowledgeApi = {
  getPaperInfo: (paperId: string) => invoke<PaperInfo>("get_paper_info", { paperId }),
  listPaperProjects: (paperId: string) =>
    invoke<PaperProjectMembership[]>("list_paper_projects", { paperId }),
  listProjectPaperTags: (projectId: string) =>
    invoke<string[]>("list_project_paper_tags", { projectId }),
  updatePaperProject: (input: UpdatePaperProjectInput) =>
    invoke<PaperProjectMembership[]>("update_paper_project", { input }),
  listEntries: (paperId: string) => invoke<KnowledgeEntry[]>("list_knowledge_entries", { paperId }),
  createEntry: (paperId: string, entryType: KnowledgeEntryType, title: string, contentMd: string) =>
    invoke<KnowledgeEntry>("create_knowledge_entry", { input: { paperId, entryType, title, contentMd } }),
  updateEntry: (id: string, entryType: KnowledgeEntryType, title: string, contentMd: string) =>
    invoke<KnowledgeEntry>("update_knowledge_entry", { id, entryType, title, contentMd }),
  deleteEntry: (id: string) => invoke<void>("delete_knowledge_entry", { id }),
  reorderEntries: (paperId: string, orderedIds: string[]) =>
    invoke<KnowledgeEntry[]>("reorder_knowledge_entries", { paperId, orderedIds }),
  promoteEntry: (id: string, promoted: boolean) =>
    invoke<KnowledgeEntry>("promote_knowledge_entry", { id, promoted }),
  listNotes: (paperId: string) => invoke<Note[]>("list_notes", { paperId }),
  createNote: (paperId: string, parentNoteId: string | null, title: string, contentMd: string) =>
    invoke<Note>("create_note", { input: { paperId, parentNoteId, title, contentMd } }),
  updateNote: (id: string, parentNoteId: string | null, title: string, contentMd: string) =>
    invoke<Note>("update_note", { id, parentNoteId, title, contentMd }),
  deleteNote: (id: string) => invoke<void>("delete_note", { id }),
  listStandaloneNotes: () => invoke<StandaloneNote[]>("list_standalone_notes"),
  listStandaloneNoteBacklinks: (targetType: "paper" | "note" | "knowledge" | "module", targetRefId: string) =>
    invoke<StandaloneNoteReference[]>("list_standalone_note_backlinks", { targetType, targetRefId }),
  createStandaloneNote: (input: StandaloneNoteInput) =>
    invoke<StandaloneNote>("create_standalone_note", { input }),
  updateStandaloneNote: (id: string, input: StandaloneNoteInput) =>
    invoke<StandaloneNote>("update_standalone_note", { id, input }),
  deleteStandaloneNote: (id: string) => invoke<void>("delete_standalone_note", { id }),
  saveStandaloneNotePosition: (noteId: string, layerKey: string, x: number, y: number) =>
    invoke<StandaloneNote>("save_standalone_note_position", { input: { noteId, layerKey, x, y } }),
};
