import { renderProjectAtlas } from "./project-atlas.js";
import { renderProjectStructure } from "./project-structure.js";
import { renderEvidenceBoard } from "./evidence-board.js";
import { renderKnowledgeGraph } from "./knowledge-graph.js";
import { renderPaperWorkbench } from "./paper-workbench.js";

const root = document.querySelector("#prototype-root");
const hint = document.querySelector("#mode-hint");
const tabs = [...document.querySelectorAll("[data-view]")];

const modes = {
  atlas: {
    render: renderProjectAtlas,
    hint: "总层候选：强调选择、比较和最近进展，不承担复杂关系分析。",
  },
  structure: {
    render: renderProjectStructure,
    hint: "项目层候选：突出模块父子关系，跨模块关系按需显示。",
  },
  evidence: {
    render: renderEvidenceBoard,
    hint: "模块层主候选：以研究角色组织论文，并容纳关联或独立笔记。",
  },
  graph: {
    render: renderKnowledgeGraph,
    hint: "独立图谱模式：大小=重要度，亮度=关联度，颜色=对象类型。",
  },
  paper: {
    render: renderPaperWorkbench,
    hint: "论文伪子层：以阅读、证据提炼和研究结论为中心。",
  },
};

let cleanup = null;

function activate(viewName, updateHash = true) {
  const mode = modes[viewName] ?? modes.evidence;
  if (cleanup) cleanup();
  root.replaceChildren();
  cleanup = mode.render(root) ?? null;
  hint.textContent = mode.hint;
  tabs.forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === viewName));
  if (updateHash) history.replaceState(null, "", `#${viewName}`);
}

tabs.forEach((tab) => {
  tab.addEventListener("click", () => activate(tab.dataset.view));
});

activate(location.hash.slice(1) || "evidence", false);
