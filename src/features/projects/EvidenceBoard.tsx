import type { StandaloneNote } from "../../types/knowledge";
import type { GraphNode, ProjectGraph, ResearchModule } from "../../types/workspace";
import { paperDisplayLabel, type TitleLanguage } from "../graph/graphModel";

const lanes = [
  { id: "background", title: "背景与综述", description: "概念边界、背景材料与支持性研究" },
  { id: "method", title: "方法与设计", description: "方法、数据来源与可复用实验设计" },
  { id: "evidence", title: "关键证据", description: "直接支撑当前研究判断的核心材料" },
  { id: "gap", title: "争议与缺口", description: "比较、验证、候选方向与独立笔记" },
] as const;

function laneForRole(role: string | undefined) {
  if (["method", "data"].includes(role ?? "")) return "method";
  if (role === "core") return "evidence";
  if (["validation", "comparison", "candidate"].includes(role ?? "")) return "gap";
  return "background";
}

interface EvidenceBoardProps {
  graph: ProjectGraph;
  modules: ResearchModule[];
  activeModuleId: string;
  notes: StandaloneNote[];
  titleLanguage: TitleLanguage;
  onModuleChange: (moduleId: string) => void;
  onOpenPaper: (paper: GraphNode) => void;
  onOpenNote: (noteId: string) => void;
  onShowGraph: () => void;
  onAddZoteroPaper: () => void;
  onAddFromLibrary: () => void;
}

export function EvidenceBoard({ graph, modules, activeModuleId, notes, titleLanguage, onModuleChange, onOpenPaper, onOpenNote, onShowGraph, onAddZoteroPaper, onAddFromLibrary }: EvidenceBoardProps) {
  const module = modules.find((item) => item.id === activeModuleId);
  const papers = graph.nodes.filter((node) => node.nodeType === "paper" && node.moduleIds.includes(activeModuleId));
  const scopedNotes = notes.filter((note) => note.projectId === graph.projectId && note.moduleId === activeModuleId);

  return (
    <section className="evidence-board-view">
      <header className="workspace-page-heading">
        <div><span className="eyebrow">Level 02 / evidence board</span><h1>{module?.name ?? "选择研究模块"}</h1><p>按文献在当前项目中的研究角色组织，而不是先铺开全部关系线。</p></div>
        <div className="heading-actions"><select aria-label="选择模块" value={activeModuleId} onChange={(event) => onModuleChange(event.target.value)}>{modules.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><button className="secondary" type="button" onClick={onShowGraph}>查看融合图谱</button></div>
      </header>
      <div className="evidence-actions"><span>{papers.length} 篇文献 · {scopedNotes.length} 条独立笔记</span><div><button className="secondary" type="button" onClick={onAddFromLibrary}>从总文献库添加</button><button type="button" onClick={onAddZoteroPaper}>+ Zotero 文献</button></div></div>
      <div className="formal-evidence-board">
        {lanes.map((lane, index) => {
          const lanePapers = papers.filter((paper) => laneForRole(paper.projectRole) === lane.id);
          const laneNotes = lane.id === "gap" ? scopedNotes : [];
          return <section className="formal-evidence-lane" key={lane.id}><header><span>0{index + 1}</span><h2>{lane.title}</h2><small>{lanePapers.length + laneNotes.length}</small></header><p>{lane.description}</p><div>{lanePapers.map((paper) => <button className="evidence-paper-card" type="button" key={paper.refId} onClick={() => onOpenPaper(paper)}><span>PAPER · 重要度 {paper.importance ?? 3}</span><strong>{paperDisplayLabel(paper, titleLanguage).split("\n").slice(1).join(" ") || paper.title}</strong><small>{paper.label.split("\n")[0]}{paper.hasPdf ? " · PDF" : ""}</small></button>)}{laneNotes.map((note) => <button className="evidence-paper-card is-note" type="button" key={note.id} onClick={() => onOpenNote(note.id)}><span>INDEPENDENT NOTE</span><strong>{note.title}</strong><small>{note.contentMd.replace(/[#>*_`~\[\]]/g, "").slice(0, 72) || "空笔记"}</small></button>)}{!lanePapers.length && !laneNotes.length ? <div className="evidence-lane-empty">此分栏暂无内容</div> : null}</div></section>;
        })}
      </div>
    </section>
  );
}
