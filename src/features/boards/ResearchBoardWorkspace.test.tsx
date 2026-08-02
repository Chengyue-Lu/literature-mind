import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import type { ResearchBoard } from "../../types/board";
import { knowledgeApi } from "../knowledge/knowledgeApi";
import { boardApi } from "./boardApi";
import { layoutDockedBoardItems, ResearchBoardWorkspace } from "./ResearchBoardWorkspace";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("../knowledge/knowledgeApi", () => ({ knowledgeApi: { createEntry: vi.fn(), createNote: vi.fn() } }));
vi.mock("./boardApi", () => ({ boardApi: {
  listBoards: vi.fn(), getBoard: vi.fn(), createBoard: vi.fn(), updateBoard: vi.fn(), deleteBoard: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(),
  deleteItem: vi.fn(), createEdge: vi.fn(), deleteEdge: vi.fn(), saveViewport: vi.fn(),
  listSourceOptions: vi.fn(), deliverSource: vi.fn(), freezeSource: vi.fn(), deleteSource: vi.fn(),
  updateSource: vi.fn(), importAsset: vi.fn(), importAssetFromPath: vi.fn(), getAssetBytes: vi.fn(), openResource: vi.fn(),
} }));

const board: ResearchBoard = {
  id: "board-1", projectId: "project-1", moduleId: null, name: "主张研究板", description: "",
  templateType: "blank", panX: 0, panY: 0, zoom: 1, updatedAt: "now", edges: [],
  items: [
    { id: "item-paper", boardId: "board-1", itemType: "paper", refId: "paper-1", assetId: null, resourceKind: "", resourceUri: "", title: "目标论文", bodyMd: "文献", x: 80, y: 80, width: 300, height: 170, zIndex: 1, parentItemId: null, layoutMode: "free", dockOrder: 0, sources: [], referenceTitle: "目标论文", referenceBodyMd: "作者", referenceMissing: false, createdAt: "now", updatedAt: "now" },
    { id: "item-note", boardId: "board-1", itemType: "note", refId: "note-1", assetId: null, resourceKind: "", resourceUri: "", title: "论证笔记", bodyMd: "笔记", x: 480, y: 80, width: 270, height: 150, zIndex: 2, parentItemId: null, layoutMode: "free", dockOrder: 0, sources: [], referenceTitle: "论证笔记", referenceBodyMd: "笔记", referenceMissing: false, createdAt: "now", updatedAt: "now" },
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
  vi.mocked(boardApi.deleteEdge).mockResolvedValue(undefined);
  vi.mocked(boardApi.deleteSource).mockResolvedValue(undefined);
  vi.mocked(boardApi.updateItem).mockImplementation(async (input) => input);
  vi.mocked(boardApi.listSourceOptions).mockResolvedValue([]);
  vi.mocked(boardApi.importAsset).mockResolvedValue({ id: "asset-1", contentHash: "hash", mimeType: "image/png", sizeBytes: 4, width: 640, height: 360, originalName: "diagram.png", createdAt: "now" });
  vi.mocked(boardApi.createItem).mockResolvedValue({ ...board.items[0]!, id: "item-text", itemType: "text", refId: null, title: "临时想法", bodyMd: "粘贴标题\n保留第二行", sources: [], referenceTitle: null, referenceBodyMd: null, referenceMissing: false });
});

test("research board loads existing cards and can add a free text card", async () => {
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[{ id: "module-1", name: "方法模块" }]} availableTargets={[]} onOpenReference={vi.fn()} />);
  expect(await screen.findByText("目标论文")).toBeInTheDocument();
  expect(screen.getByText("论证笔记")).toBeInTheDocument();
  expect(screen.getAllByText("项目 Alpha").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "+ 添加" }));
  fireEvent.click(screen.getByRole("button", { name: /文字/ }));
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

test("adding a paper that is already on the board focuses the existing card", async () => {
  render(<ResearchBoardWorkspace
    projectId="project-1"
    projectName="项目 Alpha"
    moduleId={null}
    modules={[]}
    availableTargets={[{ targetType: "paper", targetRefId: "paper-1", label: "目标论文", groupLabel: "论文" }]}
    onOpenReference={vi.fn()}
  />);
  await screen.findByText("目标论文");
  fireEvent.click(screen.getByRole("button", { name: "+ 添加" }));
  fireEvent.click(screen.getByRole("button", { name: /研究对象/ }));
  fireEvent.click(await screen.findByRole("button", { name: /论文目标论文/ }));
  expect(boardApi.createItem).not.toHaveBeenCalled();
  expect(screen.getByText("该研究对象已在研究板中，已定位到现有卡片")).toBeInTheDocument();
});

test("research board uses translated paper titles and curved edge paths", async () => {
  vi.mocked(boardApi.getBoard).mockResolvedValue({
    ...board,
    edges: [{ id: "edge-1", boardId: "board-1", sourceItemId: "item-paper", targetItemId: "item-note", relationType: "supports", label: "", createdAt: "now", updatedAt: "now" }],
  });
  render(<ResearchBoardWorkspace
    projectId="project-1"
    projectName="项目 Alpha"
    moduleId={null}
    modules={[]}
    availableTargets={[{ targetType: "paper", targetRefId: "paper-1", label: "目标论文", translatedLabel: "目标论文译名", groupLabel: "论文" }]}
    titleLanguage="chinese"
    onOpenReference={vi.fn()}
  />);
  expect(await screen.findByText("目标论文译名")).toBeInTheDocument();
  const path = document.querySelector(".research-board-edges > g > path");
  expect(path?.getAttribute("d")).toContain(" C ");
  expect(document.querySelector(".research-board-edges line")).toBeNull();
});

test("a semantic edge can be selected and deleted with the Delete key", async () => {
  vi.mocked(boardApi.getBoard).mockResolvedValue({
    ...board,
    edges: [{ id: "edge-1", boardId: "board-1", sourceItemId: "item-paper", targetItemId: "item-note", relationType: "supports", label: "", createdAt: "now", updatedAt: "now" }],
  });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);

  fireEvent.pointerDown(await screen.findByRole("button", { name: "连接：支持" }));
  expect(screen.getByRole("button", { name: "删除连接" })).toBeInTheDocument();
  fireEvent.keyDown(document.querySelector(".research-board-viewport") as HTMLElement, { key: "Delete" });

  await waitFor(() => expect(boardApi.deleteEdge).toHaveBeenCalledWith("edge-1"));
  confirm.mockRestore();
});

const sourceCard = {
  ...board.items[1]!,
  id: "item-source",
  itemType: "text" as const,
  refId: null,
  title: "核心发现",
  bodyMd: "",
  x: 900,
  y: 900,
  width: 300,
  height: 118,
  parentItemId: "item-paper",
  layoutMode: "docked" as const,
  dockOrder: 0,
  referenceTitle: null,
  referenceBodyMd: null,
  sources: [{
    id: "source-1", boardId: "board-1", boardItemId: "item-source", sourceType: "knowledge" as const,
    sourceId: "entry-1", sourceKind: "conclusion" as const, paperId: "paper-1", title: "核心发现",
    bodyMd: "这一内容应始终显示", snapshotTitle: "核心发现", snapshotBodyMd: "这一内容应始终显示",
    isFrozen: false, isMissing: false, sortOrder: 0, createdAt: "now", updatedAt: "now",
  }],
};

test("docked source cards remain visible directly below their paper without searching for blank space", async () => {
  const obstacle = { ...board.items[1]!, id: "item-obstacle", x: 60, y: 250, width: 340, height: 300 };
  const laidOut = layoutDockedBoardItems([...board.items, obstacle, sourceCard]);
  const child = laidOut.find((item) => item.id === "item-source")!;
  expect(child.x).toBe(80);
  expect(child.y).toBe(266);

  vi.mocked(boardApi.getBoard).mockResolvedValue({ ...board, items: [...board.items, sourceCard] });
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  expect(await screen.findByText("这一内容应始终显示")).toBeVisible();
  expect(screen.getByText("核心发现").closest("article")).toHaveClass("is-source-conclusion", "is-docked");
});

test("multiple docked source cards keep their own heights and stack without overlap", () => {
  const secondSourceCard = {
    ...sourceCard,
    id: "item-source-2",
    title: "补充发现",
    height: 90,
    dockOrder: 1,
    sources: [],
  };

  const laidOut = layoutDockedBoardItems([...board.items, secondSourceCard, sourceCard]);
  const first = laidOut.find((item) => item.id === "item-source")!;
  const second = laidOut.find((item) => item.id === "item-source-2")!;

  expect(first.height).toBe(118);
  expect(second.height).toBe(90);
  expect(second.y).toBeGreaterThanOrEqual(first.y + first.height + 10);
});

test("resizing saves the final geometry instead of the stale pre-drag size", async () => {
  vi.mocked(boardApi.getBoard).mockResolvedValue({ ...board, items: [...board.items, sourceCard] });
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const card = (await screen.findByText("核心发现")).closest("article") as HTMLElement;
  const handle = card.querySelector(".board-resize-handle") as HTMLElement;
  fireEvent.pointerDown(handle, { pointerId: 7, clientX: 100, clientY: 100 });
  fireEvent.pointerMove(handle, { pointerId: 7, clientX: 140, clientY: 130 });
  fireEvent.pointerUp(handle, { pointerId: 7, clientX: 140, clientY: 130 });
  await waitFor(() => expect(boardApi.updateItem).toHaveBeenCalledWith(expect.objectContaining({ id: "item-source", width: 340, height: 148 })));
});

test("docked cards require a deliberate drag before they detach", async () => {
  vi.mocked(boardApi.getBoard).mockResolvedValue({ ...board, items: [...board.items, sourceCard] });
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const card = (await screen.findByText("核心发现")).closest("article") as HTMLElement;
  fireEvent.pointerDown(card, { button: 0, pointerId: 8, clientX: 120, clientY: 290 });
  fireEvent.pointerMove(card, { pointerId: 8, clientX: 140, clientY: 305 });
  fireEvent.pointerUp(card, { pointerId: 8, clientX: 140, clientY: 305 });
  expect(boardApi.updateItem).not.toHaveBeenCalled();

  fireEvent.pointerDown(card, { button: 0, pointerId: 9, clientX: 120, clientY: 290 });
  fireEvent.pointerMove(card, { pointerId: 9, clientX: 180, clientY: 290 });
  fireEvent.pointerUp(card, { pointerId: 9, clientX: 180, clientY: 290 });
  await waitFor(() => expect(boardApi.updateItem).toHaveBeenCalledWith(expect.objectContaining({ id: "item-source", layoutMode: "free", x: 140 })));
});

test("a free child card docks again only when released inside its parent zone", async () => {
  const freeSource = { ...sourceCard, x: 500, y: 500, layoutMode: "free" as const };
  vi.mocked(boardApi.getBoard).mockResolvedValue({ ...board, items: [...board.items, freeSource] });
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const card = (await screen.findByText("核心发现")).closest("article") as HTMLElement;
  fireEvent.pointerDown(card, { button: 0, pointerId: 10, clientX: 500, clientY: 500 });
  fireEvent.pointerMove(card, { pointerId: 10, clientX: 80, clientY: 285 });
  fireEvent.pointerUp(card, { pointerId: 10, clientX: 80, clientY: 285 });
  await waitFor(() => expect(boardApi.updateItem).toHaveBeenCalledWith(expect.objectContaining({ id: "item-source", layoutMode: "docked" })));
});

test("paper context menu creates a canonical knowledge entry and mounts its board card", async () => {
  vi.mocked(knowledgeApi.createEntry).mockResolvedValue({
    id: "entry-new", paperId: "paper-1", entryType: "conclusion", title: "核心结论", contentMd: "新的研究结论",
    sortOrder: 0, isPromoted: false, source: null, createdAt: "now", updatedAt: "now",
  });
  vi.mocked(boardApi.deliverSource).mockResolvedValue({ ...board, items: [...board.items, { ...sourceCard, sources: [{ ...sourceCard.sources[0]!, sourceId: "entry-new" }] }] });
  render(<ResearchBoardWorkspace projectId="project-1" projectName="项目 Alpha" moduleId={null} modules={[]} availableTargets={[]} onOpenReference={vi.fn()} />);
  const paperCard = (await screen.findByText("目标论文")).closest("article") as HTMLElement;
  fireEvent.contextMenu(paperCard, { clientX: 180, clientY: 160 });
  fireEvent.click(screen.getByRole("button", { name: "核心结论" }));
  const composer = document.querySelector(".board-content-composer") as HTMLElement;
  fireEvent.change(composer.querySelector("textarea")!, { target: { value: "新的研究结论" } });
  fireEvent.click(screen.getByRole("button", { name: "创建并挂载" }));
  await waitFor(() => expect(knowledgeApi.createEntry).toHaveBeenCalledWith("paper-1", "conclusion", "核心结论", "新的研究结论"));
  expect(boardApi.deliverSource).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "entry-new", targetItemId: "item-paper" }));
});
