import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type {
  LocalReferenceTargetType,
  StandaloneNote,
  StandaloneNoteInput,
  StandaloneNoteKind,
  StandaloneNoteLinkInput,
  StandaloneNoteReference,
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
  embedded?: boolean;
  onChanged: () => void;
  onClose: () => void;
  onOpenReference?: (targetType: LocalReferenceTargetType, targetRefId: string) => void;
}

const NOTE_KIND_LABELS: Record<StandaloneNoteKind, string> = {
  note: "普通笔记",
  question: "研究问题",
  claim: "主张",
  evidence: "证据",
  counterpoint: "反例",
  method: "方法",
  conclusion: "结论",
};

function inputFromNote(note: StandaloneNote): StandaloneNoteInput {
  return {
    title: note.title,
    contentMd: note.contentMd,
    noteKind: note.noteKind,
    projectId: note.projectId,
    moduleId: note.moduleId,
    evidenceLaneId: note.evidenceLaneId ?? null,
    links: note.links.map(({ targetType, targetRefId, label }) => ({ targetType, targetRefId, label })),
  };
}

function emptyDraft(): StandaloneNoteInput {
  return { title: "", contentMd: "", noteKind: "note", projectId: null, moduleId: null, evidenceLaneId: null, links: [] };
}

function draftKey(input: StandaloneNoteInput): string {
  return JSON.stringify(input);
}

function localReferenceType(target: StandaloneNoteTarget): LocalReferenceTargetType | null {
  if (target.targetType === "standalone_note") return "note";
  if (target.targetType === "paper" || target.targetType === "knowledge" || target.targetType === "module") return target.targetType;
  return null;
}

export function StandaloneNotesDialog({
  focusNoteId,
  creationPreset,
  projects,
  modules,
  availableTargets,
  embedded = false,
  onChanged,
  onClose,
  onOpenReference,
}: StandaloneNotesDialogProps) {
  const [notes, setNotes] = useState<StandaloneNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(focusNoteId ?? null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [noteKind, setNoteKind] = useState<StandaloneNoteKind>("note");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [links, setLinks] = useState<StandaloneNoteLinkInput[]>([]);
  const [backlinks, setBacklinks] = useState<StandaloneNoteReference[]>([]);
  const [targetQuery, setTargetQuery] = useState("");
  const [targetType, setTargetType] = useState<"all" | StandaloneNoteTarget["targetType"]>("all");
  const [referenceQuery, setReferenceQuery] = useState("");
  const [referencePickerOpen, setReferencePickerOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("已保存");
  const [error, setError] = useState("");
  const draftRef = useRef<StandaloneNoteInput>(emptyDraft());
  const dirtyRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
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
      const draft = emptyDraft();
      setTitle(draft.title);
      setContent(draft.contentMd);
      setNoteKind(draft.noteKind);
      setProjectId(draft.projectId);
      setModuleId(draft.moduleId);
      setLinks(draft.links);
      setBacklinks([]);
      draftRef.current = draft;
      dirtyRef.current = false;
      setDirty(false);
      return;
    }
    const draft = inputFromNote(selected);
    setTitle(draft.title);
    setContent(draft.contentMd);
    setNoteKind(draft.noteKind);
    setProjectId(draft.projectId);
    setModuleId(draft.moduleId);
    setLinks(draft.links);
    draftRef.current = draft;
    dirtyRef.current = false;
    setDirty(false);
    setStatus("已保存");
    void knowledgeApi.listStandaloneNoteBacklinks("note", selected.id)
      .then(setBacklinks)
      .catch((reason) => setError(toErrorMessage(reason)));
  }, [selected?.id, selected?.updatedAt]);

  const updateDraft = (patch: Partial<StandaloneNoteInput>) => {
    draftRef.current = { ...draftRef.current, ...patch };
    dirtyRef.current = true;
    setDirty(true);
  };

  const saveNow = useCallback(async () => {
    if (!dirtyRef.current || !selectedId) return;
    const savingDraft = { ...draftRef.current };
    const savingKey = draftKey(savingDraft);
    setStatus("保存中…");
    const saved = await knowledgeApi.updateStandaloneNote(selectedId, savingDraft);
    if (draftKey(draftRef.current) === savingKey) {
      dirtyRef.current = false;
      setDirty(false);
      setStatus("已保存");
    } else {
      setStatus("等待自动保存…");
    }
    setNotes((current) => current.map((note) => note.id === saved.id ? saved : note));
    onChanged();
  }, [onChanged, selectedId]);

  useEffect(() => {
    if (!dirty || !selectedId) return;
    setStatus("等待自动保存…");
    const timer = window.setTimeout(() => {
      void saveNow().catch((reason) => setError(toErrorMessage(reason)));
    }, 600);
    return () => window.clearTimeout(timer);
  }, [dirty, saveNow, selectedId, title, content, noteKind, projectId, moduleId, links]);

  const choose = async (id: string) => {
    try {
      await saveNow();
      setSelectedId(id);
      setReferencePickerOpen(false);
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
        noteKind: "note",
        projectId: preset?.projectId ?? null,
        moduleId: preset?.moduleId ?? null,
        evidenceLaneId: null,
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
      return !query || `${target.label} ${target.groupLabel}`.toLocaleLowerCase().includes(query);
    });
  }, [resolvedTargets, targetQuery, targetType]);

  const referenceTargets = useMemo(() => {
    const query = referenceQuery.trim().toLocaleLowerCase();
    return resolvedTargets.filter((target) => {
      const type = localReferenceType(target);
      return type && (!query || `${target.label} ${target.groupLabel}`.toLocaleLowerCase().includes(query));
    }).slice(0, 80);
  }, [referenceQuery, resolvedTargets]);

  const insertReference = (target: StandaloneNoteTarget) => {
    const type = localReferenceType(target);
    if (!type) return;
    const label = target.label.replace(/[\[\]|]/g, " ").trim() || target.targetRefId;
    const token = `[[${type}:${target.targetRefId}|${label}]]`;
    const editor = textareaRef.current;
    const start = editor?.selectionStart ?? content.length;
    const end = editor?.selectionEnd ?? start;
    const next = `${content.slice(0, start)}${token}${content.slice(end)}`;
    setContent(next);
    updateDraft({ contentMd: next });
    setReferencePickerOpen(false);
    window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const openReference = (targetTypeValue: LocalReferenceTargetType, targetRefId: string) => {
    if (targetTypeValue === "note") {
      void choose(targetRefId);
      return;
    }
    onOpenReference?.(targetTypeValue, targetRefId);
  };

  const scopeLabel = (note: StandaloneNote) => {
    if (note.moduleId) return modules.find((module) => module.id === note.moduleId)?.name ?? "模块笔记";
    if (note.projectId) return projects.find((project) => project.id === note.projectId)?.name ?? "项目笔记";
    return "全局笔记";
  };

  const workspace = (
    <section className={`standalone-notes-dialog${embedded ? " is-embedded" : ""}`}>
      <header className="notes-workspace-header">
        <div><span className="eyebrow">Local notes / references</span><h1>独立笔记</h1><p>正文引用自动建立回溯；手工连接继续表达更强的语义关系。</p></div>
        <div><span className={`notes-save-state${dirty ? " is-dirty" : ""}`}>{status}</span><button className="secondary" type="button" onClick={() => void close()}>{embedded ? "返回" : "关闭"}</button></div>
      </header>
      {error ? <div className="notice is-error">{error}</div> : null}
      <div className="notes-panel">
        <aside className="notes-tree">
          <div className="notes-tree-toolbar"><button type="button" onClick={() => void create()}>+ 在当前层新建</button><span>{notes.length} 条</span></div>
          {notes.map((note) => (
            <button className={selectedId === note.id ? "is-active" : ""} type="button" key={note.id} onClick={() => void choose(note.id)}>
              <i>{NOTE_KIND_LABELS[note.noteKind].slice(0, 1)}</i><span><strong>{note.title}</strong><small>{scopeLabel(note)} · {note.references.length} 引用 · {note.links.length} 连接</small></span>
            </button>
          ))}
          {!notes.length ? <p className="muted">在任意层级创建笔记。笔记可以只有归属，不必建立连接。</p> : null}
        </aside>

        <section className="note-editor">
          {selected ? (
            <>
              <div className="note-editor-heading">
                <select aria-label="笔记类型" value={noteKind} onChange={(event) => {
                  const next = event.target.value as StandaloneNoteKind;
                  setNoteKind(next);
                  updateDraft({ noteKind: next });
                }}>{Object.entries(NOTE_KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
                <button className="danger" type="button" onClick={() => {
                  if (!window.confirm("删除这条独立笔记？其手工连接、正文引用索引和研究板引用也会一并移除。")) return;
                  void knowledgeApi.deleteStandaloneNote(selected.id)
                    .then(async () => { setSelectedId(null); await reload(); onChanged(); })
                    .catch((reason) => setError(toErrorMessage(reason)));
                }}>删除</button>
              </div>
              <input className="note-title-input" aria-label="笔记标题" value={title} maxLength={120} onChange={(event) => {
                setTitle(event.target.value);
                updateDraft({ title: event.target.value });
              }} />
              <div className="standalone-scope-grid">
                <label>归属项目<select value={projectId ?? ""} onChange={(event) => {
                  const nextProjectId = event.target.value || null;
                  setProjectId(nextProjectId);
                  setModuleId(null);
                  updateDraft({ projectId: nextProjectId, moduleId: null, evidenceLaneId: null });
                }}><option value="">全局（不属于项目）</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                <label>归属模块<select value={moduleId ?? ""} disabled={!projectId} onChange={(event) => {
                  const nextModuleId = event.target.value || null;
                  setModuleId(nextModuleId);
                  updateDraft({ moduleId: nextModuleId, evidenceLaneId: null });
                }}><option value="">项目根层</option>{scopeModules.map((module) => <option key={module.id} value={module.id}>{module.name}</option>)}</select></label>
              </div>
              <div className="note-reference-toolbar">
                <button type="button" onClick={() => setReferencePickerOpen((current) => !current)}>+ 插入本地引用</button>
                <span>支持文献、独立笔记、关键条目和模块；标记随 Markdown 一同导出。</span>
                {referencePickerOpen ? <div className="note-reference-picker">
                  <input autoFocus type="search" value={referenceQuery} placeholder="搜索要引用的本地对象" onChange={(event) => setReferenceQuery(event.target.value)} />
                  <div>{referenceTargets.map((target) => <button type="button" key={`${target.targetType}:${target.targetRefId}`} onClick={() => insertReference(target)}><small>{target.groupLabel}</small><strong>{target.label}</strong></button>)}</div>
                </div> : null}
              </div>
              <div className="note-editor-columns">
                <textarea ref={textareaRef} aria-label="笔记正文" value={content} onChange={(event) => {
                  setContent(event.target.value);
                  updateDraft({ contentMd: event.target.value });
                  if (event.target.value.slice(Math.max(0, event.target.selectionStart - 2), event.target.selectionStart) === "[[") setReferencePickerOpen(true);
                }} placeholder="使用 Markdown 记录研究计划、论证和跨文献观察；输入 [[ 或点击上方按钮插入引用。" />
                <MarkdownPreview onOpenLocalReference={openReference}>{content}</MarkdownPreview>
              </div>
            </>
          ) : <div className="detail-empty">新建一条独立笔记开始记录。</div>}
        </section>

        <aside className="note-context-panel">
          <section><span className="eyebrow">Outgoing references</span><h2>正文引用</h2>
            {selected?.references.map((reference) => <button className={reference.targetExists ? "" : "is-broken"} type="button" key={reference.id} onClick={() => openReference(reference.targetType, reference.targetRefId)}><small>{reference.targetType} · {reference.targetExists ? "可用" : "目标缺失"}</small><strong>{reference.targetTitle || reference.label || reference.targetRefId}</strong><span>{reference.context}</span></button>)}
            {selected && !selected.references.length ? <p>正文中尚无本地引用。</p> : null}
          </section>
          <section><span className="eyebrow">Backlinks</span><h2>引用回溯</h2>
            {backlinks.map((reference) => <button type="button" key={reference.id} onClick={() => void choose(reference.sourceNoteId)}><small>来自独立笔记</small><strong>{reference.sourceNoteTitle}</strong><span>{reference.context}</span></button>)}
            {selected && !backlinks.length ? <p>目前没有其他笔记引用此笔记。</p> : null}
          </section>
          <details className="standalone-links-editor">
            <summary>手工语义连接 <b>{links.length}</b></summary>
            <p>用于支持、反驳、复用方法等明确关系；普通提及请使用正文引用。</p>
            <div className="standalone-target-toolbar">
              <input aria-label="搜索连接目标" type="search" value={targetQuery} placeholder="搜索名称或分组" onChange={(event) => setTargetQuery(event.target.value)} />
              <select aria-label="连接目标类型" value={targetType} onChange={(event) => setTargetType(event.target.value as "all" | StandaloneNoteTarget["targetType"])}>
                <option value="all">全部类型</option><option value="project">项目</option><option value="module">模块</option><option value="paper">文献</option><option value="knowledge">关键条目</option><option value="standalone_note">独立笔记</option>
              </select>
            </div>
            <div className="standalone-target-list">{filteredTargets.map((target) => {
              const link = links.find((candidate) => candidate.targetType === target.targetType && candidate.targetRefId === target.targetRefId);
              return <label key={`${target.targetType}:${target.targetRefId}`}><input type="checkbox" checked={Boolean(link)} onChange={(event) => toggleTarget(target, event.target.checked)} /><span><small>{target.groupLabel}</small>{target.label}</span></label>;
            })}</div>
          </details>
        </aside>
      </div>
    </section>
  );

  return embedded ? workspace : <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="独立笔记">{workspace}</div>;
}
