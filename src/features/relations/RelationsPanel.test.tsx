import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import { RelationsPanel } from "./RelationsPanel";
import { relationApi } from "./relationApi";

vi.mock("./relationApi", () => ({
  relationApi: {
    searchPapers: vi.fn(),
    listRelations: vi.fn(),
    createRelation: vi.fn(),
    updateRelation: vi.fn(),
    deleteRelation: vi.fn(),
    addPaperToProject: vi.fn(),
  },
}));

beforeEach(() => {
  vi.mocked(relationApi.listRelations).mockResolvedValue([]);
  vi.mocked(relationApi.searchPapers).mockResolvedValue([{
    id: "paper-b",
    title: "外部目标文献",
    creatorsDisplay: "作者乙",
    year: 2025,
    inCurrentProject: false,
  }]);
  vi.mocked(relationApi.createRelation).mockResolvedValue({
    id: "relation-1",
    scopeProjectId: null,
    relationClass: "intellectual",
    relationType: "supports",
    sourcePaperId: "paper-a",
    sourceTitle: "当前文献",
    sourceInCurrentProject: true,
    targetPaperId: "paper-b",
    targetTitle: "外部目标文献",
    targetInCurrentProject: false,
    descriptionMd: "人工说明",
    evidenceLocation: "Figure 2",
    customLabel: "",
    createdAt: "2026-07-15T00:00:00Z",
    updatedAt: "2026-07-15T00:00:00Z",
  });
});

test("creates an explicitly selected manual relation", async () => {
  const onGraphChanged = vi.fn().mockResolvedValue(undefined);
  render(
    <RelationsPanel
      paperId="paper-a"
      projectId="project-1"
      onGraphChanged={onGraphChanged}
      onNavigate={vi.fn()}
      onError={vi.fn()}
    />,
  );

  const target = await screen.findByRole("option", { name: "[外部] 外部目标文献" }, { timeout: 1000 });
  fireEvent.change(screen.getByLabelText("关系目标文献"), { target: { value: target.getAttribute("value") } });
  fireEvent.change(screen.getByLabelText("关系类别"), { target: { value: "intellectual" } });
  fireEvent.change(screen.getByLabelText("关系类型"), { target: { value: "supports" } });
  fireEvent.change(screen.getByPlaceholderText("可选证据位置，如 Figure 2"), { target: { value: "Figure 2" } });
  fireEvent.change(screen.getByPlaceholderText("可选 Markdown 关系说明"), { target: { value: "人工说明" } });
  fireEvent.click(screen.getByRole("button", { name: "创建人工关系" }));

  await vi.waitFor(() => {
    expect(relationApi.createRelation).toHaveBeenCalledWith(expect.objectContaining({
      relationClass: "intellectual",
      relationType: "supports",
      sourcePaperId: "paper-a",
      targetPaperId: "paper-b",
      scopeProjectId: null,
    }));
    expect(onGraphChanged).toHaveBeenCalled();
  });
});
