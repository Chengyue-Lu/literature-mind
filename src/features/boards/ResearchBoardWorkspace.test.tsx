import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import type { ResearchBoard } from "../../types/board";
import { boardApi } from "./boardApi";
import { ResearchBoardWorkspace } from "./ResearchBoardWorkspace";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("./boardApi", () => ({ boardApi: {
  listBoards: vi.fn(), getBoard: vi.fn(), createBoard: vi.fn(), updateBoard: vi.fn(), deleteBoard: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(),
  deleteItem: vi.fn(), createEdge: vi.fn(), deleteEdge: vi.fn(), saveViewport: vi.fn(),
  listSourceOptions: vi.fn(), deliverSource: vi.fn(), freezeSource: vi.fn(), deleteSource: vi.fn(),
  importAsset: vi.fn(), importAssetFromPath: vi.fn(), getAssetBytes: vi.fn(),
} }));

const board: ResearchBoard = {
  id: "board-1", projectId: "project-1", moduleId: null, name: "主张研究板", description: "",
  templateType: "blank", panX: 0, panY: 0, zoom: 1, updatedAt: "now", edges: [],
  items: [
    { id: "item-paper", boardId: "board-1", itemType: "paper", refId: "paper-1", assetId: null, title: "目标论文", bodyMd: "文献", x: 80, y: 80, width: 300, height: 170, zIndex: 1, sources: [], referenceTitle: "目标论文", referenceBodyMd: "作者", referenceMissing: false, createdAt: "now", updatedAt: "now" },
    { id: "item-note", boardId: "board-1", itemType: "note", refId: "note-1", assetId: null, title: "论证笔记", bodyMd: "笔记", x: 480, y: 80, width: 270, height: 150, zIndex: 2, sources: [], referenceTitle: "论证笔记", referenceBodyMd: "笔记", referenceMissing: false, createdAt: "now", updatedAt: "now" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:research-image") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  vi.mocked(boardApi.listBoards).mockResolvedValue([{ id: "board-1", projectId: "project-1", moduleId: null, name: "主张研究板", description: "", templateType: "blank", itemCount: 2, updatedAt: "now" }]);
  vi.mocked(boardApi.getBoard).mockResolvedValue(board);
  vi.mocked(boardApi.updateBoard).mockResolvedValue({ ...board, name: "重命名后的研究板", description: "新的研究说明", moduleId: "module-1" });
  vi.mocked(boardApi.deleteBoard).mockResolvedValue(undefined);
  vi.mocked(boardApi.saveViewport).mockResolvedValue(undefined);
  vi.mocked(boardApi.deleteItem).mockResolvedValue(undefined);
  vi.mocked(boardApi.deleteSource).mockResolvedValue(undefined);
  vi.mocked(boardApi.listSourceOptions).mockResolvedValue([]);
  vi.mocked(boardApi.importAsset).mockResolvedValue({ id: "asset-1", contentHash: "hash", mimeType: "image/png", sizeBytes: 4, width: 640, height: 360, originalName: "diagram.png", createdAt: "now" });
  vi.mocked(boardApi.createItem).mockResolvedValue({ ...board.items[0]!, id: "item-text", itemType: "text", refId: null, title: "临时想法", bodyMd: "粘贴标题\n保留第二行", sources: [], referenceTitle: null, referenceBodyMd: null, referenceMissing: false });
});

test("research board loads existing cards and can add a free text card", async () => {
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[{ id: "module-1", name: "方法模块" }]} availableTargets={[]} onOpenReference={vi.fn()} />);
  expect(await screen.findByText("目标论文")).toBeInTheDocument();
  expect(screen.getByText("论证笔记")).toBeInTheDocument();
  expect(screen.getAllByText("项目 Alpha").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "+ 文本" }));
  await waitFor(() => expect(boardApi.createItem).toHaveBeenCalledWith(expect.objectContaining({ boardId: "board-1", itemType: "text", title: "临时想法" })));
});

test("research board can be renamed and assigned to a clear project module", async () => {
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[{ id: "module-1", name: "方法模块" }]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const name = await screen.findByLabelText("研究板名称");
  fireEvent.change(name, { target: { value: "重命名后的研究板" } });
  fireEvent.change(screen.getByLabelText("研究板说明"), { target: { value: "新的研究说明" } });
  fireEvent.change(screen.getByLabelText("研究板范围"), { target: { value: "module-1" } });
  fireEvent.click(screen.getByRole("button", { name: "保存研究板设置" }));
  await waitFor(() => expect(boardApi.updateBoard).toHaveBeenCalledWith({
    id: "board-1", moduleId: "module-1", name: "重命名后的研究板", description: "新的研究说明",
  }));
});

test("research board deletion is confirmed and then returns to creation", async () => {
  vi.mocked(boardApi.listBoards)
    .mockResolvedValueOnce([{ id: "board-1", projectId: "project-1", moduleId: null, name: "主张研究板", description: "", templateType: "blank", itemCount: 2, updatedAt: "now" }])
    .mockResolvedValueOnce([]);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  fireEvent.click(await screen.findByRole("button", { name: "删除研究板" }));
  await waitFor(() => expect(boardApi.deleteBoard).toHaveBeenCalledWith("board-1"));
  expect(await screen.findByRole("heading", { name: "创建空间研究板" })).toBeInTheDocument();
  confirm.mockRestore();
});

test("research board pastes plain text and Delete only removes the selected board item", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  await screen.findByText("目标论文");
  const viewport = document.querySelector(".research-board-viewport") as HTMLElement;
  fireEvent.paste(viewport, { clipboardData: { items: [], getData: () => "粘贴标题\n保留第二行" } });
  await waitFor(() => expect(boardApi.createItem).toHaveBeenCalledWith(expect.objectContaining({
    itemType: "text",
    title: "粘贴标题",
    bodyMd: "粘贴标题\n保留第二行",
  })));

  const paperCard = screen.getByText("目标论文").closest("article") as HTMLElement;
  fireEvent.pointerDown(paperCard, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
  fireEvent.keyDown(viewport, { key: "Delete" });
  await waitFor(() => expect(boardApi.deleteItem).toHaveBeenCalledWith("item-paper"));
  confirm.mockRestore();
});

test("research board accepts a pasted image from anywhere in the board workspace", async () => {
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  await screen.findByText("目标论文");
  const image = {
    name: "diagram.png",
    type: "image/png",
    size: 4,
    arrayBuffer: vi.fn().mockResolvedValue(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]).buffer),
  } as unknown as File;
  const workspace = document.querySelector(".research-board-workspace") as HTMLElement;
  fireEvent.paste(workspace, {
    clipboardData: {
      items: [{ kind: "file", type: "image/png", getAsFile: () => image }],
      getData: () => "",
    },
  });
  await waitFor(() => expect(boardApi.importAsset).toHaveBeenCalledWith(
    "diagram.png",
    "image/png",
    [0x89, 0x50, 0x4e, 0x47],
  ));
  expect(boardApi.createItem).toHaveBeenCalledWith(expect.objectContaining({
    itemType: "image",
    assetId: "asset-1",
    width: 380,
  }));
});

test("research board renders stored image bytes through a blob URL", async () => {
  vi.mocked(boardApi.getBoard).mockResolvedValue({
    ...board,
    items: [{
      ...board.items[0]!,
      id: "item-image",
      itemType: "image",
      refId: null,
      assetId: "asset-1",
      title: "diagram.png",
      referenceTitle: null,
      referenceBodyMd: null,
    }],
  });
  vi.mocked(boardApi.getAssetBytes).mockResolvedValue([0x89, 0x50, 0x4e, 0x47]);
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const rendered = await screen.findByRole("img", { name: "diagram.png" });
  expect(rendered).toHaveAttribute("src", "blob:research-image");
  expect(URL.createObjectURL).toHaveBeenCalled();
});
