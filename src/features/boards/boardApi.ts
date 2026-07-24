import { invoke } from "@tauri-apps/api/core";

import type {
  CreateResearchBoardInput,
  CreateResearchBoardItemInput,
  ResearchAsset,
  ResearchBoard,
  ResearchBoardEdge,
  ResearchBoardItem,
  ResearchBoardRelationType,
  ResearchBoardSummary,
  UpdateResearchBoardInput,
} from "../../types/board";

export const boardApi = {
  listBoards: (projectId: string) => invoke<ResearchBoardSummary[]>("list_research_boards", { projectId }),
  getBoard: (boardId: string) => invoke<ResearchBoard>("get_research_board", { boardId }),
  createBoard: (input: CreateResearchBoardInput) => invoke<ResearchBoard>("create_research_board", { input }),
  updateBoard: (input: UpdateResearchBoardInput) => invoke<ResearchBoard>("update_research_board", { input }),
  deleteBoard: (boardId: string) => invoke<void>("delete_research_board", { boardId }),
  createItem: (input: CreateResearchBoardItemInput) => invoke<ResearchBoardItem>("create_research_board_item", { input }),
  updateItem: (input: ResearchBoardItem) => invoke<ResearchBoardItem>("update_research_board_item", { input: {
    id: input.id, title: input.title, bodyMd: input.bodyMd, x: input.x, y: input.y,
    width: input.width, height: input.height, zIndex: input.zIndex,
  } }),
  deleteItem: (itemId: string) => invoke<void>("delete_research_board_item", { itemId }),
  createEdge: (boardId: string, sourceItemId: string, targetItemId: string, relationType: ResearchBoardRelationType, label: string) =>
    invoke<ResearchBoardEdge>("create_research_board_edge", { input: { boardId, sourceItemId, targetItemId, relationType, label } }),
  deleteEdge: (edgeId: string) => invoke<void>("delete_research_board_edge", { edgeId }),
  saveViewport: (boardId: string, panX: number, panY: number, zoom: number) =>
    invoke<void>("save_research_board_viewport", { input: { boardId, panX, panY, zoom } }),
  importAsset: (originalName: string, mimeType: string, bytes: number[]) =>
    invoke<ResearchAsset>("import_research_asset", { input: { originalName, mimeType, bytes } }),
  importAssetFromPath: (sourcePath: string) => invoke<ResearchAsset>("import_research_asset_from_path", { sourcePath }),
  getAssetBytes: (assetId: string) => invoke<number[]>("get_research_asset_bytes", { assetId }),
};
