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
  onOpenModule: (moduleId: string) => void;
  onOpenPaper: (paper: GraphNode) => void;
  onOpenNote: (noteId: string) => void;
}

export function ProjectStructureView({ project, modules, graph, standaloneNotes, titleLanguage, onCreateModule, onOpenModule, onOpenPaper, onOpenNote }: ProjectStructureViewProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const papers = useMemo(() => graph.nodes.filter((node) => node.nodeType === "paper"), [graph.nodes]);
  const projectNotes = standaloneNotes.filter((note) => note.projectId === project.id && !note.moduleId);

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
          <dl><div><dt>模块</dt><dd>{modules.length}</dd></div><div><dt>文献</dt><dd>{papers.length}</dd></div><div><dt>项目笔记</dt><dd>{projectNotes.length}</dd></div></dl>
          {projectNotes.map((note) => <button className="root-note-link" type="button" key={note.id} onClick={() => onOpenNote(note.id)}><i>N</i><span><small>项目级笔记</small><strong>{note.title}</strong></span><b>›</b></button>)}
        </aside>
        <div className="formal-structure-connector" aria-hidden="true"><i /></div>
        <div className="formal-module-tree">
          {modules.map((module, index) => {
            const modulePapers = papers.filter((paper) => paper.moduleIds.includes(module.id));
            const moduleNotes = standaloneNotes.filter((note) => note.projectId === project.id && note.moduleId === module.id);
            const isCollapsed = collapsed.has(module.id);
            return (
              <article className={`formal-module-branch${isCollapsed ? " is-collapsed" : ""}`} key={module.id}>
                <button className="formal-module-heading" type="button" aria-expanded={!isCollapsed} onClick={() => setCollapsed((current) => { const next = new Set(current); if (next.has(module.id)) next.delete(module.id); else next.add(module.id); return next; })}>
                  <span>0{index + 1}</span><div><strong>{module.name}</strong><small>{module.description || (module.parentId ? "子模块" : "根模块")}</small></div><em>{modulePapers.length} 文献 · {moduleNotes.length} 笔记</em><b>{isCollapsed ? "+" : "−"}</b>
                </button>
                {!isCollapsed ? (
                  <div className="formal-module-content">
                    <section><header><span>文献</span><small>{modulePapers.length}</small></header>{modulePapers.map((paper) => <button className="formal-title-row" type="button" key={paper.refId} onClick={() => onOpenPaper(paper)}><i>P</i><span><strong>{paperDisplayLabel(paper, titleLanguage).split("\n").slice(1).join(" ") || paper.title}</strong><small>{paper.label.split("\n")[0]}</small></span><b>›</b></button>)}{!modulePapers.length ? <p>暂无文献</p> : null}</section>
                    <section><header><span>独立笔记</span><small>{moduleNotes.length}</small></header>{moduleNotes.map((note) => <button className="formal-title-row is-note" type="button" key={note.id} onClick={() => onOpenNote(note.id)}><i>N</i><span><strong>{note.title}</strong><small>{note.contentMd.replace(/[#>*_`~\[\]]/g, "").slice(0, 48) || "空笔记"}</small></span><b>›</b></button>)}{!moduleNotes.length ? <p>暂无独立笔记</p> : null}</section>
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
