import { invoke } from "@tauri-apps/api/core";

import type {
  GraphView,
  NodePositionInput,
  Project,
  ProjectGraph,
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
