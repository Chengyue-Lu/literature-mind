import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";

import type { StandaloneNote } from "../../types/knowledge";
import type { EvidenceItemInput, EvidenceLane, GraphNode, ModuleEvidenceBoard, Project, ProjectGraph, ResearchModule } from "../../types/workspace";
import { paperDisplayLabel, type TitleLanguage } from "../graph/graphModel";
import { workspaceApi } from "./workspaceApi";

const UNCLASSIFIED = "__unclassified__";
const INITIAL_VISIBLE_ITEMS = 80;

const evidenceItemKey = (itemType: EvidenceItemInput["itemType"], id: string) => `${itemType}:${id}`;

interface EvidenceContextMenu {
  itemType: EvidenceItemInput["itemType"];
  id: string;
  title: string;
  x: number;
  y: number;
  mode: "main" | "move" | "lane" | "importance" | "delete";
}

interface PointerDragState {
  item: EvidenceItemInput;
  key: string;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
}

interface EvidenceBoardProps {
  graph: ProjectGraph;
  modules: ResearchModule[];
  activeModuleId: string;
  board: ModuleEvidenceBoard | null;
  notes: StandaloneNote[];
  titleLanguage: TitleLanguage;
  onModuleChange: (moduleId: string) => void;
  onOpenPaper: (paper: GraphNode) => void;
  onOpenNote: (noteId: string) => void;
  onShowGraph: () => void;
  onAddPaper: () => void;
  onBoardChanged: () => Promise<void>;
}

export function EvidenceBoard({ graph, modules, activeModuleId, board, notes, titleLanguage, onModuleChange, onOpenPaper, onOpenNote, onShowGraph, onAddPaper, onBoardChanged }: EvidenceBoardProps) {
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [newLaneTitle, setNewLaneTitle] = useState("");
  const [addingLane, setAddingLane] = useState(false);
  const [batchLaneId, setBatchLaneId] = useState(UNCLASSIFIED);
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragTargetLaneKey, setDragTargetLaneKey] = useState<string | null>(null);
  const pointerDragRef = useRef<PointerDragState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [contextMenu, setContextMenu] = useState<EvidenceContextMenu | null>(null);
  const [availableProjects, setAvailableProjects] = useState<Project[]>([]);
  const [targetProjectId, setTargetProjectId] = useState("");
  const [targetModules, setTargetModules] = useState<ResearchModule[]>([]);
  const [targetModuleId, setTargetModuleId] = useState("");
  const module = modules.find((item) => item.id === activeModuleId);
  const papers = useMemo(
    () => graph.nodes.filter((node) => node.nodeType === "paper" && node.moduleIds.includes(activeModuleId)),
    [activeModuleId, graph.nodes],
  );
  const scopedNotes = notes.filter((note) => note.projectId === graph.projectId && note.moduleId === activeModuleId);
  const laneByPaper = useMemo(
    () => new Map((board?.assignments ?? []).map((assignment) => [assignment.paperId, assignment.laneId])),
    [board?.assignments],
  );
  const laneByNote = useMemo(
    () => new Map((board?.noteAssignments ?? []).map((assignment) => [assignment.noteId, assignment.laneId])),
    [board?.noteAssignments],
  );

  useEffect(() => {
    setBatchMode(false);
    setSelectedIds(new Set());
    setAddingLane(false);
    setNewLaneTitle("");
    setVisibleCounts({});
    setDraggingKey(null);
    setDragTargetLaneKey(null);
    pointerDragRef.current = null;
    setContextMenu(null);
  }, [activeModuleId]);

  useEffect(() => {
    const close = () => setContextMenu(null);
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("click", close); window.removeEventListener("keydown", onKeyDown); };
  }, []);

  const run = async (operation: () => Promise<unknown>, clearSelection = false) => {
    setBusy(true);
    setError("");
    try {
      await operation();
      await onBoardChanged();
      if (clearSelection) setSelectedIds(new Set());
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const assignLane = (items: EvidenceItemInput[], laneId: string | null, clearSelection = false) => run(
    () => workspaceApi.assignEvidenceItemsBatch(graph.projectId, activeModuleId, items, laneId),
    clearSelection,
  );

  const toggleSelection = (key: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const createLane = () => {
    const title = newLaneTitle.trim();
    if (!title) return;
    void run(async () => {
      await workspaceApi.createEvidenceLane(activeModuleId, title);
      setNewLaneTitle("");
      setAddingLane(false);
    });
  };

  const renameLane = (lane: EvidenceLane) => {
    const title = window.prompt("修改分栏名称", lane.title)?.trim();
    if (!title || title === lane.title) return;
    void run(() => workspaceApi.updateEvidenceLane(lane.id, title, lane.description));
  };

  const deleteLane = (lane: EvidenceLane) => {
    if (!window.confirm(`删除分栏“${lane.title}”？其中的文献与独立笔记会回到未分类，不会删除内容。`)) return;
    void run(() => workspaceApi.deleteEvidenceLane(lane.id));
  };

  const moveLane = (lane: EvidenceLane, delta: -1 | 1) => {
    if (!board) return;
    const index = board.lanes.findIndex((candidate) => candidate.id === lane.id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= board.lanes.length) return;
    const next = [...board.lanes];
    const currentLane = next[index];
    const targetLane = next[target];
    if (!currentLane || !targetLane) return;
    next[index] = targetLane;
    next[target] = currentLane;
    void run(() => workspaceApi.reorderEvidenceLanes(activeModuleId, next.map((candidate) => candidate.id)));
  };

  const laneKeyAtPoint = (x: number, y: number): string | undefined => {
    const target = document.elementFromPoint?.(x, y)?.closest<HTMLElement>("[data-evidence-lane-key]");
    return target?.dataset.evidenceLaneKey;
  };

  const startPointerDrag = (event: ReactPointerEvent<HTMLElement>, item: EvidenceItemInput) => {
    if (batchMode || busy || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointerDragRef.current = {
      item,
      key: evidenceItemKey(item.itemType, item.id),
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  };

  const movePointerDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) >= 5) {
      drag.active = true;
      setDraggingKey(drag.key);
    }
    if (drag.active) setDragTargetLaneKey(laneKeyAtPoint(event.clientX, event.clientY) ?? null);
  };

  const finishPointerDrag = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    const drag = pointerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture?.(event.pointerId);
    const laneKey = cancelled ? undefined : laneKeyAtPoint(event.clientX, event.clientY);
    pointerDragRef.current = null;
    setDraggingKey(null);
    setDragTargetLaneKey(null);
    if (!drag.active || laneKey === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    void assignLane([drag.item], laneKey === UNCLASSIFIED ? null : laneKey);
  };

  const openContextMenu = (event: ReactMouseEvent, itemType: EvidenceItemInput["itemType"], id: string, title: string) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      itemType,
      id,
      title,
      x: Math.min(event.clientX, window.innerWidth - 270),
      y: Math.min(event.clientY, window.innerHeight - 330),
      mode: "main",
    });
  };

  const startMove = async () => {
    if (!contextMenu || contextMenu.itemType !== "paper") return;
    setContextMenu({ ...contextMenu, mode: "move" });
    setTargetProjectId(graph.projectId);
    setTargetModules(modules);
    setTargetModuleId("");
    if (!availableProjects.length) {
      try { setAvailableProjects(await workspaceApi.listProjects()); } catch (reason) { setError(String(reason)); }
    }
  };

  const chooseTargetProject = async (projectId: string) => {
    setTargetProjectId(projectId);
    setTargetModuleId("");
    try {
      setTargetModules(projectId === graph.projectId ? modules : await workspaceApi.listModules(projectId));
    } catch (reason) {
      setError(String(reason));
    }
  };

  const runContextAction = (operation: () => Promise<unknown>) => {
    setContextMenu(null);
    void run(operation);
  };

  const permanentlyDeletePaper = async (paperId: string, title: string) => {
    setBusy(true);
    setError("");
    try {
      const impact = await workspaceApi.getPaperDeletionImpact(paperId);
      const confirmation = window.prompt(
        `将从 LiteratureMind 永久删除“${title}”。\n涉及 ${impact.projectCount} 个项目、${impact.moduleCount} 个模块、${impact.noteCount} 条论文笔记、${impact.knowledgeCount} 条知识条目、${impact.relationCount} 条关系和 ${impact.boardItemCount} 个研究板条目。\n不会删除 Zotero 原文和附件。请输入“永久删除”继续。`,
      );
      if (confirmation !== "永久删除") return;
      await workspaceApi.deletePaperPermanently(paperId);
      await onBoardChanged();
      setContextMenu(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const selected = [...selectedIds].map((key) => {
    const separator = key.indexOf(":");
    return { itemType: key.slice(0, separator) as EvidenceItemInput["itemType"], id: key.slice(separator + 1) };
  });
  const renderLane = (lane: EvidenceLane | null, index: number) => {
    const laneKey = lane?.id ?? UNCLASSIFIED;
    const lanePapers = papers.filter((paper) => (laneByPaper.get(paper.refId) ?? null) === (lane?.id ?? null));
    const laneNotes = scopedNotes.filter((note) => (laneByNote.get(note.id) ?? null) === (lane?.id ?? null));
    const visibleCount = visibleCounts[laneKey] ?? INITIAL_VISIBLE_ITEMS;
    const visiblePapers = lanePapers.slice(0, visibleCount);
    const visibleNotes = laneNotes.slice(0, Math.max(0, visibleCount - visiblePapers.length));
    const remainingCount = lanePapers.length + laneNotes.length - visiblePapers.length - visibleNotes.length;
    return (
      <section
        className={`formal-evidence-lane${lane ? "" : " is-unclassified"}${dragTargetLaneKey === laneKey ? " is-drag-target" : ""}`}
        key={laneKey}
        data-evidence-lane-key={laneKey}
      >
        <header>
          <span>{lane ? String(index + 1).padStart(2, "0") : "00"}</span>
          <h2>{lane?.title ?? "未分类"}</h2>
          <small>{lanePapers.length + laneNotes.length}</small>
          {lane ? (
            <div className="evidence-lane-tools">
              <button type="button" title="前移" disabled={busy || index === 0} onClick={() => moveLane(lane, -1)}>←</button>
              <button type="button" title="后移" disabled={busy || index === (board?.lanes.length ?? 0) - 1} onClick={() => moveLane(lane, 1)}>→</button>
              <button type="button" title="重命名" disabled={busy} onClick={() => renameLane(lane)}>改</button>
              <button type="button" title="删除分栏" disabled={busy} onClick={() => deleteLane(lane)}>×</button>
            </div>
          ) : null}
        </header>
        <p>{lane?.description || (lane ? "由当前模块自行定义的研究角色。" : "允许暂时或长期无法归类的文献；独立笔记也在这里集中显示。")}</p>
        <div>
          {visiblePapers.map((paper) => (
            <article
              className={`evidence-paper-card${selectedIds.has(evidenceItemKey("paper", paper.refId)) ? " is-selected" : ""}${draggingKey === evidenceItemKey("paper", paper.refId) ? " is-dragging" : ""}`}
              key={paper.refId}
              onContextMenu={(event) => openContextMenu(event, "paper", paper.refId, paper.title)}
            >
              <span
                className="evidence-drag-handle"
                role="button"
                tabIndex={batchMode || busy ? -1 : 0}
                aria-disabled={batchMode || busy}
                aria-label={`拖动“${paper.title}”调整分栏`}
                title={batchMode ? "退出批量编辑后可拖动" : "拖动调整分栏"}
                onPointerDown={(event) => startPointerDrag(event, { itemType: "paper", id: paper.refId })}
                onPointerMove={movePointerDrag}
                onPointerUp={finishPointerDrag}
                onPointerCancel={(event) => finishPointerDrag(event, true)}
              ><i /><i /><i /><i /><i /><i /></span>
              <button
                className="evidence-card-content"
                type="button"
                aria-pressed={batchMode ? selectedIds.has(evidenceItemKey("paper", paper.refId)) : undefined}
                onClick={() => batchMode ? toggleSelection(evidenceItemKey("paper", paper.refId)) : onOpenPaper(paper)}
              >
                <span>{batchMode ? (selectedIds.has(evidenceItemKey("paper", paper.refId)) ? "✓ 已选择" : "○ 选择") : `PAPER · 重要度 ${paper.importance ?? 3}`}</span>
                <strong>{paperDisplayLabel(paper, titleLanguage).split("\n").slice(1).join(" ") || paper.title}</strong>
                <small>{paper.label.split("\n")[0]}{paper.hasPdf ? " · PDF" : ""}</small>
              </button>
            </article>
          ))}
          {visibleNotes.map((note) => {
            const key = evidenceItemKey("note", note.id);
            return <article className={`evidence-paper-card is-note${selectedIds.has(key) ? " is-selected" : ""}${draggingKey === key ? " is-dragging" : ""}`} key={note.id} onContextMenu={(event) => openContextMenu(event, "note", note.id, note.title)}>
              <span className="evidence-drag-handle" role="button" tabIndex={batchMode || busy ? -1 : 0} aria-disabled={batchMode || busy} aria-label={`拖动“${note.title}”调整分栏`} title={batchMode ? "退出批量编辑后可拖动" : "拖动调整分栏"} onPointerDown={(event) => startPointerDrag(event, { itemType: "note", id: note.id })} onPointerMove={movePointerDrag} onPointerUp={finishPointerDrag} onPointerCancel={(event) => finishPointerDrag(event, true)}><i /><i /><i /><i /><i /><i /></span>
              <button className="evidence-card-content" type="button" aria-pressed={batchMode ? selectedIds.has(key) : undefined} onClick={() => batchMode ? toggleSelection(key) : onOpenNote(note.id)}><span>{batchMode ? (selectedIds.has(key) ? "✓ 已选择" : "○ 选择") : "INDEPENDENT NOTE"}</span><strong>{note.title}</strong><small>{note.contentMd.replace(/[#>*_`~\[\]]/g, "").slice(0, 72) || "空笔记"}</small></button>
            </article>;
          })}
          {remainingCount > 0 ? (
            <button className="evidence-show-more" type="button" onClick={() => setVisibleCounts((current) => ({ ...current, [laneKey]: visibleCount + INITIAL_VISIBLE_ITEMS }))}>
              再显示 {Math.min(INITIAL_VISIBLE_ITEMS, remainingCount)} 条
            </button>
          ) : null}
          {!lanePapers.length && !laneNotes.length ? <div className="evidence-lane-empty">拖入文献，或保留空分栏</div> : null}
        </div>
      </section>
    );
  };

  return (
    <section className="evidence-board-view">
      <header className="workspace-page-heading">
        <div><span className="eyebrow">Level 02 / evidence board</span><h1>{module?.name ?? "选择研究模块"}</h1><p>分栏由当前模块自行定义；文献可拖放归类，也可以长期保留在未分类区域。</p></div>
        <div className="heading-actions"><select aria-label="选择模块" value={activeModuleId} onChange={(event) => onModuleChange(event.target.value)}>{modules.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button className="secondary" type="button" onClick={onShowGraph}>查看融合图谱</button></div>
      </header>
      {error ? <div className="notice is-error">{error}</div> : null}
      <div className="evidence-actions">
        <span>{papers.length} 篇文献 · {scopedNotes.length} 条独立笔记 · {board?.lanes.length ?? 0} 个自定义分栏</span>
        <div>
          <button className={batchMode ? "is-active" : "secondary"} type="button" onClick={() => { setBatchMode((current) => !current); setSelectedIds(new Set()); }}>批量编辑</button>
          <button className="secondary" type="button" onClick={() => setAddingLane((current) => !current)}>+ 添加分栏</button>
          <button type="button" onClick={onAddPaper}>+ 添加文献</button>
        </div>
      </div>
      {addingLane ? <div className="evidence-lane-creator"><input value={newLaneTitle} maxLength={80} autoFocus placeholder="新分栏名称" onChange={(event) => setNewLaneTitle(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") createLane(); if (event.key === "Escape") setAddingLane(false); }} /><button type="button" disabled={busy || !newLaneTitle.trim()} onClick={createLane}>创建</button><button className="secondary" type="button" onClick={() => setAddingLane(false)}>取消</button></div> : null}
      {batchMode ? (
        <div className="evidence-batch-toolbar">
          <strong>已选 {selectedIds.size} / {papers.length + scopedNotes.length}</strong>
          <button className="secondary" type="button" onClick={() => setSelectedIds(new Set([...papers.map((paper) => evidenceItemKey("paper", paper.refId)), ...scopedNotes.map((note) => evidenceItemKey("note", note.id))]))}>全选</button>
          <button className="secondary" type="button" onClick={() => setSelectedIds(new Set())}>清空</button>
          <label>归类<select value={batchLaneId} onChange={(event) => setBatchLaneId(event.target.value)}><option value={UNCLASSIFIED}>未分类</option>{board?.lanes.map((lane) => <option key={lane.id} value={lane.id}>{lane.title}</option>)}</select></label>
          <button type="button" disabled={busy || !selected.length} onClick={() => void assignLane(selected, batchLaneId === UNCLASSIFIED ? null : batchLaneId, true)}>应用归类</button>
        </div>
      ) : null}
      {board ? <div className="formal-evidence-board">{renderLane(null, -1)}{board.lanes.map((lane, index) => renderLane(lane, index))}</div> : <div className="evidence-board-loading">正在读取模块分栏…</div>}
      {contextMenu ? <div className="evidence-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={(event) => event.stopPropagation()}>
        <header><button type="button" aria-label="返回" disabled={contextMenu.mode === "main"} onClick={() => setContextMenu({ ...contextMenu, mode: "main" })}>‹</button><strong>{contextMenu.title}</strong><button type="button" aria-label="关闭" onClick={() => setContextMenu(null)}>×</button></header>
        {contextMenu.mode === "main" ? <div>
          {contextMenu.itemType === "paper" ? <><button type="button" onClick={() => void startMove()}>移动到…</button><button type="button" onClick={() => setContextMenu({ ...contextMenu, mode: "importance" })}>更改重要度…</button></> : null}
          <button type="button" onClick={() => setContextMenu({ ...contextMenu, mode: "lane" })}>更换分类…</button>
          {contextMenu.itemType === "paper" ? <button className="is-danger" type="button" onClick={() => setContextMenu({ ...contextMenu, mode: "delete" })}>删除…</button> : null}
        </div> : null}
        {contextMenu.mode === "lane" ? <div><button type="button" onClick={() => runContextAction(() => workspaceApi.assignEvidenceItemsBatch(graph.projectId, activeModuleId, [{ itemType: contextMenu.itemType, id: contextMenu.id }], null))}>未分类</button>{board?.lanes.map((lane) => <button type="button" key={lane.id} onClick={() => runContextAction(() => workspaceApi.assignEvidenceItemsBatch(graph.projectId, activeModuleId, [{ itemType: contextMenu.itemType, id: contextMenu.id }], lane.id))}>{lane.title}</button>)}</div> : null}
        {contextMenu.mode === "importance" && contextMenu.itemType === "paper" ? <div className="evidence-context-options"><span>当前项目重要度</span>{[1, 2, 3, 4, 5].map((importance) => <button type="button" key={importance} onClick={() => runContextAction(() => workspaceApi.setPaperImportanceBatch(graph.projectId, activeModuleId, [contextMenu.id], importance))}>{importance}</button>)}</div> : null}
        {contextMenu.mode === "move" && contextMenu.itemType === "paper" ? <div className="evidence-context-form"><label>目标项目<select value={targetProjectId} onChange={(event) => void chooseTargetProject(event.target.value)}>{(availableProjects.length ? availableProjects : [{ id: graph.projectId, name: "当前项目" } as Project]).filter((project) => project.status !== "archived").map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></label><label>目标模块<select value={targetModuleId} onChange={(event) => setTargetModuleId(event.target.value)}><option value="">选择模块</option>{targetModules.filter((module) => module.id !== activeModuleId || targetProjectId !== graph.projectId).map((module) => <option value={module.id} key={module.id}>{module.name}</option>)}</select></label><button type="button" disabled={!targetProjectId || !targetModuleId || busy} onClick={() => runContextAction(() => workspaceApi.moveEvidencePaper(graph.projectId, activeModuleId, contextMenu.id, targetProjectId, targetModuleId))}>确认移动</button><small>目标分栏默认为“未分类”。</small></div> : null}
        {contextMenu.mode === "delete" && contextMenu.itemType === "paper" ? <div><button type="button" onClick={() => { if (window.confirm("从当前模块移除？文献仍会保留在当前项目中。")) runContextAction(() => workspaceApi.removePapersFromModuleBatch(graph.projectId, activeModuleId, [contextMenu.id])); }}>从当前模块移除</button><button className="is-danger" type="button" onClick={() => void permanentlyDeletePaper(contextMenu.id, contextMenu.title)}>从 LiteratureMind 永久删除</button></div> : null}
      </div> : null}
    </section>
  );
}
