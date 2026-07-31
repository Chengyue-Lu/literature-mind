import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type {
  KnowledgeEntry,
  KnowledgeEntryType,
  Note,
  PaperInfo,
  PaperProjectMembership,
  StandaloneNote,
} from "../../types/knowledge";
import type { ResearchBoard, ResearchBoardSourceType, ResearchBoardSummary } from "../../types/board";
import type { RebindCandidate } from "../../types/sync";
import type { EvidenceLane, ResearchModule } from "../../types/workspace";
import { libraryApi } from "../library/libraryApi";
import { PaperFocusView } from "../graph/PaperFocusView";
import { syncApi } from "../library/syncApi";
import { RelationsPanel } from "../relations/RelationsPanel";
import { workspaceApi } from "../projects/workspaceApi";
import { toErrorMessage } from "../zotero/probeApi";
import { boardApi } from "../boards/boardApi";
import { knowledgeApi } from "./knowledgeApi";
import { MarkdownPreview } from "./MarkdownPreview";

export type DetailTab = "overview" | "info" | "knowledge" | "notes" | "relations" | "projects";
type Flush = () => Promise<void>;
interface BoardDeliveryTarget {
  sourceType: ResearchBoardSourceType;
  sourceId: string;
  title: string;
  bodyMd: string;
}

const ENTRY_LABELS: Record<KnowledgeEntryType, string> = {
  conclusion: "结论",
  reference_idea: "参考思想",
  method: "方法",
  data: "数据/参数",
  limitation: "局限",
  question: "问题",
};

interface PaperDetailDialogProps {
  paperId: string;
  currentProjectId: string | null;
  initialTab?: DetailTab;
  focusEntityId?: string;
  initialRelationTargetId?: string;
  refreshRevision?: number;
  onClose: () => void;
  onGraphChanged: () => Promise<void>;
  onNavigateRelation: (paperId: string, external: boolean) => Promise<void>;
  displayTitle?: string;
  onCreateLinkedNote: () => void;
  onOpenStandaloneNote: (noteId: string) => void;
}

export function PaperDetailDialog({ paperId, currentProjectId, initialTab = "overview", focusEntityId, initialRelationTargetId, refreshRevision = 0, onClose, onGraphChanged, onNavigateRelation, displayTitle, onCreateLinkedNote, onOpenStandaloneNote }: PaperDetailDialogProps) {
  const [info, setInfo] = useState<PaperInfo | null>(null);
  const [entries, setEntries] = useState<KnowledgeEntry[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [standaloneNotes, setStandaloneNotes] = useState<StandaloneNote[]>([]);
  const [tab, setTab] = useState<DetailTab>(initialTab);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [boardDelivery, setBoardDelivery] = useState<BoardDeliveryTarget | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState("");
  const flushRef = useRef<Flush>(async () => {});
  const backgroundCheckedPaper = useRef<string | null>(null);

  const reloadEntries = useCallback(async () => setEntries(await knowledgeApi.listEntries(paperId)), [paperId]);
  const reloadNotes = useCallback(async () => setNotes(await knowledgeApi.listNotes(paperId)), [paperId]);
  const reloadAll = useCallback(async () => {
    const [loadedInfo, loadedEntries, loadedNotes, loadedStandaloneNotes] = await Promise.all([
      knowledgeApi.getPaperInfo(paperId),
      knowledgeApi.listEntries(paperId),
      knowledgeApi.listNotes(paperId),
      knowledgeApi.listStandaloneNotes(),
    ]);
    setInfo(loadedInfo);
    setEntries(loadedEntries);
    setNotes(loadedNotes);
    setStandaloneNotes(loadedStandaloneNotes);
  }, [paperId]);

  useEffect(() => {
    setLoading(true);
    reloadAll()
      .catch((reason: unknown) => setError(toErrorMessage(reason)))
      .finally(() => setLoading(false));
  }, [refreshRevision, reloadAll]);

  useEffect(() => {
    if (backgroundCheckedPaper.current === paperId) return;
    backgroundCheckedPaper.current = paperId;
    const timer = window.setTimeout(() => {
      void syncApi.refreshPaper(paperId)
        .then(async () => {
          await reloadAll();
          await onGraphChanged();
        })
        .catch(() => {
          // Zotero may be offline; local detail loading and editing stay available.
        });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [onGraphChanged, paperId, reloadAll]);

  const closeSafely = async () => {
    try {
      await flushRef.current();
      onClose();
    } catch (reason) {
      setError(toErrorMessage(reason));
    }
  };

  const switchTab = async (next: DetailTab) => {
    if (tab === "notes") await flushRef.current();
    setTab(next);
  };

  const linkedStandaloneNotes = standaloneNotes.filter((note) => note.links.some((link) => link.targetType === "paper" && link.targetRefId === paperId));
  const openPdf = async () => {
    const pdf = info?.attachments.find((attachment) => attachment.contentType === "application/pdf" && attachment.localPathAvailable);
    if (!pdf) { setError("该文献没有可用的本地 PDF 路径"); return; }
    try { await libraryApi.openAttachment(pdf.id); } catch (reason) { setError(toErrorMessage(reason)); }
  };

  return (
      <section className="paper-workbench-formal" aria-label="论文工作台">
        <header className="paper-workbench-navigation">
          <div className="paper-workbench-title">
            <button className="secondary" type="button" onClick={() => void closeSafely()}>← 返回上一级</button>
            <div><span className="eyebrow">Paper workbench</span><h1>{displayTitle || info?.title || "正在读取论文…"}</h1></div>
          </div>
          <nav className="detail-tabs" aria-label="论文工作台栏目">
          {(["overview", "knowledge", "notes", "relations", "projects", "info"] as DetailTab[]).map((item) => (
            <button className={tab === item ? "is-active" : ""} type="button" key={item} onClick={() => void switchTab(item)}>
              {{ overview: "阅读概览", info: "来源与附件", knowledge: "关键条目", notes: "论文笔记", relations: "局部关系", projects: "项目归属" }[item]}
            </button>
          ))}
          </nav>
        </header>
        {error ? <div className="notice is-error">{error}</div> : null}
        <div className="paper-workbench-body">
          {loading ? <div className="detail-empty">正在读取本地数据库…</div> : null}
          {!loading && info && tab === "overview" ? (
            <PaperFocusView
              title={displayTitle || info.title}
              info={info}
              entries={entries}
              notes={notes}
              linkedStandaloneNotes={linkedStandaloneNotes}
              hasPdf={info.attachments.some((attachment) => attachment.contentType === "application/pdf" && attachment.localPathAvailable)}
              onOpenPdf={() => void openPdf()}
              onCreateLinkedNote={onCreateLinkedNote}
              onOpenStandaloneNote={onOpenStandaloneNote}
              onClearSelection={() => {}}
              onOpenKnowledge={() => void switchTab("knowledge")}
              onOpenNotes={() => void switchTab("notes")}
              onOpenRelations={() => void switchTab("relations")}
              onOpenProjects={() => void switchTab("projects")}
              onOpenSource={() => void switchTab("info")}
            />
          ) : null}
          {!loading && info && tab === "info" ? (
            <InfoPanel
              paperId={paperId}
              info={info}
              reload={reloadAll}
              onGraphChanged={onGraphChanged}
              onError={setError}
            />
          ) : null}
          {!loading && tab === "knowledge" ? (
            <KnowledgePanel
              paperId={paperId}
              entries={entries}
              focusedEntryId={focusEntityId}
              reload={reloadEntries}
              onGraphChanged={onGraphChanged}
              onError={setError}
              onSendToBoard={currentProjectId ? (entry) => setBoardDelivery({
                sourceType: "knowledge",
                sourceId: entry.id,
                title: entry.title || entry.contentMd.slice(0, 40) || "关键条目",
                bodyMd: entry.contentMd,
              }) : undefined}
            />
          ) : null}
          {!loading && info && tab === "notes" ? (
            <NotesPanel
              paperId={paperId}
              notes={notes}
              focusedEntityId={focusEntityId}
              zoteroNotes={info.zoteroNotes}
              reload={reloadNotes}
              registerFlush={(flush) => { flushRef.current = flush; }}
              onError={setError}
              onSendToBoard={currentProjectId ? (note) => setBoardDelivery({
                sourceType: "paper_note",
                sourceId: note.id,
                title: note.title || "论文笔记",
                bodyMd: note.contentMd,
              }) : undefined}
            />
          ) : null}
          {!loading && tab === "relations" ? (
            <RelationsPanel
              paperId={paperId}
              projectId={currentProjectId}
              focusedRelationId={focusEntityId}
              initialTargetId={initialRelationTargetId}
              onGraphChanged={onGraphChanged}
              onNavigate={onNavigateRelation}
              onError={setError}
            />
          ) : null}
          {!loading && tab === "projects" ? (
            <ProjectsPanel
              paperId={paperId}
              currentProjectId={currentProjectId}
              onGraphChanged={onGraphChanged}
              onError={setError}
            />
          ) : null}
        </div>
        {deliveryStatus ? <div className="paper-board-delivery-status">{deliveryStatus}</div> : null}
        {boardDelivery && currentProjectId ? (
          <ResearchBoardDeliveryDialog
            projectId={currentProjectId}
            paperId={paperId}
            target={boardDelivery}
            onClose={() => setBoardDelivery(null)}
            onDelivered={(boardName) => {
              setBoardDelivery(null);
              setDeliveryStatus(`已发送到研究板“${boardName}”`);
              window.setTimeout(() => setDeliveryStatus(""), 2600);
            }}
            onError={setError}
          />
        ) : null}
      </section>
  );
}

function InfoPanel({ paperId, info, reload, onGraphChanged, onError }: {
  paperId: string;
  info: PaperInfo;
  reload: () => Promise<void>;
  onGraphChanged: () => Promise<void>;
  onError: (error: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [candidates, setCandidates] = useState<RebindCandidate[]>([]);
  const parseList = (raw: string) => {
    try { return JSON.parse(raw) as string[]; } catch { return []; }
  };
  const refresh = async () => {
    setBusy(true);
    setMessage("");
    try {
      const result = await syncApi.refreshPaper(paperId);
      setMessage(result.message);
      await Promise.all([reload(), onGraphChanged()]);
    } catch (reason) {
      onError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };
  const findCandidates = async () => {
    setBusy(true);
    try {
      setCandidates(await syncApi.findRebindCandidates(paperId));
    } catch (reason) {
      onError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };
  const rebind = async (candidate: RebindCandidate) => {
    if (!window.confirm(`确认把本地文献重新绑定到 Zotero 条目“${candidate.title}”（${candidate.itemKey}）？本地知识数据会保留。`)) return;
    setBusy(true);
    try {
      const result = await syncApi.rebindPaper(paperId, candidate.itemKey);
      setMessage(result.message);
      setCandidates([]);
      await Promise.all([reload(), onGraphChanged()]);
    } catch (reason) {
      onError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="info-panel">
      {info.sourceState === "missing" ? (
        <div className="notice is-error">
          Zotero 中已找不到原条目。本地关键条目、笔记、关系和图位置均已保留；只有你确认后才会重新绑定。
        </div>
      ) : null}
      <div className="button-row">
        <button type="button" disabled={busy} onClick={() => void refresh()}>
          {busy ? "处理中…" : "刷新 Zotero 元数据"}
        </button>
        {info.sourceState === "missing" ? (
          <button className="secondary" type="button" disabled={busy} onClick={() => void findCandidates()}>
            查找重新绑定候选
          </button>
        ) : null}
      </div>
      {message ? <div className="notice is-success">{message}</div> : null}
      {candidates.length ? (
        <div className="rebind-candidates">
          <h3>手动重新绑定候选</h3>
          {candidates.map((candidate) => (
            <article key={candidate.itemKey}>
              <strong>{candidate.title || "（无标题）"}</strong>
              <span>{[candidate.creators, candidate.year, candidate.doi].filter(Boolean).join(" · ")}</span>
              <small>{candidate.matchReasons.join("；") || "请人工核对标题和作者"}</small>
              <button type="button" disabled={busy} onClick={() => void rebind(candidate)}>绑定此项</button>
            </article>
          ))}
        </div>
      ) : null}
      <dl>
        <dt>标题</dt><dd>{info.title}</dd>
        <dt>作者</dt><dd>{info.creatorsDisplay || "—"}</dd>
        <dt>年份 / 期刊</dt><dd>{[info.year, info.publicationTitle].filter(Boolean).join(" · ") || "—"}</dd>
        <dt>IF / 分区</dt><dd>{[info.impactFactorValue, info.impactFactorYear, info.journalQuartile].filter(Boolean).join(" · ") || "—"}</dd>
        <dt>DOI</dt><dd>{info.doi || "—"} {info.doi ? <button type="button" onClick={() => void navigator.clipboard.writeText(info.doi)}>复制</button> : null}</dd>
        <dt>URL</dt><dd>{info.url || "—"}</dd>
        <dt>Zotero Key</dt><dd>{info.zoteroItemKey} <button type="button" onClick={() => void navigator.clipboard.writeText(info.zoteroItemKey)}>复制</button></dd>
        <dt>Collection</dt><dd>{parseList(info.collectionsJson).join("；") || "—"}</dd>
        <dt>Tags</dt><dd>{parseList(info.tagsJson).join("；") || "—"}</dd>
        <dt>更新时间</dt><dd>{info.zoteroDateModified ?? "—"} / 本地 {info.refreshedAt}</dd>
        <dt>来源状态</dt><dd>{info.sourceState}</dd>
        <dt>摘要</dt><dd>{info.abstractNote || "—"}</dd>
      </dl>
      <details className="field-mapping-test">
        <summary>字段映射测试（只读）</summary>
        <p>原始 Extra</p>
        <pre>{info.extraRaw || "（空）"}</pre>
        <p>匹配结果</p>
        <dl>
          <dt>影响因子</dt><dd>{info.impactFactorValue || "未匹配"}</dd>
          <dt>影响因子年份</dt><dd>{info.impactFactorYear || "未匹配"}</dd>
          <dt>分区</dt><dd>{info.journalQuartile || "未匹配"}</dd>
          <dt>解析原文</dt><dd>{info.journalMetricRaw || "无匹配行"}</dd>
        </dl>
        <p className="muted">以上匹配结果即最终导入值；解析失败不会阻止文献导入。</p>
      </details>
      <h3>附件</h3>
      {info.attachments.map((attachment) => (
        <button
          className="secondary attachment-row"
          type="button"
          disabled={!attachment.localPathAvailable}
          key={attachment.id}
          onClick={() => void libraryApi.openAttachment(attachment.id).catch((reason) => onError(toErrorMessage(reason)))}
        >
          {attachment.filename || attachment.title} {attachment.isPrimary ? "· PRIMARY" : ""}
        </button>
      ))}
    </div>
  );
}

function ProjectsPanel({ paperId, currentProjectId, onGraphChanged, onError }: {
  paperId: string;
  currentProjectId: string | null;
  onGraphChanged: () => Promise<void>;
  onError: (error: string) => void;
}) {
  const [memberships, setMemberships] = useState<PaperProjectMembership[]>([]);
  const [modules, setModules] = useState<ResearchModule[]>([]);
  const [lanesByModule, setLanesByModule] = useState<Record<string, EvidenceLane[]>>({});
  const [commonTags, setCommonTags] = useState<string[]>([]);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [loadedMemberships, loadedModules] = await Promise.all([
      knowledgeApi.listPaperProjects(paperId),
      currentProjectId ? workspaceApi.listModules(currentProjectId) : Promise.resolve([]),
    ]);
    setMemberships(loadedMemberships);
    setModules(loadedModules);
    if (currentProjectId) {
      const [boards, tags] = await Promise.all([
        Promise.all(loadedModules.map((module) => workspaceApi.getModuleEvidenceBoard(module.id))),
        knowledgeApi.listProjectPaperTags(currentProjectId),
      ]);
      setLanesByModule(Object.fromEntries(boards.map((board) => [board.moduleId, board.lanes])));
      setCommonTags(tags);
    }
  }, [currentProjectId, paperId]);
  useEffect(() => { void load().catch((reason) => onError(toErrorMessage(reason))); }, [load, onError]);

  const patchMembership = (projectId: string, patch: Partial<PaperProjectMembership>) => {
    setMemberships((current) => current.map((membership) =>
      membership.projectId === projectId ? { ...membership, ...patch } : membership));
  };
  const save = async (membership: PaperProjectMembership) => {
    setBusy(true);
    try {
      setMemberships(await knowledgeApi.updatePaperProject({
        paperId,
        projectId: membership.projectId,
        importance: membership.importance,
        tags: membership.tags,
        modules: membership.modules.map((module) => ({ moduleId: module.moduleId, laneId: module.laneId })),
      }));
      setEditingProjectId(null);
      await onGraphChanged();
    } catch (reason) {
      onError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };
  const toggleModule = (membership: PaperProjectMembership, module: ResearchModule, checked: boolean) => {
    patchMembership(membership.projectId, {
      modules: checked
        ? [...membership.modules, { moduleId: module.id, moduleName: module.name, laneId: null, laneName: null }]
        : membership.modules.filter((item) => item.moduleId !== module.id),
      moduleIds: checked ? [...membership.moduleIds, module.id] : membership.moduleIds.filter((id) => id !== module.id),
      moduleNames: checked ? [...membership.moduleNames, module.name] : membership.modules.filter((item) => item.moduleId !== module.id).map((item) => item.moduleName),
    });
  };
  const setModuleLane = (membership: PaperProjectMembership, moduleId: string, laneId: string | null) => {
    const lane = (lanesByModule[moduleId] ?? []).find((item) => item.id === laneId);
    patchMembership(membership.projectId, {
      modules: membership.modules.map((module) => module.moduleId === moduleId
        ? { ...module, laneId, laneName: lane?.title ?? null }
        : module),
    });
  };
  const toggleTag = (membership: PaperProjectMembership, tag: string) => {
    patchMembership(membership.projectId, {
      tags: membership.tags.includes(tag)
        ? membership.tags.filter((value) => value !== tag)
        : [...membership.tags, tag],
    });
  };

  return (
    <div className="paper-projects-panel">
      {memberships.map((membership) => {
        const canEdit = membership.projectId === currentProjectId && membership.projectStatus === "active";
        const editing = editingProjectId === membership.projectId;
        const availableTags = [...new Set([...commonTags, ...membership.tags, "核心", "综述", "方法", "数据", "验证", "比较", "候选"])].slice(0, 20);
        return (
          <article key={membership.projectId} className={canEdit ? "is-current" : ""}>
            <header>
              <div><strong>{membership.projectName}</strong><small>{membership.projectStatus === "active" ? "进行中" : "已归档"}{canEdit ? " · 当前项目" : ""}</small></div>
              {canEdit && !editing ? <button className="secondary" type="button" onClick={() => setEditingProjectId(membership.projectId)}>编辑归属</button> : null}
            </header>
            {editing ? <>
              <label>项目重要度
                <select disabled={busy} value={membership.importance} onChange={(event) => patchMembership(membership.projectId, { importance: Number(event.target.value) })}>
                  {[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value}</option>)}
                </select>
              </label>
              <fieldset className="paper-project-tags" disabled={busy}><legend>项目标签（可选）</legend><div>{availableTags.map((tag) => <button className={membership.tags.includes(tag) ? "is-selected" : ""} type="button" aria-pressed={membership.tags.includes(tag)} key={tag} onClick={() => toggleTag(membership, tag)}>{tag}</button>)}</div></fieldset>
              <fieldset className="paper-project-module-editor" disabled={busy}>
                <legend>所属模块与分栏</legend>
                {modules.map((module) => {
                  const assignment = membership.modules.find((item) => item.moduleId === module.id);
                  return <div className="paper-project-module-row" key={module.id}>
                    <label><input type="checkbox" checked={Boolean(assignment)} onChange={(event) => toggleModule(membership, module, event.target.checked)} /><span>{module.name}</span></label>
                    {assignment ? <select aria-label={`${module.name}所属分栏`} value={assignment.laneId ?? ""} onChange={(event) => setModuleLane(membership, module.id, event.target.value || null)}><option value="">未分类</option>{(lanesByModule[module.id] ?? []).map((lane) => <option key={lane.id} value={lane.id}>{lane.title}</option>)}</select> : <span className="muted">未加入</span>}
                  </div>;
                })}
                {!modules.length ? <span className="muted">当前项目没有模块，文献位于项目根。</span> : null}
              </fieldset>
              <div className="paper-project-edit-actions"><button type="button" disabled={busy} onClick={() => void save(membership)}>保存归属</button><button className="secondary" type="button" disabled={busy} onClick={() => { setEditingProjectId(null); void load(); }}>取消</button></div>
            </> : <div className="paper-project-membership-summary">
              <dl><div><dt>重要度</dt><dd>{membership.importance}</dd></div><div><dt>项目标签</dt><dd>{membership.tags.length ? membership.tags.join(" · ") : "未设置"}</dd></div></dl>
              <section><h4>模块与分栏</h4>{membership.modules.length ? membership.modules.map((module) => <div className="paper-project-path" key={module.moduleId}><span>{module.moduleName}</span><b>›</b><strong>{module.laneName ?? "未分类"}</strong></div>) : <p className="muted">项目根级 · 尚未归入模块</p>}</section>
            </div>}
          </article>
        );
      })}
      {!memberships.length ? <div className="detail-empty">该文献尚未加入任何项目。</div> : null}
    </div>
  );
}

function KnowledgePanel({ paperId, entries, focusedEntryId, reload, onGraphChanged, onError, onSendToBoard }: {
  paperId: string;
  entries: KnowledgeEntry[];
  focusedEntryId?: string;
  reload: () => Promise<void>;
  onGraphChanged: () => Promise<void>;
  onError: (error: string) => void;
  onSendToBoard?: (entry: KnowledgeEntry) => void;
}) {
  const [editing, setEditing] = useState<KnowledgeEntry | null>(null);
  const [entryType, setEntryType] = useState<KnowledgeEntryType>("conclusion");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const dragId = useRef<string | null>(null);

  const startNew = (type: KnowledgeEntryType) => { setEditing(null); setEntryType(type); setTitle(""); setContent(""); };
  const edit = (entry: KnowledgeEntry) => { setEditing(entry); setEntryType(entry.entryType); setTitle(entry.title); setContent(entry.contentMd); };
  useEffect(() => {
    const entry = entries.find((candidate) => candidate.id === focusedEntryId);
    if (entry) edit(entry);
  }, [entries, focusedEntryId]);
  const save = async () => {
    try {
      if (editing) await knowledgeApi.updateEntry(editing.id, entryType, title, content);
      else await knowledgeApi.createEntry(paperId, entryType, title, content);
      await reload();
      setEditing(null); setTitle(""); setContent("");
    } catch (reason) { onError(toErrorMessage(reason)); }
  };
  const reorder = async (targetId: string) => {
    if (!dragId.current || dragId.current === targetId) return;
    const ids = entries.map((entry) => entry.id);
    const from = ids.indexOf(dragId.current); const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const [moved] = ids.splice(from, 1);
    if (!moved) return;
    ids.splice(to, 0, moved);
    dragId.current = null;
    try { await knowledgeApi.reorderEntries(paperId, ids); await reload(); } catch (reason) { onError(toErrorMessage(reason)); }
  };
  return (
    <div className="knowledge-panel">
      <div className="knowledge-list">
        <div className="knowledge-shortcuts">
          {(Object.keys(ENTRY_LABELS) as KnowledgeEntryType[]).map((type) => <button type="button" key={type} onClick={() => startNew(type)}>+ {ENTRY_LABELS[type]}</button>)}
        </div>
        {entries.map((entry) => (
          <article draggable key={entry.id} onDragStart={() => { dragId.current = entry.id; }} onDragOver={(event) => event.preventDefault()} onDrop={() => void reorder(entry.id)} onContextMenu={(event) => { if (!onSendToBoard) return; event.preventDefault(); onSendToBoard(entry); }}>
            <button type="button" onClick={() => edit(entry)}>
              <span>{ENTRY_LABELS[entry.entryType]} {entry.isPromoted ? "· 已提升" : ""}</span>
              <strong>{entry.title || entry.contentMd.slice(0, 40)}</strong>
            </button>
            <div>
              {entry.source?.sourceKind === "zotero_pdf" ? (
                <button
                  type="button"
                  title="在 Zotero 阅读器中打开这段内容的来源"
                  onClick={() => void libraryApi.openZoteroLocation(
                    entry.source!.attachmentKey,
                    entry.source!.pageIndex,
                    entry.source!.annotationKey,
                  ).catch((reason) => onError(toErrorMessage(reason)))}
                >
                  在 Zotero 中定位{entry.source.pageLabel ? ` · ${entry.source.pageLabel} 页` : ""}
                </button>
              ) : null}
              {onSendToBoard ? <button type="button" onClick={() => onSendToBoard(entry)}>发送到研究板</button> : null}
              <button type="button" onClick={() => void knowledgeApi.promoteEntry(entry.id, !entry.isPromoted).then(async () => { await reload(); await onGraphChanged(); }).catch((reason) => onError(toErrorMessage(reason)))}>{entry.isPromoted ? "撤销提升" : "提升"}</button>
              <button className="danger" type="button" onClick={() => { if (window.confirm("删除该关键条目？")) void knowledgeApi.deleteEntry(entry.id).then(reload).then(onGraphChanged).catch((reason) => onError(toErrorMessage(reason))); }}>删除</button>
            </div>
          </article>
        ))}
      </div>
      <div className="knowledge-editor">
        <select value={entryType} onChange={(event) => setEntryType(event.target.value as KnowledgeEntryType)}>{(Object.keys(ENTRY_LABELS) as KnowledgeEntryType[]).map((type) => <option value={type} key={type}>{ENTRY_LABELS[type]}</option>)}</select>
        <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="可选短标题" />
        <textarea value={content} onChange={(event) => setContent(event.target.value)} placeholder="Markdown 内容" />
        <button type="button" disabled={!content.trim()} onClick={() => void save()}>保存关键条目</button>
        <MarkdownPreview>{content}</MarkdownPreview>
      </div>
    </div>
  );
}

function NotesPanel({ paperId, notes, focusedEntityId, zoteroNotes, reload, registerFlush, onError, onSendToBoard }: {
  paperId: string;
  notes: Note[];
  focusedEntityId?: string;
  zoteroNotes: PaperInfo["zoteroNotes"];
  reload: () => Promise<void>;
  registerFlush: (flush: Flush) => void;
  onError: (error: string) => void;
  onSendToBoard?: (note: Note) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    notes.some((note) => note.id === focusedEntityId) ? focusedEntityId ?? null : notes[0]?.id ?? null,
  );
  const selected = useMemo(() => notes.find((note) => note.id === selectedId) ?? null, [notes, selectedId]);
  const [title, setTitle] = useState(selected?.title ?? "");
  const [content, setContent] = useState(selected?.contentMd ?? "");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("已保存");

  useEffect(() => { setTitle(selected?.title ?? ""); setContent(selected?.contentMd ?? ""); setDirty(false); }, [selectedId, selected?.updatedAt]);
  const saveNow = useCallback(async () => {
    if (!dirty || !selected) return;
    setStatus("保存中…");
    const saved = await knowledgeApi.updateNote(selected.id, selected.parentNoteId, title, content);
    setDirty(false); setStatus("已保存");
    await reload();
    setSelectedId(saved.id);
  }, [content, dirty, reload, selected, title]);
  useEffect(() => { registerFlush(saveNow); }, [registerFlush, saveNow]);
  useEffect(() => {
    if (!dirty) return;
    setStatus("等待自动保存…");
    const timer = window.setTimeout(() => void saveNow().catch((reason) => onError(toErrorMessage(reason))), 600);
    return () => window.clearTimeout(timer);
  }, [dirty, onError, saveNow]);

  const choose = async (id: string) => { try { await saveNow(); setSelectedId(id); } catch (reason) { onError(toErrorMessage(reason)); } };
  const create = async (parentNoteId: string | null) => {
    try { await saveNow(); const note = await knowledgeApi.createNote(paperId, parentNoteId, "新笔记", ""); await reload(); setSelectedId(note.id); } catch (reason) { onError(toErrorMessage(reason)); }
  };
  const renderTree = (parentId: string | null, depth = 0): ReactNode => notes.filter((note) => note.parentNoteId === parentId).map((note) => (
    <div key={note.id}>
      <button className={selectedId === note.id ? "is-active" : ""} style={{ paddingLeft: 9 + depth * 15 }} type="button" onClick={() => void choose(note.id)}>{note.title}</button>
      {renderTree(note.id, depth + 1)}
    </div>
  ));
  return (
    <div className="notes-panel">
      <aside className="notes-tree">
        <div><button type="button" onClick={() => void create(null)}>+ 根笔记</button><button type="button" disabled={!selected} onClick={() => selected && void create(selected.id)}>+ 子笔记</button></div>
        {renderTree(null)}
        <h4>Zotero 只读笔记</h4>
        {zoteroNotes.map((note) => <details open={note.id === focusedEntityId ? true : undefined} key={note.id}><summary>Zotero · {note.zoteroNoteKey}</summary><p>{note.plainText}</p></details>)}
      </aside>
      <section className="note-editor">
        {selected ? (
          <>
            <div className="note-editor-heading"><span>{status}</span>{onSendToBoard ? <button type="button" onClick={() => onSendToBoard(selected)} onContextMenu={(event) => { event.preventDefault(); onSendToBoard(selected); }}>发送到研究板</button> : null}<button className="danger" type="button" onClick={() => { if (window.confirm("删除该笔记及全部子笔记？")) void knowledgeApi.deleteNote(selected.id).then(async () => { setSelectedId(null); await reload(); }).catch((reason) => onError(toErrorMessage(reason))); }}>删除笔记树</button></div>
            <input value={title} onChange={(event) => { setTitle(event.target.value); setDirty(true); }} />
            <div className="note-editor-columns">
              <textarea value={content} onChange={(event) => { setContent(event.target.value); setDirty(true); }} placeholder="Markdown；公式示例：$E=mc^2$" />
              <MarkdownPreview>{content}</MarkdownPreview>
            </div>
          </>
        ) : <div className="detail-empty">创建或选择一条本地 Markdown 笔记。</div>}
      </section>
    </div>
  );
}

function ResearchBoardDeliveryDialog({ projectId, paperId, target, onClose, onDelivered, onError }: {
  projectId: string;
  paperId: string;
  target: BoardDeliveryTarget;
  onClose: () => void;
  onDelivered: (boardName: string) => void;
  onError: (error: string) => void;
}) {
  const [boards, setBoards] = useState<ResearchBoardSummary[]>([]);
  const [boardId, setBoardId] = useState("");
  const [board, setBoard] = useState<ResearchBoard | null>(null);
  const [targetItemId, setTargetItemId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    void boardApi.listBoards(projectId)
      .then((loaded) => {
        if (!active) return;
        setBoards(loaded);
        setBoardId(loaded[0]?.id ?? "");
      })
      .catch((reason) => onError(toErrorMessage(reason)));
    return () => { active = false; };
  }, [onError, projectId]);

  useEffect(() => {
    if (!boardId) { setBoard(null); return; }
    let active = true;
    void boardApi.getBoard(boardId)
      .then((loaded) => {
        if (!active) return;
        setBoard(loaded);
        const matching = loaded.items.filter((item) => item.itemType === "paper" && item.refId === paperId);
        setTargetItemId((current) => matching.some((item) => item.id === current)
          ? current
          : matching.length === 1 ? matching[0]!.id : "");
      })
      .catch((reason) => onError(toErrorMessage(reason)));
    return () => { active = false; };
  }, [boardId, onError]);

  const paperCards = board?.items.filter((item) => item.itemType === "paper" && item.refId === paperId) ?? [];
  const alreadyDelivered = board?.items.some((item) =>
    item.sources.some((source) => source.sourceType === target.sourceType && source.sourceId === target.sourceId),
  ) ?? false;
  const deliver = async () => {
    if (!board) return;
    setBusy(true);
    try {
      const maxX = board.items.reduce((value, item) => Math.max(value, item.x + item.width), 80);
      const maxY = board.items.reduce((value, item) => Math.max(value, item.y), 80);
      await boardApi.deliverSource({
        boardId: board.id,
        paperId,
        sourceType: target.sourceType,
        sourceId: target.sourceId,
        targetItemId: targetItemId || null,
        x: Math.min(maxX + 40, 3600),
        y: Math.min(maxY, 2600),
      });
      onDelivered(board.name);
    } catch (reason) {
      onError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return <div className="paper-board-delivery-backdrop" role="presentation" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="paper-board-delivery-dialog" role="dialog" aria-modal="true" aria-label="发送到研究板">
      <header><div><span className="eyebrow">Send to research board</span><h2>发送“{target.title}”</h2></div><button className="secondary" type="button" onClick={onClose}>关闭</button></header>
      {!boards.length ? <div className="detail-empty">当前项目还没有研究板，请先在“空间研究板”中创建。</div> : <>
        <article className="paper-board-delivery-preview"><span>{target.sourceType === "knowledge" ? "关键条目" : "论文笔记"}</span><strong>{target.title}</strong><p>{target.bodyMd || "暂无正文"}</p></article>
        <label>研究板<select aria-label="目标研究板" value={boardId} onChange={(event) => { setBoardId(event.target.value); setTargetItemId(""); }}>{boards.map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.name} · {candidate.itemCount} 项</option>)}</select></label>
        <fieldset><legend>投递方式</legend>
          <label className={!targetItemId ? "is-active" : ""}><input type="radio" name="board-delivery-target" checked={!targetItemId} onChange={() => setTargetItemId("")} /><span><strong>独立内容卡</strong><small>单独排布、连接和调整尺寸</small></span></label>
          {paperCards.map((item) => <label className={targetItemId === item.id ? "is-active" : ""} key={item.id}><input type="radio" name="board-delivery-target" checked={targetItemId === item.id} onChange={() => setTargetItemId(item.id)} /><span><strong>附加到文献卡</strong><small>{item.referenceTitle || item.title}</small></span></label>)}
          {!paperCards.length ? <small>该研究板没有这篇文献的卡片，仍可作为独立内容卡投递。</small> : null}
        </fieldset>
        {alreadyDelivered ? <div className="notice">这项内容已经位于所选研究板中，无需重复发送。</div> : <p>默认跟随论文工作台中的最新内容；投递后可在研究板中冻结为快照。</p>}
        <button type="button" disabled={!board || busy || alreadyDelivered} onClick={() => void deliver()}>{busy ? "发送中…" : alreadyDelivered ? "已在研究板中" : "发送到研究板"}</button>
      </>}
    </section>
  </div>;
}
