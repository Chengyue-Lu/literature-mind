export type ResearchBoardTemplate = "blank" | "claim_evidence" | "literature_compare" | "method_design";
export type ResearchBoardItemType = "paper" | "note" | "knowledge" | "image" | "text" | "section";
export type ResearchBoardRelationType = "related" | "supports" | "opposes" | "source" | "method" | "custom";

export interface ResearchBoardSummary {
  id: string;
  projectId: string;
  moduleId: string | null;
  name: string;
  description: string;
  templateType: ResearchBoardTemplate;
  itemCount: number;
  updatedAt: string;
}

export interface ResearchBoard {
  id: string;
  projectId: string;
  moduleId: string | null;
  name: string;
  description: string;
  templateType: ResearchBoardTemplate;
  panX: number;
  panY: number;
  zoom: number;
  items: ResearchBoardItem[];
  edges: ResearchBoardEdge[];
  updatedAt: string;
}

export interface ResearchBoardItem {
  id: string;
  boardId: string;
  itemType: ResearchBoardItemType;
  refId: string | null;
  assetId: string | null;
  title: string;
  bodyMd: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  sources: ResearchBoardItemSource[];
  referenceTitle: string | null;
  referenceBodyMd: string | null;
  referenceMissing: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ResearchBoardSourceType = "knowledge" | "paper_note";

export interface ResearchBoardItemSource {
  id: string;
  boardId: string;
  boardItemId: string;
  sourceType: ResearchBoardSourceType;
  sourceId: string;
  paperId: string | null;
  title: string;
  bodyMd: string;
  snapshotTitle: string;
  snapshotBodyMd: string;
  isFrozen: boolean;
  isMissing: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchBoardSourceOption {
  sourceType: ResearchBoardSourceType;
  sourceId: string;
  paperId: string;
  title: string;
  bodyMd: string;
  kindLabel: string;
}

export interface ResearchBoardEdge {
  id: string;
  boardId: string;
  sourceItemId: string;
  targetItemId: string;
  relationType: ResearchBoardRelationType;
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchAsset {
  id: string;
  contentHash: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  originalName: string;
  createdAt: string;
}

export interface CreateResearchBoardInput {
  projectId: string;
  moduleId: string | null;
  name: string;
  description: string;
  templateType: ResearchBoardTemplate;
}

export interface UpdateResearchBoardInput {
  id: string;
  moduleId: string | null;
  name: string;
  description: string;
}

export interface CreateResearchBoardItemInput {
  boardId: string;
  itemType: ResearchBoardItemType;
  refId: string | null;
  assetId: string | null;
  title: string;
  bodyMd: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DeliverResearchBoardSourceInput {
  boardId: string;
  paperId: string;
  sourceType: ResearchBoardSourceType;
  sourceId: string;
  targetItemId: string | null;
  x: number;
  y: number;
}
