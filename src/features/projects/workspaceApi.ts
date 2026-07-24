import { invoke } from "@tauri-apps/api/core";

import type {
  GraphView,
  EvidenceItemInput,
  ModuleEvidenceBoard,
  NodePositionInput,
  Project,
  ProjectGraph,
  PaperDeletionImpact,
  ResearchModule,
  WorkspaceSessionState,
  WorkspaceViewState,
} from "../../types/workspace";

export const workspaceApi = {
  listProjects: () => invoke<Project[]>("list_projects"),
  createProject: (name: string, description: string) =>
    invoke<Project>("create_project", { name, description }),
  updateProject: (id: string, name: string, description: string) =>
    invoke<Project>("update_project", { id, name, description }),
  archiveProject: (id: string) => invoke<Project>("archive_project", { id }),
  deleteProject: (id: string) => invoke<void>("delete_project", { id }),
  listModules: (projectId: string) =>
    invoke<ResearchModule[]>("list_modules", { projectId }),
  getModuleEvidenceBoard: (moduleId: string) =>
    invoke<ModuleEvidenceBoard>("get_module_evidence_board", { moduleId }),
  createEvidenceLane: (moduleId: string, title: string, description = "") =>
    invoke<ModuleEvidenceBoard>("create_evidence_lane", { moduleId, title, description }),
  updateEvidenceLane: (id: string, title: string, description: string) =>
    invoke<ModuleEvidenceBoard>("update_evidence_lane", { id, title, description }),
  deleteEvidenceLane: (id: string) =>
    invoke<ModuleEvidenceBoard>("delete_evidence_lane", { id }),
  reorderEvidenceLanes: (moduleId: string, laneIds: string[]) =>
    invoke<ModuleEvidenceBoard>("reorder_evidence_lanes", { moduleId, laneIds }),
  assignEvidenceLaneBatch: (projectId: string, moduleId: string, paperIds: string[], laneId: string | null) =>
    invoke<ModuleEvidenceBoard>("assign_evidence_lane_batch", { projectId, moduleId, paperIds, laneId }),
  assignEvidenceItemsBatch: (projectId: string, moduleId: string, items: EvidenceItemInput[], laneId: string | null) =>
    invoke<ModuleEvidenceBoard>("assign_evidence_items_batch", { projectId, moduleId, items, laneId }),
  setPaperImportanceBatch: (projectId: string, moduleId: string, paperIds: string[], importance: number) =>
    invoke<ModuleEvidenceBoard>("set_paper_importance_batch", { projectId, moduleId, paperIds, importance }),
  movePapersBetweenModulesBatch: (projectId: string, sourceModuleId: string, targetModuleId: string, paperIds: string[]) =>
    invoke<ModuleEvidenceBoard>("move_papers_between_modules_batch", { projectId, sourceModuleId, targetModuleId, paperIds }),
  removePapersFromModuleBatch: (projectId: string, moduleId: string, paperIds: string[]) =>
    invoke<ModuleEvidenceBoard>("remove_papers_from_module_batch", { projectId, moduleId, paperIds }),
  moveEvidencePaper: (sourceProjectId: string, sourceModuleId: string, paperId: string, targetProjectId: string, targetModuleId: string) =>
    invoke<ModuleEvidenceBoard>("move_evidence_paper", { sourceProjectId, sourceModuleId, paperId, targetProjectId, targetModuleId }),
  deletePaperPermanently: (paperId: string) =>
    invoke<void>("delete_paper_permanently", { paperId }),
  getPaperDeletionImpact: (paperId: string) =>
    invoke<PaperDeletionImpact>("get_paper_deletion_impact", { paperId }),
  createModule: (
    projectId: string,
    parentId: string | null,
    name: string,
    description: string,
    colorKey: string,
  ) =>
    invoke<ResearchModule>("create_module", {
      projectId,
      parentId,
      name,
      description,
      colorKey,
    }),
  updateModule: (
    id: string,
    name: string,
    description: string,
    colorKey: string,
  ) =>
    invoke<ResearchModule>("update_module", {
      id,
      name,
      description,
      colorKey,
    }),
  moveModule: (id: string, parentId: string | null) =>
    invoke<ResearchModule>("move_module", { id, parentId }),
  deleteModule: (id: string) => invoke<void>("delete_module", { id }),
  getProjectGraph: (projectId: string) =>
    invoke<ProjectGraph>("get_project_graph", { projectId }),
  saveNodePositions: (projectId: string, positions: NodePositionInput[]) =>
    invoke<ProjectGraph>("save_node_positions", { projectId, positions }),
  saveGraphView: (projectId: string, view: GraphView) =>
    invoke<ProjectGraph>("save_graph_view", { projectId, view }),
  listWorkspaceViews: () =>
    invoke<WorkspaceViewState[]>("list_workspace_views"),
  getWorkspaceSession: () =>
    invoke<WorkspaceSessionState>("get_workspace_session"),
  saveWorkspaceView: (view: WorkspaceViewState) =>
    invoke<WorkspaceViewState>("save_workspace_view_state", { view }),
  saveWorkspaceSession: (session: WorkspaceSessionState) =>
    invoke<WorkspaceSessionState>("save_workspace_session", { session }),
  resetWorkspacePersistence: () =>
    invoke<void>("reset_workspace_persistence"),
  autoArrangeGraph: (projectId: string) =>
    invoke<ProjectGraph>("auto_arrange_graph", { projectId }),
  setNodeHidden: (projectId: string, nodeType: string, refId: string, hidden: boolean) =>
    invoke<ProjectGraph>("set_graph_node_hidden", { projectId, nodeType, refId, hidden }),
};
