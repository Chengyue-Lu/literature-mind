import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import type { Project } from "../../types/workspace";
import { LocalSearchDialog } from "./LocalSearchDialog";
import { searchApi } from "./searchApi";

vi.mock("./searchApi", () => ({ searchApi: { search: vi.fn(), rebuild: vi.fn() } }));
vi.mock("../relations/relationApi", () => ({ relationApi: { addPaperToProject: vi.fn() } }));

const project: Project = {
  id: "project-1",
  name: "当前项目",
  description: "",
  status: "active",
  sortOrder: 0,
  createdAt: "2026-07-15T00:00:00Z",
  updatedAt: "2026-07-15T00:00:00Z",
  moduleCount: 0,
  paperCount: 1,
};

test("debounces local search, groups results, and opens the exact entity", async () => {
  vi.mocked(searchApi.search).mockResolvedValue({
    results: [{
      entityType: "knowledge_entry",
      entityId: "knowledge-1",
      paperId: "paper-1",
      paperTitle: "控制论文",
      title: "关键结论",
      snippet: "姿态误差显著下降",
      matchedField: "body",
      projectIds: ["project-1"],
      inCurrentProject: true,
      score: 1,
    }],
    nextOffset: 1,
    hasMore: false,
    elapsedMs: 4.2,
  });
  const onOpenResult = vi.fn().mockResolvedValue(undefined);
  render(
    <LocalSearchDialog
      currentProjectId="project-1"
      currentPaperId={null}
      projects={[project]}
      modules={[]}
      onClose={vi.fn()}
      onOpenResult={onOpenResult}
      onProjectChanged={vi.fn()}
    />,
  );

  fireEvent.change(screen.getByLabelText("本地知识搜索"), { target: { value: "姿态误差" } });
  expect(await screen.findByText("关键结论", {}, { timeout: 1000 })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /关键条目/ })).toBeInTheDocument();
  expect(searchApi.search).toHaveBeenCalledWith(expect.objectContaining({
    query: "姿态误差",
    scope: "current_project",
    limit: 100,
  }));

  fireEvent.click(screen.getByRole("button", { name: "定位" }));
  expect(onOpenResult).toHaveBeenCalledWith(expect.objectContaining({ entityId: "knowledge-1" }), "project-1");
});

test("add mode presents library and Zotero as one source switch", () => {
  const onOpenZotero = vi.fn();
  render(
    <LocalSearchDialog
      preferAddToCurrentProject
      currentProjectId="project-1"
      currentPaperId={null}
      projects={[project]}
      modules={[]}
      onClose={vi.fn()}
      onOpenZotero={onOpenZotero}
      onOpenResult={vi.fn()}
      onProjectChanged={vi.fn()}
    />,
  );

  expect(screen.getByRole("heading", { name: "添加文献" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "总文献库" })).toHaveAttribute("aria-selected", "true");
  fireEvent.click(screen.getByRole("tab", { name: "Zotero" }));
  expect(onOpenZotero).toHaveBeenCalledOnce();
});
