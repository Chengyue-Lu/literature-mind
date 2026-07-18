import { renderProjectAtlas } from "./project-atlas.js";
import { renderProjectStructure } from "./project-structure.js";
import { renderEvidenceBoard } from "./evidence-board.js";
import { renderKnowledgeGraph } from "./knowledge-graph.js";
import { renderPaperWorkbench } from "./paper-workbench.js";

const root = document.querySelector("#prototype-root");
const hint = document.querySelector("#mode-hint");
const currentViewLabel = document.querySelector("#current-view-label");
const navigationItems = [...document.querySelectorAll("[data-view]")];
const settings = document.querySelector("#display-settings");
const settingsScrim = document.querySelector("#settings-scrim");
const settingsTrigger = document.querySelector("#open-settings");

const modes = {
  atlas: {
    label: "首页",
    render: renderProjectAtlas,
    hint: "首页只提供继续工作的入口：最近项目、最近笔记和最近编辑文献。",
  },
  structure: {
    label: "项目结构",
    render: renderProjectStructure,
    hint: "项目结构层展开模块下的全部文献与独立笔记，保持清晰的父子关系。",
  },
  evidence: {
    label: "文献证据板",
    render: renderEvidenceBoard,
    hint: "模块层按研究角色组织论文，并容纳关联或独立笔记。",
  },
  graph: {
    label: "融合图谱",
    render: renderKnowledgeGraph,
    hint: "独立图谱模式：大小=重要度，亮度=关联度，颜色=对象类型。",
  },
  paper: {
    label: "论文工作台",
    render: renderPaperWorkbench,
    hint: "论文工作台覆盖阅读、证据提炼、笔记与局部关系，替代旧文献详情。",
  },
};

let cleanup = null;

function activate(viewName, updateHash = true) {
  const resolvedName = modes[viewName] ? viewName : "atlas";
  const mode = modes[resolvedName];
  if (cleanup) cleanup();
  root.replaceChildren();
  cleanup = mode.render(root) ?? null;
  hint.textContent = mode.hint;
  currentViewLabel.textContent = mode.label;
  navigationItems.forEach((item) => {
    const active = item.dataset.view === resolvedName;
    item.classList.toggle("is-active", active);
    item.setAttribute("aria-current", active ? "page" : "false");
  });
  if (updateHash) history.replaceState(null, "", `#${resolvedName}`);
}

function setSettingsOpen(open) {
  settings.hidden = !open;
  settingsScrim.hidden = !open;
  settingsTrigger.setAttribute("aria-expanded", String(open));
}

navigationItems.forEach((item) => {
  item.addEventListener("click", () => activate(item.dataset.view));
});

settingsTrigger.addEventListener("click", () => setSettingsOpen(settings.hidden));
document.querySelector("#close-settings").addEventListener("click", () => setSettingsOpen(false));
settingsScrim.addEventListener("click", () => setSettingsOpen(false));

const scaleButtons = [...document.querySelectorAll(".segmented-control [data-scale]")];
const densityButtons = [...document.querySelectorAll(".segmented-control [data-density]")];

scaleButtons.forEach((button) => {
  button.setAttribute("aria-pressed", String(button.classList.contains("is-active")));
  button.addEventListener("click", () => {
    document.body.dataset.uiScale = button.dataset.scale;
    scaleButtons.forEach((candidate) => {
      const active = candidate === button;
      candidate.classList.toggle("is-active", active);
      candidate.setAttribute("aria-pressed", String(active));
    });
  });
});

densityButtons.forEach((button) => {
  button.setAttribute("aria-pressed", String(button.classList.contains("is-active")));
  button.addEventListener("click", () => {
    document.body.dataset.density = button.dataset.density;
    densityButtons.forEach((candidate) => {
      const active = candidate === button;
      candidate.classList.toggle("is-active", active);
      candidate.setAttribute("aria-pressed", String(active));
    });
  });
});

document.querySelector("#collapse-sidebar").addEventListener("click", (event) => {
  const collapsed = document.body.classList.toggle("sidebar-is-collapsed");
  event.currentTarget.setAttribute("aria-expanded", String(!collapsed));
  event.currentTarget.setAttribute("aria-label", collapsed ? "展开侧栏" : "收起侧栏");
  event.currentTarget.querySelector("span").textContent = collapsed ? "›" : "‹";
  event.currentTarget.querySelector("b").textContent = collapsed ? "展开侧栏" : "收起侧栏";
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setSettingsOpen(false);
});

activate(location.hash.slice(1) || "atlas", false);
