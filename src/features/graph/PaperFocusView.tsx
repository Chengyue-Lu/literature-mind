import { useState } from "react";

import type { KnowledgeEntry, Note, PaperInfo, StandaloneNote } from "../../types/knowledge";

interface PaperFocusViewProps {
  title: string;
  info: PaperInfo | null;
  entries: KnowledgeEntry[];
  notes: Note[];
  linkedStandaloneNotes: StandaloneNote[];
  hasPdf: boolean;
  onOpenPdf: () => void;
  onCreateLinkedNote: () => void;
  onOpenStandaloneNote: (id: string) => void;
  onClearSelection: () => void;
  onOpenKnowledge: () => void;
  onOpenNotes: () => void;
  onOpenRelations: () => void;
  onOpenProjects: () => void;
  onOpenSource: () => void;
}

const ENTRY_LABELS: Record<string, string> = {
  conclusion: "核心结论",
  reference_idea: "参考思想",
  method: "方法",
  data: "数据与证据",
  limitation: "局限",
  question: "待解决问题",
};

function compactMarkdown(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, "[代码块]")
    .replace(/[#>*_`~\[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function EntryList({ entries, empty, compact = false, className = "" }: { entries: KnowledgeEntry[]; empty: string; compact?: boolean; className?: string }) {
  if (!entries.length) return <p className="paper-focus-empty">{empty}</p>;
  return <div className={`paper-focus-list is-scroll-region${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}>{entries.map((entry) => (
    <article key={entry.id}>
      <span>{ENTRY_LABELS[entry.entryType] ?? entry.entryType}</span>
      <strong>{entry.title || "未命名条目"}</strong>
      {!compact ? <p>{compactMarkdown(entry.contentMd) || "尚未填写内容"}</p> : null}
    </article>
  ))}</div>;
}

function PaperNoteList({ notes, compact = false, className = "" }: { notes: Note[]; compact?: boolean; className?: string }) {
  if (!notes.length) return <p className="paper-focus-empty">论文笔记框已预留；当前没有本地笔记。</p>;
  return <div className={`paper-focus-list is-scroll-region${compact ? " is-compact" : ""}${className ? ` ${className}` : ""}`}>{notes.map((note) => (
    <article key={note.id}>
      <strong>{note.title}</strong>
      {!compact ? <p>{compactMarkdown(note.contentMd) || "空笔记"}</p> : null}
    </article>
  ))}</div>;
}

export function PaperFocusView({
  title,
  info,
  entries,
  notes,
  linkedStandaloneNotes,
  hasPdf,
  onOpenPdf,
  onCreateLinkedNote,
  onOpenStandaloneNote,
  onClearSelection,
  onOpenKnowledge,
  onOpenNotes,
  onOpenRelations,
  onOpenProjects,
  onOpenSource,
}: PaperFocusViewProps) {
  const [viewMode, setViewMode] = useState<"overview" | "content">(() => (
    window.localStorage.getItem("literaturemind.paperFocusMode") === "content" ? "content" : "overview"
  ));
  const conclusions = entries.filter((entry) => entry.entryType === "conclusion");
  const methods = entries.filter((entry) => ["method", "data", "reference_idea"].includes(entry.entryType));
  const caveats = entries.filter((entry) => ["limitation", "question"].includes(entry.entryType));
  const changeViewMode = (mode: "overview" | "content") => {
    setViewMode(mode);
    window.localStorage.setItem("literaturemind.paperFocusMode", mode);
  };

  return (
    <section className={`paper-focus-view${viewMode === "content" ? " is-content-mode" : ""}`} aria-label="论文聚焦视图" onClick={(event) => {
      if (event.target === event.currentTarget) onClearSelection();
    }}>
      <header className="paper-focus-header">
        <div>
          <span className="eyebrow">Paper focus / structured reading</span>
          <h1>{title || info?.title || "正在读取论文…"}</h1>
          <p>{[info?.creatorsDisplay, info?.year, info?.publicationTitle].filter(Boolean).join(" · ") || "作者、年份与出版来源尚未记录"}</p>
        </div>
        <div className="paper-focus-toolbar">
          <div className="paper-focus-mode" role="group" aria-label="论文工作台展示模式">
            <button className={viewMode === "overview" ? "is-active" : ""} type="button" aria-pressed={viewMode === "overview"} onClick={() => changeViewMode("overview")}>结构概览</button>
            <button className={viewMode === "content" ? "is-active" : ""} type="button" aria-pressed={viewMode === "content"} onClick={() => changeViewMode("content")}>研究内容</button>
          </div>
          <div className="paper-focus-actions">
            <button className="secondary" type="button" disabled={!hasPdf} onClick={onOpenPdf}>打开 PDF</button>
            <button type="button" onClick={onOpenKnowledge}>+ 记录结论</button>
            {viewMode === "overview"
              ? <button className="secondary" type="button" onClick={onCreateLinkedNote}>关联独立笔记</button>
              : <button className="secondary" type="button" onClick={onOpenNotes}>编辑论文笔记</button>}
          </div>
        </div>
      </header>

      {viewMode === "content" ? <section className="paper-research-board" aria-label="研究内容观察板">
        <header className="paper-research-board-header">
          <div><span className="eyebrow">Research content board</span><h2>结论、条目与论文笔记</h2></div>
          <dl aria-label="研究内容统计">
            <div><dt>核心结论</dt><dd>{conclusions.length}</dd></div>
            <div><dt>研究条目</dt><dd>{methods.length + caveats.length}</dd></div>
            <div><dt>论文笔记</dt><dd>{notes.length}</dd></div>
          </dl>
        </header>
        <div className="paper-research-columns">
          <section className="paper-focus-card paper-research-column is-conclusions">
            <div className="paper-focus-card-title"><span>01</span><h2>核心结论</h2><small>{conclusions.length}</small><button type="button" onClick={onOpenKnowledge}>编辑</button></div>
            <EntryList entries={conclusions} empty="当前尚未记录关键结论。" className="paper-research-list" />
          </section>
          <section className="paper-focus-card paper-research-column is-entries">
            <div className="paper-focus-card-title"><span>02</span><h2>研究条目</h2><small>{methods.length + caveats.length}</small><button type="button" onClick={onOpenKnowledge}>编辑</button></div>
            <div className="paper-research-entry-groups">
              <section className="paper-research-entry-group"><h3>方法、证据与参考思想 <small>{methods.length}</small></h3><EntryList entries={methods} empty="方法、数据与参考思想尚未记录。" /></section>
              <section className="paper-research-entry-group"><h3>局限与待解决问题 <small>{caveats.length}</small></h3><EntryList entries={caveats} empty="局限与待解决问题尚未记录。" /></section>
            </div>
          </section>
          <section className="paper-focus-card paper-research-column is-notes">
            <div className="paper-focus-card-title"><span>03</span><h2>论文笔记</h2><small>{notes.length}</small><button type="button" onClick={onOpenNotes}>编辑</button></div>
            <PaperNoteList notes={notes} className="paper-research-list" />
          </section>
        </div>
      </section> : <div className="paper-focus-grid">
        <section className="paper-focus-card paper-focus-meta">
          <div className="paper-focus-card-title"><span>01</span><h2>论文信息</h2><button type="button" onClick={onOpenSource}>来源与附件</button></div>
          <dl>
            <div><dt>期刊 / 会议</dt><dd>{info?.publicationTitle || "—"}</dd></div>
            <div><dt>年份</dt><dd>{info?.year ?? "—"}</dd></div>
            <div><dt>IF / 分区</dt><dd>{[info?.impactFactorValue, info?.journalQuartile].filter(Boolean).join(" · ") || "—"}</dd></div>
            <div><dt>DOI</dt><dd>{info?.doi || "—"}</dd></div>
            <div><dt>Zotero 状态</dt><dd>{info?.sourceState || "—"}</dd></div>
            <div><dt>附件</dt><dd>{info?.attachments.length ? `${info.attachments.length} 个附件` : "—"}</dd></div>
          </dl>
        </section>

        <section className="paper-focus-card paper-focus-abstract">
          <div className="paper-focus-card-title"><span>02</span><h2>摘要</h2></div>
          <p>{info?.abstractNote || "摘要为空。可在完整详情中查看 Zotero 原始字段。"}</p>
        </section>

        <section className="paper-focus-card is-accent">
          <div className="paper-focus-card-title"><span>03</span><h2>核心结论</h2><small>{conclusions.length}</small><button type="button" onClick={onOpenKnowledge}>编辑</button></div>
          <EntryList entries={conclusions} empty="结论框已预留；当前尚未记录关键结论。" compact />
        </section>

        <section className="paper-focus-card">
          <div className="paper-focus-card-title"><span>04</span><h2>方法与证据</h2><small>{methods.length}</small></div>
          <EntryList entries={methods} empty="方法、数据与参考思想尚未记录。" compact />
        </section>

        <section className="paper-focus-card">
          <div className="paper-focus-card-title"><span>05</span><h2>局限与问题</h2><small>{caveats.length}</small></div>
          <EntryList entries={caveats} empty="局限与待解决问题尚未记录。" compact />
        </section>

        <section className="paper-focus-card">
          <div className="paper-focus-card-title"><span>06</span><h2>论文笔记</h2><small>{notes.length}</small><button type="button" onClick={onOpenNotes}>编辑</button></div>
          <PaperNoteList notes={notes} compact />
        </section>

        <section className="paper-focus-card is-linked">
          <div className="paper-focus-card-title"><span>07</span><h2>关联独立笔记</h2><small>{linkedStandaloneNotes.length}</small></div>
          {linkedStandaloneNotes.length ? <div className="paper-focus-list is-scroll-region is-compact">{linkedStandaloneNotes.map((note) => <button className="paper-focus-note-link" key={note.id} type="button" onClick={() => onOpenStandaloneNote(note.id)}><strong>{note.title}</strong></button>)}</div> : <p className="paper-focus-empty">尚无独立笔记连接到这篇论文。</p>}
        </section>

        <section className="paper-focus-card paper-focus-tools">
          <div className="paper-focus-card-title"><span>08</span><h2>工作台工具</h2></div>
          <div><button type="button" onClick={onOpenRelations}>局部关系</button><button type="button" onClick={onOpenProjects}>项目与模块归属</button><button type="button" onClick={onOpenSource}>Zotero 来源与附件</button></div>
        </section>
      </div>}
    </section>
  );
}
