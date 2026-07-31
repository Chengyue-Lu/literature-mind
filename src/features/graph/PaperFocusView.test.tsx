import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

import type { KnowledgeEntry, Note, StandaloneNote } from "../../types/knowledge";
import { PaperFocusView } from "./PaperFocusView";

beforeEach(() => window.localStorage.clear());

test("paper focus lays out conclusions and linked notes while keeping empty sections", () => {
  const entry: KnowledgeEntry = {
    id: "entry-1", paperId: "paper-1", entryType: "conclusion", title: "主要结论",
    contentMd: "实验结果显著。", sortOrder: 0, isPromoted: true, source: null,
    createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  const linked: StandaloneNote = {
    id: "note-1", title: "跨论文比较", contentMd: "连接内容", noteKind: "note", projectId: "project-1", moduleId: null,
    links: [], references: [], positions: [], sortOrder: 0, createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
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

test("research content mode becomes a dedicated conclusion, entry, and paper-note board", async () => {
  const conclusion: KnowledgeEntry = {
    id: "entry-conclusion", paperId: "paper-1", entryType: "conclusion", title: "主要结论", contentMd: "实验结果显著。", sortOrder: 0, isPromoted: true, source: null,
    createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  const method: KnowledgeEntry = {
    id: "entry-method", paperId: "paper-1", entryType: "method", title: "实验方法", contentMd: "采用对照实验。", sortOrder: 1, isPromoted: false, source: null,
    createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  const note: Note = {
    id: "paper-note-1", paperId: "paper-1", parentNoteId: null, title: "阅读判断", contentMd: "需要复核样本量。", noteType: "note", sortOrder: 0,
    createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  const linked: StandaloneNote = {
    id: "standalone-1", title: "跨论文比较", contentMd: "不应进入研究内容板", noteKind: "note", projectId: "project-1", moduleId: null,
    links: [], references: [], positions: [], sortOrder: 0, createdAt: "2026-07-18T00:00:00Z", updatedAt: "2026-07-18T00:00:00Z",
  };
  render(<PaperFocusView title="论文中文标题" info={null} entries={[conclusion, method]} notes={[note]} linkedStandaloneNotes={[linked]} hasPdf={false} onOpenPdf={vi.fn()} onCreateLinkedNote={vi.fn()} onOpenStandaloneNote={vi.fn()} onClearSelection={vi.fn()} onOpenKnowledge={vi.fn()} onOpenNotes={vi.fn()} onOpenRelations={vi.fn()} onOpenProjects={vi.fn()} onOpenSource={vi.fn()} />);

  await userEvent.click(screen.getByRole("button", { name: "研究内容" }));

  expect(screen.getByRole("region", { name: "研究内容观察板" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "结论、条目与论文笔记" })).toBeInTheDocument();
  expect(screen.getByText("实验结果显著。")).toBeInTheDocument();
  expect(screen.getByText("采用对照实验。")).toBeInTheDocument();
  expect(screen.getByText("需要复核样本量。")).toBeInTheDocument();
  expect(screen.queryByText("跨论文比较")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "关联独立笔记" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "编辑论文笔记" })).toBeInTheDocument();
});
