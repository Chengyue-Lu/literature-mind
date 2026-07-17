import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { StandaloneNote } from "../../types/knowledge";
import { knowledgeApi } from "./knowledgeApi";
import { StandaloneNotesDialog } from "./StandaloneNotesDialog";

vi.mock("./knowledgeApi", () => ({
  knowledgeApi: {
    listStandaloneNotes: vi.fn(),
    createStandaloneNote: vi.fn(),
    updateStandaloneNote: vi.fn(),
    deleteStandaloneNote: vi.fn(),
    saveStandaloneNotePosition: vi.fn(),
  },
}));

const note: StandaloneNote = {
  id: "standalone-1",
  title: "研究计划",
  contentMd: "初始内容",
  projectId: null,
  moduleId: null,
  links: [],
  positions: [],
  sortOrder: 0,
  createdAt: "2026-07-16T00:00:00Z",
  updatedAt: "2026-07-16T00:00:00Z",
};

beforeEach(() => {
  vi.mocked(knowledgeApi.listStandaloneNotes).mockResolvedValue([note]);
  vi.mocked(knowledgeApi.updateStandaloneNote).mockResolvedValue({
    ...note,
    contentMd: "自动保存内容",
    updatedAt: "2026-07-16T00:00:01Z",
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

test("standalone note edits autosave after 600 ms", async () => {
  render(<StandaloneNotesDialog projects={[]} modules={[]} availableTargets={[]} onChanged={vi.fn()} onClose={vi.fn()} />);
  const editor = await screen.findByDisplayValue("初始内容");
  await act(async () => {});
  vi.useFakeTimers();
  fireEvent.change(editor, { target: { value: "自动保存内容" } });
  expect(editor).toHaveValue("自动保存内容");
  await act(async () => { await vi.advanceTimersByTimeAsync(650); });
  expect(knowledgeApi.updateStandaloneNote).toHaveBeenCalledWith(
    "standalone-1",
    {
      title: "研究计划",
      contentMd: "自动保存内容",
      projectId: null,
      moduleId: null,
      links: [],
    },
  );
});

test("connection targets can be searched and filtered by type", async () => {
  render(<StandaloneNotesDialog
    projects={[]}
    modules={[]}
    availableTargets={[
      { targetType: "paper", targetRefId: "paper-1", label: "Graph Neural Networks", groupLabel: "文献" },
      { targetType: "module", targetRefId: "module-1", label: "实验设计", groupLabel: "模块" },
    ]}
    onChanged={vi.fn()}
    onClose={vi.fn()}
  />);
  await screen.findByDisplayValue("初始内容");
  expect(screen.getByText("Graph Neural Networks")).toBeInTheDocument();
  expect(screen.getByText("实验设计")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("搜索连接目标"), { target: { value: "graph" } });
  expect(screen.getByText("Graph Neural Networks")).toBeInTheDocument();
  expect(screen.queryByText("实验设计")).not.toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("搜索连接目标"), { target: { value: "" } });
  fireEvent.change(screen.getByLabelText("连接目标类型"), { target: { value: "module" } });
  expect(screen.queryByText("Graph Neural Networks")).not.toBeInTheDocument();
  expect(screen.getByText("实验设计")).toBeInTheDocument();
});
