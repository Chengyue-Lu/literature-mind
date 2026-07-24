import { render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import type { Project } from "../../types/workspace";
import { searchApi } from "../search/searchApi";
import { WorkspaceHome } from "./WorkspaceHome";

vi.mock("../search/searchApi", () => ({ searchApi: { listRecentPapers: vi.fn() } }));

const project: Project = {
  id: "project-1",
  name: "项目一",
  description: "",
  status: "active",
  sortOrder: 0,
  createdAt: "2026-07-20T00:00:00Z",
  updatedAt: "2026-07-22T00:00:00Z",
  moduleCount: 1,
  paperCount: 1,
};

beforeEach(() => vi.clearAllMocks());

test("loads recent paper activity without issuing an empty full-text search", async () => {
  vi.mocked(searchApi.listRecentPapers).mockResolvedValue([{
    paperId: "paper-1",
    title: "最近编辑文献",
    snippet: "论文笔记 · 更新后的结论",
    projectIds: [project.id],
    updatedAt: "2026-07-23T00:00:00Z",
  }]);
  const onOpenPaper = vi.fn();
  render(<WorkspaceHome projects={[project]} standaloneNotes={[]} onCreateProject={vi.fn()} onOpenProject={vi.fn()} onOpenNote={vi.fn()} onOpenPaper={onOpenPaper} />);

  expect(await screen.findByText("最近编辑文献")).toBeInTheDocument();
  expect(searchApi.listRecentPapers).toHaveBeenCalledWith(5);
  expect(screen.queryByText("规模信息只帮助判断资料量，不生成完成度或阶段结论。")).not.toBeInTheDocument();
});
