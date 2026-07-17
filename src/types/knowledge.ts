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
  projectId: string | null;
  moduleId: string | null;
  links: StandaloneNoteLink[];
  positions: StandaloneNotePosition[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface StandaloneNotePosition {
  noteId: string;
  layerKey: string;
  x: number;
  y: number;
  updatedAt: string;
}

export type StandaloneNoteTargetType = "project" | "module" | "paper" | "knowledge" | "standalone_note";

export interface StandaloneNoteLink {
  id: string;
  noteId: string;
  targetType: StandaloneNoteTargetType;
  targetRefId: string;
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface StandaloneNoteLinkInput {
  targetType: StandaloneNoteTargetType;
  targetRefId: string;
  label: string;
}

export interface StandaloneNoteInput {
  title: string;
  contentMd: string;
  projectId: string | null;
  moduleId: string | null;
  links: StandaloneNoteLinkInput[];
}

export interface StandaloneNoteTarget {
  targetType: StandaloneNoteTargetType;
  targetRefId: string;
  label: string;
  groupLabel: string;
}
