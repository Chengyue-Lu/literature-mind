import type { ProjectGraph } from "./workspace";

export type RelationClass = "citation" | "intellectual" | "project";

export interface RelationPaper {
  id: string;
  title: string;
  creatorsDisplay: string;
  year: number | null;
  inCurrentProject: boolean;
}

export interface PaperRelation {
  id: string;
  scopeProjectId: string | null;
  relationClass: RelationClass;
  relationType: string;
  sourcePaperId: string;
  sourceTitle: string;
  sourceInCurrentProject: boolean;
  targetPaperId: string;
  targetTitle: string;
  targetInCurrentProject: boolean;
  descriptionMd: string;
  evidenceLocation: string;
  customLabel: string;
  createdAt: string;
  updatedAt: string;
}

export interface RelationInput {
  scopeProjectId: string | null;
  relationClass: RelationClass;
  relationType: string;
  sourcePaperId: string;
  targetPaperId: string;
  descriptionMd: string;
  evidenceLocation: string;
  customLabel: string;
}

export type ExpandedProjectGraph = ProjectGraph;
