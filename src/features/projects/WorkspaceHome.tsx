import { useEffect, useMemo, useState } from "react";

import type { StandaloneNote } from "../../types/knowledge";
import type { SearchRequest, SearchResult } from "../../types/localSearch";
import type { Project } from "../../types/workspace";
import { searchApi } from "../search/searchApi";

interface WorkspaceHomeProps {
  projects: Project[];
  standaloneNotes: StandaloneNote[];
  onCreateProject: () => void;
  onOpenProject: (projectId: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenPaper: (paperId: string, projectId: string | null) => void;
}

const emptyRequest: Omit<SearchRequest, "entityTypes" | "limit"> = {
  query: "",
  scope: "all_projects",
  currentProjectId: null,
  currentPaperId: null,
  projectId: null,
  moduleId: null,
  readingLevel: null,
  importance: null,
  projectRole: null,
  yearFrom: null,
  yearTo: null,
  publicationTitle: null,
  relationType: null,
  offset: 0,
};

function compact(value: string, limit = 88) {
  const normalized = value.replace(/[#>*_`~\[\]]/g, "").replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

export function WorkspaceHome({
  projects,
  standaloneNotes,
  onCreateProject,
  onOpenProject,
  onOpenNote,
  onOpenPaper,
}: WorkspaceHomeProps) {
  const [recentPapers, setRecentPapers] = useState<SearchResult[]>([]);

  useEffect(() => {
    let cancelled = false;
    void searchApi.search({ ...emptyRequest, entityTypes: ["paper"], limit: 5 })
      .then((response) => { if (!cancelled) setRecentPapers(response.results); })
      .catch(() => { if (!cancelled) setRecentPapers([]); });
    return () => { cancelled = true; };
  }, []);

  const recentProjects = useMemo(
    () => [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
    [projects],
  );
  const recentNotes = useMemo(
    () => [...standaloneNotes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
    [standaloneNotes],
  );
  const totalPapers = projects.reduce((sum, project) => sum + project.paperCount, 0);

  return (
    <section className="workspace-home" aria-label="工作区首页">
      <header className="workspace-page-heading home-heading">
        <div>
          <span className="eyebrow">Home / continue working</span>
          <h1>继续上次的研究</h1>
          <p>从最近项目、笔记和文献继续，不用阶段标签替你判断研究进度。</p>
        </div>
        <button type="button" onClick={onCreateProject}>+ 新建项目</button>
      </header>

      <div className="home-metrics" aria-label="资料规模">
        <article><span>研究项目</span><strong>{projects.length.toString().padStart(2, "0")}</strong></article>
        <article><span>文献条目</span><strong>{totalPapers}</strong></article>
        <article><span>独立笔记</span><strong>{standaloneNotes.length}</strong></article>
        <p>规模信息只帮助判断资料量，不生成完成度或阶段结论。</p>
      </div>

      <div className="home-content-grid">
        <section className="home-panel home-project-panel">
          <header><div><span className="eyebrow">Recent projects</span><h2>最近编辑的项目</h2></div></header>
          <div className="home-project-grid">
            {recentProjects.map((project, index) => (
              <button type="button" className={`home-project-card tone-${index % 4}`} key={project.id} onClick={() => onOpenProject(project.id)}>
                <span>0{index + 1}</span>
                <strong>{project.name}</strong>
                <p>{project.description || "尚未填写项目说明。"}</p>
                <dl><div><dt>模块</dt><dd>{project.moduleCount}</dd></div><div><dt>文献</dt><dd>{project.paperCount}</dd></div></dl>
                <small>最近编辑 · {new Date(project.updatedAt).toLocaleDateString("zh-CN")}</small>
              </button>
            ))}
            {!recentProjects.length ? <div className="home-empty">建立第一个项目后，这里会成为继续工作的入口。</div> : null}
          </div>
        </section>

        <aside className="home-activity-stack">
          <section className="home-panel activity-panel">
            <header><div><span className="eyebrow">Recent notes</span><h2>最近打开或编辑的笔记</h2></div></header>
            {recentNotes.map((note) => (
              <button className="home-activity-row" type="button" key={note.id} onClick={() => onOpenNote(note.id)}>
                <i className="is-note">N</i><span><strong>{note.title}</strong><small>{compact(note.contentMd) || "空笔记"}</small></span><b>›</b>
              </button>
            ))}
            {!recentNotes.length ? <p className="home-empty compact">最近笔记将在这里出现。</p> : null}
          </section>

          <section className="home-panel activity-panel">
            <header><div><span className="eyebrow">Edited papers</span><h2>最近编辑的文献条目</h2></div></header>
            {recentPapers.map((paper) => (
              <button className="home-activity-row" type="button" key={paper.entityId} onClick={() => paper.paperId && onOpenPaper(paper.paperId, paper.projectIds[0] ?? null)}>
                <i>P</i><span><strong>{paper.paperTitle || paper.title}</strong><small>{compact(paper.snippet) || "打开论文工作台"}</small></span><b>›</b>
              </button>
            ))}
            {!recentPapers.length ? <p className="home-empty compact">导入或编辑文献后，这里会提供快捷入口。</p> : null}
          </section>
        </aside>
      </div>
    </section>
  );
}
