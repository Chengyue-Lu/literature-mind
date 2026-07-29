import { useEffect, useMemo, useState } from "react";

import type { StandaloneNote } from "../../types/knowledge";
import type { RecentPaper } from "../../types/localSearch";
import type { Project } from "../../types/workspace";
import { searchApi } from "../search/searchApi";

interface WorkspaceHomeProps {
  projects: Project[];
  standaloneNotes: StandaloneNote[];
  refreshRevision?: number;
  onCreateProject: () => void;
  onOpenProject: (projectId: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenPaper: (paperId: string, projectId: string | null) => void;
}

function compact(value: string, limit = 88) {
  const normalized = value.replace(/[#>*_`~\[\]]/g, "").replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, limit)}…` : normalized;
}

export function WorkspaceHome({
  projects,
  standaloneNotes,
  refreshRevision = 0,
  onCreateProject,
  onOpenProject,
  onOpenNote,
  onOpenPaper,
}: WorkspaceHomeProps) {
  const [recentPapers, setRecentPapers] = useState<RecentPaper[]>([]);

  useEffect(() => {
    let cancelled = false;
    void searchApi.listRecentPapers(5)
      .then((response) => { if (!cancelled) setRecentPapers(response); })
      .catch(() => { if (!cancelled) setRecentPapers([]); });
    return () => { cancelled = true; };
  }, [refreshRevision]);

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
          <p>从最近项目、笔记和文献继续。</p>
        </div>
        <button type="button" onClick={onCreateProject}>+ 新建项目</button>
      </header>

      <div className="home-metrics" aria-label="资料规模">
        <article><span>研究项目</span><strong>{projects.length.toString().padStart(2, "0")}</strong></article>
        <article><span>文献条目</span><strong>{totalPapers}</strong></article>
        <article><span>独立笔记</span><strong>{standaloneNotes.length}</strong></article>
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
          </section>

          <section className="home-panel activity-panel">
            <header><div><span className="eyebrow">Edited papers</span><h2>最近编辑的文献条目</h2></div></header>
            {recentPapers.map((paper) => (
              <button className="home-activity-row" type="button" key={paper.paperId} onClick={() => onOpenPaper(paper.paperId, paper.projectIds[0] ?? null)}>
                <i>P</i><span><strong>{paper.title}</strong><small>{compact(paper.snippet)}</small></span><b>›</b>
              </button>
            ))}
          </section>
        </aside>
      </div>
    </section>
  );
}
