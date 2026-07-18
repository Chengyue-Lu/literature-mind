export interface Project {
  id: string;
  name: string;
  description: string;
  status: "active" | "archived";
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  moduleCount: number;
  paperCount: number;
}

export interface ResearchModule {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  description: string;
  colorKey: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface GraphNode {
  nodeType: "project" | "module" | "paper" | "knowledge" | "standalone_note" | "external_paper";
  refId: string;
  label: string;
  title: string;
  translatedTitle: string;
  parentRefId: string | null;
  x: number;
  y: number;
  pinned: boolean;
  collapsed: boolean;
  hidden: boolean;
  importance: number | null;
  readingLevel: number | null;
  colorKeys: string[];
  moduleIds: string[];
  sourceState: string | null;
  hasPdf: boolean;
  inMultipleProjects: boolean;
  projectRole?: string;
}

export interface GraphEdge {
  id: string;
  sourceRefId: string;
  targetRefId: string;
  edgeType: "membership" | "relation" | "note_link";
  label: string;
  relationClass: string;
  relationType: string;
  scopeProjectId: string | null;
}

export interface GraphView {
  viewportX: number;
  viewportY: number;
  zoom: number;
  showMembershipEdges: boolean;
  showRelationLabels: boolean;
}

export interface ProjectGraph {
  projectId: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  view: GraphView;
}

export interface NodePositionInput {
  nodeType: "project" | "module" | "paper" | "knowledge" | "standalone_note" | "external_paper";
  refId: string;
  x: number;
  y: number;
}

export interface WorkspaceViewState extends GraphView {
  layerKey: string;
}

export interface WorkspaceSessionState {
  level: "universe" | "project" | "module" | "paper";
  projectId: string | null;
  moduleId: string | null;
  paperId: string | null;
}
