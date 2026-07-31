import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

import type { Note, PaperInfo, PaperProjectMembership } from "../../types/knowledge";
import { knowledgeApi } from "./knowledgeApi";
import { workspaceApi } from "../projects/workspaceApi";
import { boardApi } from "../boards/boardApi";
import { MarkdownPreview } from "./MarkdownPreview";
import { PaperDetailDialog } from "./PaperDetailDialog";

vi.mock("./knowledgeApi", () => ({
  knowledgeApi: {
    getPaperInfo: vi.fn(),
    listPaperProjects: vi.fn(),
    listProjectPaperTags: vi.fn(),
    updatePaperProject: vi.fn(),
    listEntries: vi.fn(),
    listNotes: vi.fn(),
    listStandaloneNotes: vi.fn(),
    createEntry: vi.fn(),
    updateEntry: vi.fn(),
    deleteEntry: vi.fn(),
    reorderEntries: vi.fn(),
    promoteEntry: vi.fn(),
    createNote: vi.fn(),
    updateNote: vi.fn(),
    deleteNote: vi.fn(),
  },
}));

vi.mock("../projects/workspaceApi", () => ({
  workspaceApi: { listModules: vi.fn(), getModuleEvidenceBoard: vi.fn() },
}));

vi.mock("../boards/boardApi", () => ({
  boardApi: {
    listBoards: vi.fn(),
    getBoard: vi.fn(),
    deliverSource: vi.fn(),
  },
}));

vi.mock("../library/syncApi", () => ({
  syncApi: { refreshPaper: vi.fn(() => new Promise(() => {})) },
}));

const note: Note = {
  id: "note-1",
  paperId: "paper-1",
  parentNoteId: null,
  title: "研究笔记",
  contentMd: "旧内容",
  noteType: "markdown",
  sortOrder: 0,
  createdAt: "2026-07-15T00:00:00Z",
  updatedAt: "2026-07-15T00:00:00Z",
};

const info: PaperInfo = {
  id: "paper-1",
  itemType: "journalArticle",
  title: "测试文献",
  shortTitle: "",
  creatorsDisplay: "作者甲",
  year: 2026,
  publicationTitle: "测试期刊",
  impactFactorValue: "5.2",
  impactFactorYear: "2025",
  journalQuartile: "Q1",
  extraRaw: "IF: 5.2\nJCR: Q1",
  journalMetricRaw: "IF: 5.2\nJCR: Q1",
  doi: "10.1000/test",
  url: "https://example.test",
  abstractNote: "摘要",
  zoteroItemKey: "ZOTERO01",
  collectionsJson: "[]",
  tagsJson: "[]",
  zoteroDateModified: "2026-07-15T00:00:00Z",
  refreshedAt: "2026-07-15T00:00:00Z",
  sourceState: "available",
  attachments: [],
  zoteroNotes: [{
    id: "zotero-note-1",
    zoteroNoteKey: "READONLY1",
    htmlRaw: "<p>Zotero 原文</p>",
    plainText: "Zotero 原文",
    refreshedAt: "2026-07-15T00:00:00Z",
  }],
};

beforeEach(() => {
  vi.mocked(knowledgeApi.getPaperInfo).mockResolvedValue(info);
  vi.mocked(knowledgeApi.listEntries).mockResolvedValue([]);
  vi.mocked(knowledgeApi.listNotes).mockResolvedValue([note]);
  vi.mocked(knowledgeApi.listStandaloneNotes).mockResolvedValue([]);
  vi.mocked(knowledgeApi.listPaperProjects).mockResolvedValue([]);
  vi.mocked(knowledgeApi.listProjectPaperTags).mockResolvedValue([]);
  vi.mocked(workspaceApi.listModules).mockResolvedValue([]);
  vi.mocked(workspaceApi.getModuleEvidenceBoard).mockImplementation(async (moduleId) => ({ moduleId, lanes: [], assignments: [], noteAssignments: [] }));
  vi.mocked(boardApi.listBoards).mockResolvedValue([{ id: "board-1", projectId: "project-1", moduleId: null, name: "论证板", description: "", templateType: "blank", itemCount: 0, updatedAt: "now" }]);
  vi.mocked(boardApi.getBoard).mockResolvedValue({ id: "board-1", projectId: "project-1", moduleId: null, name: "论证板", description: "", templateType: "blank", panX: 0, panY: 0, zoom: 1, items: [], edges: [], updatedAt: "now" });
  vi.mocked(boardApi.deliverSource).mockResolvedValue({ id: "board-1", projectId: "project-1", moduleId: null, name: "论证板", description: "", templateType: "blank", panX: 0, panY: 0, zoom: 1, items: [], edges: [], updatedAt: "now" });
  vi.mocked(knowledgeApi.updateNote).mockImplementation(async (_id, parentNoteId, title, contentMd) => ({
    ...note,
    parentNoteId,
    title,
    contentMd,
    updatedAt: "2026-07-15T00:00:01Z",
  }));
});

test("renders Markdown and basic math without enabling raw HTML", () => {
  const { container } = render(<MarkdownPreview>{"**结论**：$E=mc^2$"}</MarkdownPreview>);

  expect(screen.getByText("结论").tagName).toBe("STRONG");
  expect(container.querySelector(".katex")).toBeInTheDocument();
});

test("shows raw Extra and final values in the read-only field mapping test", async () => {
  render(<PaperDetailDialog paperId="paper-1" currentProjectId="project-1" initialTab="info" onClose={vi.fn()} onGraphChanged={vi.fn()} onNavigateRelation={vi.fn()} onCreateLinkedNote={vi.fn()} onOpenStandaloneNote={vi.fn()} />);
  await screen.findByRole("heading", { name: "测试文献" });
  fireEvent.click(screen.getByText("字段映射测试（只读）"));
  expect(screen.getAllByText("IF: 5.2", { exact: false }).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText("5.2", { selector: "dd" })).toBeInTheDocument();
  expect(screen.getByText("Q1", { selector: "dd" })).toBeInTheDocument();
});

test("autosaves local notes after 600 ms and keeps Zotero notes read-only", async () => {
  render(<PaperDetailDialog paperId="paper-1" currentProjectId="project-1" initialTab="notes" onClose={vi.fn()} onGraphChanged={vi.fn()} onNavigateRelation={vi.fn()} onCreateLinkedNote={vi.fn()} onOpenStandaloneNote={vi.fn()} />);

  await screen.findByRole("heading", { name: "测试文献" });
  const editor = await screen.findByPlaceholderText("Markdown；公式示例：$E=mc^2$");
  fireEvent.change(editor, { target: { value: "自动保存的新内容" } });

  await waitFor(() => expect(knowledgeApi.updateNote).toHaveBeenCalledWith(
    "note-1",
    null,
    "研究笔记",
    "自动保存的新内容",
  ), { timeout: 1500 });

  expect(screen.getByText("Zotero · READONLY1")).toBeInTheDocument();
  expect(screen.getAllByRole("textbox")).toHaveLength(2);
});

test("opens the exact knowledge entry requested by a search result", async () => {
  vi.mocked(knowledgeApi.listEntries).mockResolvedValue([{
    id: "knowledge-1",
    paperId: "paper-1",
    entryType: "conclusion",
    title: "定位结论",
    contentMd: "搜索命中的具体正文",
    sortOrder: 0,
    isPromoted: false,
    source: null,
    createdAt: "2026-07-15T00:00:00Z",
    updatedAt: "2026-07-15T00:00:00Z",
  }]);

  render(
    <PaperDetailDialog
      paperId="paper-1"
      currentProjectId="project-1"
      initialTab="knowledge"
      focusEntityId="knowledge-1"
      onClose={vi.fn()}
      onGraphChanged={vi.fn()}
      onNavigateRelation={vi.fn()}
      onCreateLinkedNote={vi.fn()}
      onOpenStandaloneNote={vi.fn()}
    />,
  );

  expect(await screen.findByDisplayValue("搜索命中的具体正文")).toBeInTheDocument();
  expect(screen.getByDisplayValue("定位结论")).toBeInTheDocument();
});

test("lists every project membership and edits only the current project", async () => {
  const memberships: PaperProjectMembership[] = [
    { projectId: "project-1", projectName: "当前项目", projectStatus: "active", importance: 3, projectRole: "supporting", tags: [], moduleIds: [], moduleNames: [], modules: [] },
    { projectId: "project-2", projectName: "其他项目", projectStatus: "active", importance: 2, projectRole: "review", tags: ["综述"], moduleIds: [], moduleNames: [], modules: [] },
  ];
  vi.mocked(knowledgeApi.listPaperProjects).mockResolvedValue(memberships);
  vi.mocked(knowledgeApi.updatePaperProject).mockResolvedValue([{ ...memberships[0]!, importance: 5 }, memberships[1]!]);
  vi.mocked(workspaceApi.listModules).mockResolvedValue([{
    id: "module-1", projectId: "project-1", parentId: null, name: "方法模块",
    description: "", colorKey: "sage", sortOrder: 0, createdAt: "now", updatedAt: "now",
  }]);
  render(<PaperDetailDialog paperId="paper-1" currentProjectId="project-1" initialTab="projects" onClose={vi.fn()} onGraphChanged={vi.fn()} onNavigateRelation={vi.fn()} onCreateLinkedNote={vi.fn()} onOpenStandaloneNote={vi.fn()} />);
  await screen.findByRole("heading", { name: "测试文献" });
  expect(await screen.findByText("当前项目", { selector: "strong" })).toBeInTheDocument();
  expect(screen.getByText("其他项目", { selector: "strong" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "编辑归属" }));
  const importance = screen.getByLabelText("项目重要度");
  fireEvent.change(importance, { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "保存归属" }));
  await waitFor(() => expect(knowledgeApi.updatePaperProject).toHaveBeenCalledWith({
    paperId: "paper-1", projectId: "project-1", importance: 5,
    tags: [], modules: [],
  }));
});

test("sends a knowledge entry to a selected research board as a live source card", async () => {
  vi.mocked(knowledgeApi.listEntries).mockResolvedValue([{
    id: "knowledge-send",
    paperId: "paper-1",
    entryType: "conclusion",
    title: "待投递结论",
    contentMd: "结论正文",
    sortOrder: 0,
    isPromoted: false,
    source: null,
    createdAt: "now",
    updatedAt: "now",
  }]);
  render(<PaperDetailDialog paperId="paper-1" currentProjectId="project-1" initialTab="knowledge" onClose={vi.fn()} onGraphChanged={vi.fn()} onNavigateRelation={vi.fn()} onCreateLinkedNote={vi.fn()} onOpenStandaloneNote={vi.fn()} />);
  await screen.findByText("待投递结论");
  fireEvent.click(screen.getByRole("button", { name: "发送到研究板" }));
  const dialog = await screen.findByRole("dialog", { name: "发送到研究板" });
  const submit = within(dialog).getByRole("button", { name: "发送到研究板" });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await waitFor(() => expect(boardApi.deliverSource).toHaveBeenCalledWith(expect.objectContaining({
    boardId: "board-1",
    paperId: "paper-1",
    sourceType: "knowledge",
    sourceId: "knowledge-send",
    targetItemId: null,
  })));
});
