import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  StandaloneNote,
  StandaloneNoteInput,
  StandaloneNoteLinkInput,
  StandaloneNoteTarget,
} from "../../types/knowledge";
import type { Project, ResearchModule } from "../../types/workspace";
import { toErrorMessage } from "../zotero/probeApi";
import { knowledgeApi } from "./knowledgeApi";
import { MarkdownPreview } from "./MarkdownPreview";

export interface StandaloneNoteCreationPreset {
  projectId: string | null;
  moduleId: string | null;
  initialTarget?: StandaloneNoteTarget;
  autoCreate?: boolean;
}

interface StandaloneNotesDialogProps {
  focusNoteId?: string;
  creationPreset?: StandaloneNoteCreationPreset;
  projects: Project[];
  modules: ResearchModule[];
  availableTargets: StandaloneNoteTarget[];
  onChanged: () => void;
  onClose: () => void;
}

function inputFromNote(note: StandaloneNote): StandaloneNoteInput {
  return {
    title: note.title,
    contentMd: note.contentMd,
    projectId: note.projectId,
    moduleId: note.moduleId,
    links: note.links.map(({ targetType, targetRefId, label }) => ({ targetType, targetRefId, label })),
  };
}

function draftKey(input: StandaloneNoteInput): string {
  return JSON.stringify(input);
}

export function StandaloneNotesDialog({
  focusNoteId,
  creationPreset,
  projects,
  modules,
  availableTargets,
  onChanged,
  onClose,
}: StandaloneNotesDialogProps) {
  const [notes, setNotes] = useState<StandaloneNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(focusNoteId ?? null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [links, setLinks] = useState<StandaloneNoteLinkInput[]>([]);
  const [targetQuery, setTargetQuery] = useState("");
  const [targetType, setTargetType] = useState<"all" | StandaloneNoteTarget["targetType"]>("all");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("已保存");
  const [error, setError] = useState("");
  const draftRef = useRef<StandaloneNoteInput>({ title: "", contentMd: "", projectId: null, moduleId: null, links: [] });
  const autoCreatedRef = useRef(false);
  const selected = useMemo(() => notes.find((note) => note.id === selectedId) ?? null, [notes, selectedId]);
  const scopeModules = useMemo(() => modules.filter((module) => module.projectId === projectId), [modules, projectId]);

  const reload = useCallback(async () => {
    const loaded = await knowledgeApi.listStandaloneNotes();
    setNotes(loaded);
    setSelectedId((current) => current && loaded.some((note) => note.id === current)
      ? current
      : focusNoteId && loaded.some((note) => note.id === focusNoteId)
        ? focusNoteId
        : loaded[0]?.id ?? null);
  }, [focusNoteId]);

  useEffect(() => { void reload().catch((reason) => setError(toErrorMessage(reason))); }, [reload]);
  useEffect(() => {
    if (!selected) {
      setTitle("");
      setContent("");
      setProjectId(null);
      setModuleId(null);
      setLinks([]);
      return;
    }
    const draft = inputFromNote(selected);
    setTitle(draft.title);
    setContent(draft.contentMd);
    setProjectId(draft.projectId);
    setModuleId(draft.moduleId);
    setLinks(draft.links);
    draftRef.current = draft;
    setDirty(false);
    setStatus("已保存");
  }, [selected?.id]);

  const updateDraft = (patch: Partial<StandaloneNoteInput>) => {
    draftRef.current = { ...draftRef.current, ...patch };
    setDirty(true);
  };

  const saveNow = useCallback(async () => {
    if (!dirty || !selected) return;
    const savingDraft = { title, contentMd: content, projectId, moduleId, links };
    const savingKey = draftKey(savingDraft);
    setStatus("保存中…");
    const saved = await knowledgeApi.updateStandaloneNote(selected.id, savingDraft);
    if (draftKey(draftRef.current) === savingKey) {
      setDirty(false);
      setStatus("已保存");
    } else {
      setStatus("等待自动保存…");
    }
    setNotes((current) => current.map((note) => note.id === saved.id ? saved : note));
    onChanged();
  }, [content, dirty, links, moduleId, onChanged, projectId, selected, title]);

  useEffect(() => {
    if (!dirty || !selected) return;
    setStatus("等待自动保存…");
    const timer = window.setTimeout(() => {
      void saveNow().catch((reason) => setError(toErrorMessage(reason)));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [dirty, saveNow, selected]);

  const choose = async (id: string) => {
    try {
      await saveNow();
      setSelectedId(id);
    } catch (reason) {
      setError(toErrorMessage(reason));
    }
  };

  const create = useCallback(async (preset = creationPreset) => {
    try {
      await saveNow();
      const initialLinks = preset?.initialTarget
        ? [{ targetType: preset.initialTarget.targetType, targetRefId: preset.initialTarget.targetRefId, label: "" }]
        : [];
      const note = await knowledgeApi.createStandaloneNote({
        title: "新独立笔记",
        contentMd: "",
        projectId: preset?.projectId ?? null,
        moduleId: preset?.moduleId ?? null,
        links: initialLinks,
      });
      setNotes((current) => current.some((candidate) => candidate.id === note.id) ? current : [...current, note]);
      setSelectedId(note.id);
      onChanged();
    } catch (reason) {
      setError(toErrorMessage(reason));
    }
  }, [creationPreset, onChanged, saveNow]);

  useEffect(() => {
    if (!creationPreset?.autoCreate || autoCreatedRef.current) return;
    autoCreatedRef.current = true;
    void create(creationPreset);
  }, [create, creationPreset]);

  const close = async () => {
    try { await saveNow(); } catch (reason) { setError(toErrorMessage(reason)); return; }
    onClose();
  };

  const toggleTarget = (target: StandaloneNoteTarget, checked: boolean) => {
    const next = checked
      ? [...links, { targetType: target.targetType, targetRefId: target.targetRefId, label: "" }]
      : links.filter((link) => link.targetType !== target.targetType || link.targetRefId !== target.targetRefId);
    setLinks(next);
    updateDraft({ links: next });
  };

  const resolvedTargets = useMemo(() => {
    const targets = [...availableTargets];
    for (const link of links) {
      if (!targets.some((target) => target.targetType === link.targetType && target.targetRefId === link.targetRefId)) {
        targets.push({ ...link, label: link.targetRefId, groupLabel: "其他连接" });
      }
    }
    return targets.filter((target) => target.targetType !== "standalone_note" || target.targetRefId !== selectedId);
  }, [availableTargets, links, selectedId]);

  const filteredTargets = useMemo(() => {
    const query = targetQuery.trim().toLocaleLowerCase();
    return resolvedTargets.filter((target) => {
      if (targetType !== "all" && target.targetType !== targetType) return false;
      if (!query) return true;
      return `${target.label} ${target.groupLabel}`.toLocaleLowerCase().includes(query);
    });
  }, [resolvedTargets, targetQuery, targetType]);

  const scopeLabel = (note: StandaloneNote) => {
    if (note.moduleId) return modules.find((module) => module.id === note.moduleId)?.name ?? "模块笔记";
    if (note.projectId) return projects.find((project) => project.id === note.projectId)?.name ?? "项目笔记";
    return "全局笔记";
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="独立笔记">
      <section className="standalone-notes-dialog">
        <header>
          <div><span className="eyebrow">Layered notes</span><h2>独立笔记</h2></div>
          <div><span>{status}</span><button className="secondary" type="button" onClick={() => void close()}>关闭</button></div>
        </header>
        {error ? <div className="notice is-error">{error}</div> : null}
        <div className="notes-panel">
          <aside className="notes-tree">
            <div><button type="button" onClick={() => void create()}>+ 在当前层新建</button></div>
            {notes.map((note) => (
              <div key={note.id}>
                <button className={selectedId === note.id ? "is-active" : ""} type="button" onClick={() => void choose(note.id)}>
                  <strong>{note.title}</strong><small>{scopeLabel(note)} · {note.links.length} 条连接</small>
                </button>
              </div>
            ))}
            {!notes.length ? <p className="muted">笔记可以属于全局、项目或模块，也可以通过连线关联当前工作区中的任意块。</p> : null}
          </aside>
          <section className="note-editor">
            {selected ? (
              <>
                <div className="note-editor-heading">
                  <span>{status}</span>
                  <button className="danger" type="button" onClick={() => {
                    if (!window.confirm("删除这条独立笔记？其连接线也会一并删除。")) return;
                    void knowledgeApi.deleteStandaloneNote(selected.id)
                      .then(async () => { setSelectedId(null); await reload(); onChanged(); })
                      .catch((reason) => setError(toErrorMessage(reason)));
                  }}>删除</button>
                </div>
                <input value={title} maxLength={120} onChange={(event) => {
                  setTitle(event.target.value);
                  updateDraft({ title: event.target.value });
                }} />
                <div className="standalone-scope-grid">
                  <label>归属项目<select value={projectId ?? ""} onChange={(event) => {
                    const nextProjectId = event.target.value || null;
                    setProjectId(nextProjectId);
                    setModuleId(null);
                    updateDraft({ projectId: nextProjectId, moduleId: null });
                  }}><option value="">全局（不属于项目）</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                  <label>归属模块<select value={moduleId ?? ""} disabled={!projectId} onChange={(event) => {
                    const nextModuleId = event.target.value || null;
                    setModuleId(nextModuleId);
                    updateDraft({ moduleId: nextModuleId });
                  }}><option value="">项目根层</option>{scopeModules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}</select></label>
                </div>
                <div className="note-editor-columns">
                  <textarea value={content} onChange={(event) => {
                    setContent(event.target.value);
                    updateDraft({ contentMd: event.target.value });
                  }} placeholder="Markdown；记录研究计划、会议纪要或跨论文想法" />
                  <MarkdownPreview>{content}</MarkdownPreview>
                </div>
                <section className="standalone-links-editor">
                  <div><strong>连接到工作区块</strong><span>连接可选；归属关系不会自动画线。</span></div>
                  <div className="standalone-target-toolbar">
                    <input
                      aria-label="搜索连接目标"
                      type="search"
                      value={targetQuery}
                      placeholder="搜索名称或分组"
                      onChange={(event) => setTargetQuery(event.target.value)}
                    />
                    <select
                      aria-label="连接目标类型"
                      value={targetType}
                      onChange={(event) => setTargetType(event.target.value as "all" | StandaloneNoteTarget["targetType"])}
                    >
                      <option value="all">全部类型</option>
                      <option value="project">项目</option>
                      <option value="module">模块</option>
                      <option value="paper">文献</option>
                      <option value="knowledge">关键条目</option>
                      <option value="standalone_note">独立笔记</option>
                    </select>
                    <span>{filteredTargets.length} / {resolvedTargets.length}</span>
                  </div>
                  <div className="standalone-target-list">
                    {filteredTargets.map((target) => {
                      const link = links.find((candidate) => candidate.targetType === target.targetType && candidate.targetRefId === target.targetRefId);
                      return <label key={`${target.targetType}:${target.targetRefId}`}>
                        <input type="checkbox" checked={Boolean(link)} onChange={(event) => toggleTarget(target, event.target.checked)} />
                        <span><small>{target.groupLabel}</small>{target.label}</span>
                        {link ? <input aria-label={`${target.label}连接标签`} value={link.label} maxLength={80} placeholder="关系标签（可选）" onChange={(event) => {
                          const next = links.map((candidate) => candidate === link ? { ...candidate, label: event.target.value } : candidate);
                          setLinks(next);
                          updateDraft({ links: next });
                        }} /> : null}
                      </label>;
                    })}
                    {!resolvedTargets.length ? <p className="muted">当前层没有可连接的块；笔记仍可只保存归属关系。</p> : null}
                    {resolvedTargets.length && !filteredTargets.length ? <p className="muted">没有符合当前搜索和类型条件的目标。</p> : null}
                  </div>
                </section>
              </>
            ) : <div className="detail-empty">新建一条独立笔记开始记录。</div>}
          </section>
        </div>
      </section>
    </div>
  );
}
