import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { StandaloneNote } from "../../types/knowledge";
import { toErrorMessage } from "../zotero/probeApi";
import { knowledgeApi } from "./knowledgeApi";
import { MarkdownPreview } from "./MarkdownPreview";

interface StandaloneNotesDialogProps {
  focusNoteId?: string;
  onClose: () => void;
}

export function StandaloneNotesDialog({ focusNoteId, onClose }: StandaloneNotesDialogProps) {
  const [notes, setNotes] = useState<StandaloneNote[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(focusNoteId ?? null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("已保存");
  const [error, setError] = useState("");
  const draftRef = useRef({ title: "", content: "" });
  const selected = useMemo(() => notes.find((note) => note.id === selectedId) ?? null, [notes, selectedId]);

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
    setTitle(selected?.title ?? "");
    setContent(selected?.contentMd ?? "");
    draftRef.current = { title: selected?.title ?? "", content: selected?.contentMd ?? "" };
    setDirty(false);
    setStatus("已保存");
  }, [selected?.id]);

  const saveNow = useCallback(async () => {
    if (!dirty || !selected) return;
    const savingDraft = { title, content };
    setStatus("保存中…");
    const saved = await knowledgeApi.updateStandaloneNote(selected.id, title, content);
    const draftUnchanged = draftRef.current.title === savingDraft.title
      && draftRef.current.content === savingDraft.content;
    if (draftUnchanged) {
      setDirty(false);
      setStatus("已保存");
    } else {
      setStatus("等待自动保存…");
    }
    setNotes((current) => current.map((note) => note.id === saved.id ? saved : note));
  }, [content, dirty, selected, title]);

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

  const create = async () => {
    try {
      await saveNow();
      const note = await knowledgeApi.createStandaloneNote("新独立笔记", "");
      setNotes((current) => [...current, note]);
      setSelectedId(note.id);
    } catch (reason) {
      setError(toErrorMessage(reason));
    }
  };

  const close = async () => {
    try { await saveNow(); } catch (reason) { setError(toErrorMessage(reason)); return; }
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="独立笔记">
      <section className="standalone-notes-dialog">
        <header>
          <div><span className="eyebrow">Standalone notes</span><h2>独立笔记</h2></div>
          <div><span>{status}</span><button className="secondary" type="button" onClick={() => void close()}>关闭</button></div>
        </header>
        {error ? <div className="notice is-error">{error}</div> : null}
        <div className="notes-panel">
          <aside className="notes-tree">
            <div><button type="button" onClick={() => void create()}>+ 新建独立笔记</button></div>
            {notes.map((note) => <div key={note.id}><button className={selectedId === note.id ? "is-active" : ""} type="button" onClick={() => void choose(note.id)}>{note.title}</button></div>)}
            {!notes.length ? <p className="muted">独立笔记不依附于任何论文，适合记录研究计划、会议纪要和跨论文想法。</p> : null}
          </aside>
          <section className="note-editor">
            {selected ? (
              <>
                <div className="note-editor-heading">
                  <span>{status}</span>
                  <button className="danger" type="button" onClick={() => {
                    if (!window.confirm("删除这条独立笔记？")) return;
                    void knowledgeApi.deleteStandaloneNote(selected.id)
                      .then(async () => { setSelectedId(null); await reload(); })
                      .catch((reason) => setError(toErrorMessage(reason)));
                  }}>删除</button>
                </div>
                <input value={title} maxLength={120} onChange={(event) => {
                  const nextTitle = event.target.value;
                  draftRef.current = { ...draftRef.current, title: nextTitle };
                  setTitle(nextTitle);
                  setDirty(true);
                }} />
                <div className="note-editor-columns">
                  <textarea value={content} onChange={(event) => {
                    const nextContent = event.target.value;
                    draftRef.current = { ...draftRef.current, content: nextContent };
                    setContent(nextContent);
                    setDirty(true);
                  }} placeholder="Markdown；记录不依附于单篇论文的研究内容" />
                  <MarkdownPreview>{content}</MarkdownPreview>
                </div>
              </>
            ) : <div className="detail-empty">新建一条独立笔记开始记录。</div>}
          </section>
        </div>
      </section>
    </div>
  );
}
