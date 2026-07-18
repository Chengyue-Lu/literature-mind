import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import type { KnowledgeEntry, StandaloneNote } from "../../types/knowledge";
import { PaperFocusView } from "./PaperFocusView";

test("paper focus lays out conclusions and linked notes while keeping empty sections", () => {
  const entry: KnowledgeEntry = {
    id: "entry-1", paperId: "paper-1", entryType: "conclusion", title: "主要结论",
    contentMd: "实验结果显著。", sortOrder: 0, isPromoted: true,
    createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  const linked: StandaloneNote = {
    id: "note-1", title: "跨论文比较", contentMd: "连接内容", projectId: "project-1", moduleId: null,
    links: [], positions: [], sortOrder: 0, createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  render(<PaperFocusView
    title="论文中文标题"
    info={null}
    entries={[entry]}
    notes={[]}
    linkedStandaloneNotes={[linked]}
    hasPdf={false}
    onOpenPdf={vi.fn()}
    onCreateLinkedNote={vi.fn()}
    onOpenStandaloneNote={vi.fn()}
    onClearSelection={vi.fn()}
    onOpenKnowledge={vi.fn()}
    onOpenNotes={vi.fn()}
    onOpenRelations={vi.fn()}
    onOpenProjects={vi.fn()}
    onOpenSource={vi.fn()}
  />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("论文中文标题");
  expect(screen.getByText("主要结论")).toBeInTheDocument();
  expect(screen.getByText("跨论文比较")).toBeInTheDocument();
  expect(screen.getByText("论文笔记框已预留；当前没有本地笔记。")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "打开 PDF" })).toBeDisabled();
});
