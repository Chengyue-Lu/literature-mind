import { useMemo, useState } from "react";

import type { StandaloneNote } from "../../types/knowledge";
import type { GraphNode, Project, ProjectGraph, ResearchModule } from "../../types/workspace";
import { paperDisplayLabel, type TitleLanguage } from "../graph/graphModel";

interface ProjectStructureViewProps {
  project: Project;
  modules: ResearchModule[];
  graph: ProjectGraph;
  standaloneNotes: StandaloneNote[];
  titleLanguage: TitleLanguage;
  onCreateModule: () => void;
  onEditModule: (module: ResearchModule) => void;
  onOpenModule: (moduleId: string) => void;
  onOpenPaper: (paper: GraphNode) => void;
  onOpenNote: (noteId: string) => void;
}

export function ProjectStructureView({ project, modules, graph, standaloneNotes, titleLanguage, onCreateModule, onEditModule, onOpenModule, onOpenPaper, onOpenNote }: ProjectStructureViewProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => modules.length > 6 ? new Set(modules.map((module) => module.id)) : new Set());
  const [visibleRows, setVisibleRows] = useState<Record<string, number>>({});
  const papers = useMemo(() => graph.nodes.filter((node) => node.nodeType === "paper"), [graph.nodes]);
  const papersByModule = useMemo(() => {
    const grouped = new Map<string, GraphNode[]>();
    for (const paper of papers) {
      for (const moduleId of paper.moduleIds) {
        const group = grouped.get(moduleId) ?? [];
        group.push(paper);
        grouped.set(moduleId, group);
      }
    }
    return grouped;
  }, [papers]);
  const notesByModule = useMemo(() => {
    const grouped = new Map<string, StandaloneNote[]>();
    for (const note of standaloneNotes) {
      if (note.projectId !== project.id || !note.moduleId) continue;
      const group = grouped.get(note.moduleId) ?? [];
      group.push(note);
      grouped.set(note.moduleId, group);
    }
    return grouped;
  }, [project.id, standaloneNotes]);
  const projectNotes = useMemo(() => standaloneNotes.filter((note) => note.projectId === project.id && !note.moduleId), [project.id, standaloneNotes]);
  const rootPapers = useMemo(() => papers.filter((paper) => paper.moduleIds.length === 0), [papers]);
  const rootPaperVisible = visibleRows["root:paper"] ?? 100;
  const rootNoteVisible = visibleRows["root:note"] ?? 100;

  const toggleAll = () => {
    setCollapsed((current) => current.size < modules.length ? new Set(modules.map((module) => module.id)) : new Set());
  };

  return (
    <section className="project-structure-view">
      <header className="workspace-page-heading">
        <div><span className="eyebrow">Level 01 / project structure</span><h1>{project.name}</h1><p>展开模块即可查看该模块的全部文献标题与独立笔记标题。</p></div>
        <div className="heading-actions"><button className="secondary" type="button" onClick={toggleAll}>{collapsed.size < modules.length ? "折叠全部模块" : "展开全部模块"}</button><button type="button" onClick={onCreateModule}>+ 新建模块</button></div>
      </header>
      <div className="formal-structure-stage">
        <aside className="formal-project-root">
          <span className="eyebrow">Project root</span><h2>{project.name}</h2><p>{project.description || "尚未填写项目说明。"}</p>
          <dl><div><dt>模块</dt><dd>{modules.length}</dd></div><div><dt>文献</dt><dd>{papers.length}</dd></div><div><dt>根内容</dt><dd>{rootPapers.length + projectNotes.length}</dd></div></dl>
          <div className="project-root-content">
            <header><span>未归入模块的文献</span><small>{rootPapers.length}</small></header>
            {rootPapers.slice(0, rootPaperVisible).map((paper) => <button className="root-note-link is-paper" type="button" key={paper.refId} onClick={() => onOpenPaper(paper)}><i>P</i><span><small>项目根文献</small><strong>{paperDisplayLabel(paper, titleLanguage).split("\n").slice(1).join(" ") || paper.title}</strong></span><b>›</b></button>)}
            {rootPapers.length > rootPaperVisible ? <button className="structure-show-more" type="button" onClick={() => setVisibleRows((current) => ({ ...current, "root:paper": rootPaperVisible + 100 }))}>再显示 {Math.min(100, rootPapers.length - rootPaperVisible)} 篇</button> : null}
            {!rootPapers.length ? <p>暂无项目根文献</p> : null}
          </div>
          <div className="project-root-content">
            <header><span>项目级独立笔记</span><small>{projectNotes.length}</small></header>
            {projectNotes.slice(0, rootNoteVisible).map((note) => <button className="root-note-link" type="button" key={note.id} onClick={() => onOpenNote(note.id)}><i>N</i><span><small>项目级笔记</small><strong>{note.title}</strong></span><b>›</b></button>)}
            {projectNotes.length > rootNoteVisible ? <button className="structure-show-more" type="button" onClick={() => setVisibleRows((current) => ({ ...current, "root:note": rootNoteVisible + 100 }))}>再显示 {Math.min(100, projectNotes.length - rootNoteVisible)} 条</button> : null}
            {!projectNotes.length ? <p>暂无项目级独立笔记</p> : null}
          </div>
        </aside>
        <div className="formal-structure-connector" aria-hidden="true"><i /></div>
        <div className="formal-module-tree">
          {modules.map((module, index) => {
            const modulePapers = papersByModule.get(module.id) ?? [];
            const moduleNotes = notesByModule.get(module.id) ?? [];
            const isCollapsed = collapsed.has(module.id);
            const paperVisible = visibleRows[`paper:${module.id}`] ?? 100;
            const noteVisible = visibleRows[`note:${module.id}`] ?? 100;
            return (
              <article className={`formal-module-branch${isCollapsed ? " is-collapsed" : ""}`} key={module.id}>
                <header className="formal-module-heading">
                  <button className="formal-module-toggle" type="button" aria-expanded={!isCollapsed} onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(module.id)) next.delete(module.id); else next.add(module.id); return next; })}>
                    <span>0{index + 1}</span><div><strong>{module.name}</strong><small>{module.description || (module.parentId ? "子模块" : "根模块")}</small></div><em>{modulePapers.length} 文献 · {moduleNotes.length} 笔记</em><b>{isCollapsed ? "+" : "−"}</b>
                  </button>
                  <button className="formal-module-rename" type="button" aria-label={`重命名模块“${module.name}”`} onClick={() => onEditModule(module)}>重命名</button>
                </header>
                {!isCollapsed ? (
                  <div className="formal-module-content">
                    <section><header><span>文献</span><small>{modulePapers.length}</small></header>{modulePapers.slice(0, paperVisible).map((paper) => <button className="formal-title-row" type="button" key={paper.refId} onClick={() => onOpenPaper(paper)}><i>P</i><span><strong>{paperDisplayLabel(paper, titleLanguage).split("\n").slice(1).join(" ") || paper.title}</strong><small>{paper.label.split("\n")[0]}</small></span><b>›</b></button>)}{modulePapers.length > paperVisible ? <button className="structure-show-more" type="button" onClick={() => setVisibleRows((current) => ({ ...current, [`paper:${module.id}`]: paperVisible + 100 }))}>再显示 {Math.min(100, modulePapers.length - paperVisible)} 篇</button> : null}{!modulePapers.length ? <p>暂无文献</p> : null}</section>
                    <section><header><span>独立笔记</span><small>{moduleNotes.length}</small></header>{moduleNotes.slice(0, noteVisible).map((note) => <button className="formal-title-row is-note" type="button" key={note.id} onClick={() => onOpenNote(note.id)}><i>N</i><span><strong>{note.title}</strong><small>{note.contentMd.replace(/[#>*_`~\[\]]/g, "").slice(0, 48) || "空笔记"}</small></span><b>›</b></button>)}{moduleNotes.length > noteVisible ? <button className="structure-show-more" type="button" onClick={() => setVisibleRows((current) => ({ ...current, [`note:${module.id}`]: noteVisible + 100 }))}>再显示 {Math.min(100, moduleNotes.length - noteVisible)} 条</button> : null}{!moduleNotes.length ? <p>暂无独立笔记</p> : null}</section>
                    <button className="enter-module-button" type="button" onClick={() => onOpenModule(module.id)}>进入模块证据板 →</button>
                  </div>
                ) : null}
              </article>
            );
          })}
          {!modules.length ? <div className="structure-empty">当前项目还没有模块。创建模块后，文献与笔记标题将在这里展开。</div> : null}
        </div>
      </div>
    </section>
  );
}
