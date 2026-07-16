import type { PaperAttachment } from "./library";

export interface ZoteroNote {
  id: string;
  zoteroNoteKey: string;
  htmlRaw: string;
  plainText: string;
  refreshedAt: string;
}

export interface PaperInfo {
  id: string;
  itemType: string;
  title: string;
  shortTitle: string;
  creatorsDisplay: string;
  year: number | null;
  publicationTitle: string;
  impactFactorValue: string;
  impactFactorYear: string;
  journalQuartile: string;
  extraRaw: string;
  journalMetricRaw: string;
  doi: string;
  url: string;
  abstractNote: string;
  zoteroItemKey: string;
  collectionsJson: string;
  tagsJson: string;
  zoteroDateModified: string | null;
  refreshedAt: string;
  sourceState: string;
  attachments: PaperAttachment[];
  zoteroNotes: ZoteroNote[];
}

export interface PaperProjectMembership {
  projectId: string;
  projectName: string;
  projectStatus: string;
  importance: number;
  projectRole: string;
  moduleIds: string[];
  moduleNames: string[];
}

export interface UpdatePaperProjectInput {
  paperId: string;
  projectId: string;
  importance: number;
  projectRole: string;
  moduleIds: string[];
}

export type KnowledgeEntryType = "conclusion" | "reference_idea" | "method" | "data" | "limitation" | "question";

export interface KnowledgeEntry {
  id: string;
  paperId: string;
  entryType: KnowledgeEntryType;
  title: string;
  contentMd: string;
  sortOrder: number;
  isPromoted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  id: string;
  paperId: string;
  parentNoteId: string | null;
  title: string;
  contentMd: string;
  noteType: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface StandaloneNote {
  id: string;
  title: string;
  contentMd: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
