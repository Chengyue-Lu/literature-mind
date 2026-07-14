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
  nodeType: "project" | "module";
  refId: string;
  label: string;
  parentRefId: string | null;
  x: number;
  y: number;
  pinned: boolean;
  collapsed: boolean;
  hidden: boolean;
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
  view: GraphView;
}

export interface NodePositionInput {
  nodeType: "project" | "module";
  refId: string;
  x: number;
  y: number;
}

