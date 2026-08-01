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
  tags: string[];
  moduleIds: string[];
  moduleNames: string[];
  modules: PaperModuleMembership[];
}

export interface PaperModuleMembership {
  moduleId: string;
  moduleName: string;
  laneId: string | null;
  laneName: string | null;
}

export interface UpdatePaperProjectInput {
  paperId: string;
  projectId: string;
  importance: number;
  tags: string[];
  modules: Array<{ moduleId: string; laneId: string | null }>;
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
  source: KnowledgeEntrySource | null;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeEntrySource {
  sourceKind: "zotero_pdf";
  itemKey: string;
  attachmentKey: string;
  pageIndex: number | null;
  pageLabel: string | null;
  annotationKey: string | null;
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
  noteKind: StandaloneNoteKind;
  projectId: string | null;
  moduleId: string | null;
  evidenceLaneId?: string | null;
  links: StandaloneNoteLink[];
  references: StandaloneNoteReference[];
  positions: StandaloneNotePosition[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type StandaloneNoteKind = "note" | "question" | "claim" | "evidence" | "counterpoint" | "method" | "conclusion";

export type LocalReferenceTargetType = "paper" | "note" | "knowledge" | "module";

export interface StandaloneNoteReference {
  id: string;
  sourceNoteId: string;
  sourceNoteTitle: string;
  targetType: LocalReferenceTargetType;
  targetRefId: string;
  label: string;
  occurrenceIndex: number;
  startOffset: number;
  endOffset: number;
  context: string;
  targetExists: boolean;
  targetTitle: string;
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
  noteKind: StandaloneNoteKind;
  projectId: string | null;
  moduleId: string | null;
  evidenceLaneId?: string | null;
  links: StandaloneNoteLinkInput[];
}

export interface StandaloneNoteTarget {
  targetType: StandaloneNoteTargetType;
  targetRefId: string;
  label: string;
  translatedLabel?: string;
  groupLabel: string;
}
