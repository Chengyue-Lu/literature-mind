import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import type { GraphNode, ModuleEvidenceBoard, ProjectGraph, ResearchModule } from "../../types/workspace";
import { EvidenceBoard } from "./EvidenceBoard";
import { workspaceApi } from "./workspaceApi";

const moduleRecord: ResearchModule = {
  id: "module-large",
  projectId: "project-large",
  parentId: null,
  name: "Large module",
  description: "",
  colorKey: "sage",
  sortOrder: 0,
  createdAt: "2026-07-21T00:00:00Z",
  updatedAt: "2026-07-21T00:00:00Z",
};

const paperNode = (index: number): GraphNode => ({
  nodeType: "paper",
  refId: `paper-${index}`,
  label: `Paper ${index}`,
  title: `Paper ${index}`,
  translatedTitle: "",
  parentRefId: moduleRecord.id,
  x: 0,
  y: 0,
  pinned: false,
  collapsed: false,
  hidden: false,
  importance: 3,
  readingLevel: 0,
  colorKeys: ["sage"],
  moduleIds: [moduleRecord.id],
  sourceState: "local",
  hasPdf: false,
  inMultipleProjects: false,
});

test("progressively renders a 2000-paper lane instead of mounting every paper", async () => {
  const nodes = Array.from({ length: 2_000 }, (_, index) => paperNode(index + 1));
  const graph: ProjectGraph = {
    projectId: "project-large",
    nodes,
    edges: [],
    view: {
      viewportX: 0,
      viewportY: 0,
      zoom: 1,
      showMembershipEdges: true,
      showRelationLabels: false,
    },
  };
  const board: ModuleEvidenceBoard = {
    moduleId: moduleRecord.id,
    lanes: [{
      id: "lane-main",
      moduleId: moduleRecord.id,
      title: "Evidence",
      description: "",
      sortOrder: 0,
      createdAt: "2026-07-21T00:00:00Z",
      updatedAt: "2026-07-21T00:00:00Z",
    }],
    assignments: nodes.map((paper) => ({ paperId: paper.refId, laneId: "lane-main" })),
    noteAssignments: [],
  };

  const { container } = render(
    <EvidenceBoard
      graph={graph}
      modules={[moduleRecord]}
      activeModuleId={moduleRecord.id}
      board={board}
      notes={[]}
      titleLanguage="english"
      onModuleChange={vi.fn()}
      onOpenPaper={vi.fn()}
      onOpenNote={vi.fn()}
      onShowGraph={vi.fn()}
      onAddPaper={vi.fn()}
      onBoardChanged={vi.fn(async () => undefined)}
    />,
  );

  expect(container.querySelectorAll(".evidence-paper-card")).toHaveLength(80);
  await userEvent.click(screen.getByRole("button", { name: "再显示 80 条" }));
  expect(container.querySelectorAll(".evidence-paper-card")).toHaveLength(160);
});

test("uses a dedicated drag handle and keeps batch editing limited to classification", async () => {
  const node = paperNode(1);
  const graph: ProjectGraph = {
    projectId: "project-large",
    nodes: [node],
    edges: [],
    view: { viewportX: 0, viewportY: 0, zoom: 1, showMembershipEdges: true, showRelationLabels: false },
  };
  const board: ModuleEvidenceBoard = {
    moduleId: moduleRecord.id,
    lanes: [],
    assignments: [{ paperId: node.refId, laneId: null }],
    noteAssignments: [],
  };
  const { container } = render(<EvidenceBoard graph={graph} modules={[moduleRecord]} activeModuleId={moduleRecord.id} board={board} notes={[]} titleLanguage="english" onModuleChange={vi.fn()} onOpenPaper={vi.fn()} onOpenNote={vi.fn()} onShowGraph={vi.fn()} onAddPaper={vi.fn()} onBoardChanged={vi.fn(async () => undefined)} />);
  expect(screen.getByRole("button", { name: "拖动“Paper 1”调整分栏" })).toHaveAttribute("aria-disabled", "false");
  await userEvent.click(screen.getByRole("button", { name: "批量编辑" }));
  expect(screen.getByLabelText("归类")).toBeInTheDocument();
  expect(screen.queryByText("更新重要度")).not.toBeInTheDocument();
  expect(screen.queryByText("移出模块")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "批量编辑" }));
  fireEvent.contextMenu(container.querySelector(".evidence-paper-card")!);
  expect(screen.getByRole("button", { name: "移动到…" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "更改重要度…" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "更换分类…" })).toBeInTheDocument();
});

test("dragging from the six-dot handle assigns the item to the drop lane", async () => {
  const node = paperNode(1);
  const graph: ProjectGraph = {
    projectId: "project-large",
    nodes: [node],
    edges: [],
    view: { viewportX: 0, viewportY: 0, zoom: 1, showMembershipEdges: true, showRelationLabels: false },
  };
  const lane = {
    id: "lane-main", moduleId: moduleRecord.id, title: "Evidence", description: "", sortOrder: 0,
    createdAt: "2026-07-21T00:00:00Z", updatedAt: "2026-07-21T00:00:00Z",
  };
  const board: ModuleEvidenceBoard = {
    moduleId: moduleRecord.id,
    lanes: [lane],
    assignments: [{ paperId: node.refId, laneId: null }],
    noteAssignments: [],
  };
  const assign = vi.spyOn(workspaceApi, "assignEvidenceItemsBatch").mockResolvedValue(board);
  render(<EvidenceBoard graph={graph} modules={[moduleRecord]} activeModuleId={moduleRecord.id} board={board} notes={[]} titleLanguage="english" onModuleChange={vi.fn()} onOpenPaper={vi.fn()} onOpenNote={vi.fn()} onShowGraph={vi.fn()} onAddPaper={vi.fn()} onBoardChanged={vi.fn(async () => undefined)} />);

  const handle = screen.getByRole("button", { name: "拖动“Paper 1”调整分栏" });
  const targetLane = screen.getByRole("heading", { name: "Evidence" }).closest("section")!;
  const originalElementFromPoint = document.elementFromPoint;
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: vi.fn(() => targetLane) });
  fireEvent.pointerDown(handle, { pointerId: 7, button: 0, clientX: 20, clientY: 20 });
  fireEvent.pointerMove(handle, { pointerId: 7, buttons: 1, clientX: 80, clientY: 80 });
  expect(targetLane).toHaveClass("is-drag-target");
  fireEvent.pointerUp(handle, { pointerId: 7, button: 0, clientX: 80, clientY: 80 });

  await waitFor(() => expect(assign).toHaveBeenCalledWith("project-large", "module-large", [{ itemType: "paper", id: "paper-1" }], "lane-main"));
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: originalElementFromPoint });
  assign.mockRestore();
});
