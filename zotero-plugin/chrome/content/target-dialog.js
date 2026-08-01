"use strict";

const rawArguments = window.arguments?.[0];
const dialogArguments = rawArguments?.wrappedJSObject ?? rawArguments ?? {};
const projects = Array.isArray(dialogArguments.projects) ? dialogArguments.projects : [];
const content = dialogArguments.content && typeof dialogArguments.content === "object"
  ? dialogArguments.content
  : null;
const directPaper = dialogArguments.directPaper && typeof dialogArguments.directPaper === "object"
  ? dialogArguments.directPaper
  : null;
const nodesByKey = new Map();
const parentByKey = new Map();
const pathByKey = new Map();
const expanded = new Set();
let selectedKey = "";
let filterText = "";
let selectedContentMode = "original";
let selectedEntryType = "reference_idea";
let selectedEntryTitle = "";

function targetKey(node) {
  return `${node.projectId}:${node.moduleId || ""}`;
}

function indexNode(node, parentKey, path) {
  const key = targetKey(node);
  const nextPath = [...path, node.kind === "project" ? "项目根" : node.name];
  nodesByKey.set(key, node);
  parentByKey.set(key, parentKey);
  pathByKey.set(key, nextPath);
  for (const child of node.children ?? []) {
    indexNode(child, key, node.kind === "project" ? [node.name] : nextPath);
  }
}

for (const project of projects) {
  indexNode(project, null, [project.name]);
}

function expandAncestors(key) {
  let parent = parentByKey.get(key);
  while (parent) {
    expanded.add(parent);
    parent = parentByKey.get(parent);
  }
}

function normalizedSearchText(node) {
  return `${node.name} ${(pathByKey.get(targetKey(node)) ?? []).join(" ")}`.toLocaleLowerCase();
}

function nodeMatches(node) {
  if (!filterText) return true;
  if (normalizedSearchText(node).includes(filterText)) return true;
  return (node.children ?? []).some(nodeMatches);
}

function setSelected(key, focus = false) {
  if (!nodesByKey.has(key)) return;
  selectedKey = key;
  const path = pathByKey.get(key) ?? [];
  document.getElementById("selection-label").textContent = path.join(" / ");
  for (const row of document.querySelectorAll(".target-row")) {
    const selected = row.dataset.key === key;
    row.classList.toggle("is-selected", selected);
    row.setAttribute("aria-selected", selected ? "true" : "false");
  }
  if (focus) {
    document.querySelector(`.target-option[data-key="${CSS.escape(key)}"]`)?.focus();
  }
}

function renderNode(node, depth, container) {
  if (!nodeMatches(node)) return;
  const key = targetKey(node);
  const children = node.children ?? [];
  const searchExpanded = Boolean(filterText);
  const isExpanded = searchExpanded || expanded.has(key);

  const row = document.createElement("div");
  row.className = `target-row${selectedKey === key ? " is-selected" : ""}`;
  row.dataset.key = key;
  row.style.setProperty("--depth", String(depth));
  row.setAttribute("role", "treeitem");
  row.setAttribute("aria-level", String(depth + 1));
  row.setAttribute("aria-selected", selectedKey === key ? "true" : "false");
  if (children.length) row.setAttribute("aria-expanded", isExpanded ? "true" : "false");

  const expander = document.createElement("button");
  expander.className = `target-expander${children.length ? "" : " is-empty"}`;
  expander.type = "button";
  expander.textContent = isExpanded ? "▾" : "▸";
  expander.title = isExpanded ? "折叠" : "展开";
  expander.tabIndex = -1;
  expander.addEventListener("click", () => {
    if (expanded.has(key)) expanded.delete(key);
    else expanded.add(key);
    renderTree();
    setSelected(selectedKey, true);
  });

  const option = document.createElement("button");
  option.className = "target-option";
  option.type = "button";
  option.dataset.key = key;
  option.innerHTML = `
    <span class="folder" aria-hidden="true">${node.kind === "project" ? "🗂️" : "📁"}</span>
    <span class="name"></span>
    <small>${node.kind === "project" ? "项目根" : "模块"}</small>
  `;
  option.querySelector(".name").textContent = node.name;
  option.addEventListener("click", () => setSelected(key));
  option.addEventListener("dblclick", () => {
    setSelected(key);
    confirmSelection();
  });

  row.append(expander, option);
  container.append(row);
  if (isExpanded) {
    for (const child of children) renderNode(child, depth + 1, container);
  }
}

function renderTree() {
  const tree = document.getElementById("target-tree");
  if (directPaper) {
    tree.hidden = true;
    document.getElementById("empty-state").hidden = true;
    return;
  }
  tree.replaceChildren();
  for (const project of projects) renderNode(project, 0, tree);
  const empty = !tree.childElementCount;
  tree.hidden = empty;
  document.getElementById("empty-state").hidden = !empty;
  const hasExpanded = [...expanded].some((key) => nodesByKey.get(key)?.children?.length);
  const toggle = document.getElementById("toggle-all");
  toggle.textContent = hasExpanded ? "⌃" : "⌄";
  toggle.title = hasExpanded ? "折叠全部项目" : "展开全部项目";
}

function confirmSelection() {
  if (directPaper) {
    dialogArguments.confirmed = true;
    if (content) {
      dialogArguments.contentMode = selectedContentMode;
      dialogArguments.entryType = selectedEntryType;
      dialogArguments.entryTitle = selectedEntryTitle;
    }
    window.close();
    return;
  }
  const selected = nodesByKey.get(selectedKey);
  if (!selected) return;
  dialogArguments.result = {
    projectId: selected.projectId,
    moduleId: selected.moduleId || null,
  };
  if (content) {
    dialogArguments.contentMode = selectedContentMode;
    dialogArguments.entryType = selectedEntryType;
    dialogArguments.entryTitle = selectedEntryTitle;
  }
  window.close();
}

function initializeDirectPaper() {
  if (!directPaper) return;
  document.querySelector(".target-dialog").classList.add("is-direct");
  document.getElementById("direct-paper").hidden = false;
  document.getElementById("direct-paper-title").textContent =
    String(directPaper.paperTitle || "当前文献");
  document.querySelector(".destination-bar").hidden = true;
  document.getElementById("target-filter").hidden = true;
  document.querySelector(".target-hint").hidden = true;
}

function initializeContentPicker() {
  if (!content) return;
  document.querySelector(".target-dialog").classList.add("has-excerpt");
  document.getElementById("excerpt-section").hidden = false;

  const originalText = String(content.originalText || "").trim();
  const translationText = String(content.translationText || "").trim();
  document.getElementById("original-preview").textContent = originalText;
  document.getElementById("translation-preview").textContent =
    translationText || "暂无译文";
  document.getElementById("translation-preview-card").classList.toggle(
    "is-unavailable",
    !translationText,
  );
  document.getElementById("translation-status").hidden = Boolean(translationText);
  const entryTitle = document.getElementById("entry-title");
  selectedEntryTitle = String(content.entryTitle || dialogArguments.entryTitle || "").trim();
  entryTitle.value = selectedEntryTitle;
  entryTitle.addEventListener("input", () => {
    selectedEntryTitle = entryTitle.value.trim();
  });

  const requestedMode = ["original", "translation", "bilingual"].includes(content.contentMode)
    ? content.contentMode
    : "original";
  selectedContentMode = translationText ? requestedMode : "original";
  for (const input of document.querySelectorAll('input[name="content-mode"]')) {
    const needsTranslation = input.value !== "original";
    input.disabled = needsTranslation && !translationText;
    input.checked = input.value === selectedContentMode;
    input.addEventListener("change", () => {
      if (input.checked) selectedContentMode = input.value;
    });
  }
  const allowedEntryTypes = [
    "reference_idea",
    "conclusion",
    "method",
    "data",
    "limitation",
    "question",
  ];
  selectedEntryType = allowedEntryTypes.includes(dialogArguments.entryType)
    ? dialogArguments.entryType
    : "reference_idea";
  const entryTypeLabels = {
    reference_idea: "参考思想",
    conclusion: "核心结论",
    method: "方法",
    data: "数据与证据",
    limitation: "局限与待解决问题",
    question: "研究问题",
  };
  const entryType = document.getElementById("entry-type");
  const entryTypeLabel = document.getElementById("entry-type-label");
  const entryTypeMenu = document.getElementById("entry-type-menu");
  const entryTypeOptions = [...entryTypeMenu.querySelectorAll("[data-value]")];

  const closeEntryTypeMenu = (focusTrigger = false) => {
    entryTypeMenu.hidden = true;
    entryType.setAttribute("aria-expanded", "false");
    if (focusTrigger) entryType.focus();
  };
  const setEntryType = (value) => {
    if (!allowedEntryTypes.includes(value)) return;
    selectedEntryType = value;
    entryTypeLabel.textContent = entryTypeLabels[value];
    for (const option of entryTypeOptions) {
      option.setAttribute("aria-selected", option.dataset.value === value ? "true" : "false");
    }
  };

  setEntryType(selectedEntryType);
  entryType.addEventListener("click", () => {
    const opening = entryTypeMenu.hidden;
    entryTypeMenu.hidden = !opening;
    entryType.setAttribute("aria-expanded", opening ? "true" : "false");
    if (opening) {
      entryTypeOptions.find((option) => option.dataset.value === selectedEntryType)?.focus();
    }
  });
  for (const option of entryTypeOptions) {
    option.addEventListener("click", () => {
      setEntryType(option.dataset.value);
      closeEntryTypeMenu(true);
    });
  }
  document.addEventListener("click", (event) => {
    if (!entryTypeMenu.hidden && !document.getElementById("entry-type-picker").contains(event.target)) {
      closeEntryTypeMenu();
    }
  });
  entryTypeMenu.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const activeIndex = entryTypeOptions.indexOf(document.activeElement);
    const offset = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (activeIndex + offset + entryTypeOptions.length) % entryTypeOptions.length;
    entryTypeOptions[nextIndex].focus();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !entryTypeMenu.hidden) {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeEntryTypeMenu(true);
    }
  }, true);
}

function initialize() {
  const requestedKey = String(dialogArguments.lastTarget || "");
  selectedKey = nodesByKey.has(requestedKey)
    ? requestedKey
    : projects.length
      ? targetKey(projects[0])
      : "";
  if (selectedKey) expandAncestors(selectedKey);

  document.getElementById("target-filter").addEventListener("input", (event) => {
    filterText = event.target.value.trim().toLocaleLowerCase();
    renderTree();
    setSelected(selectedKey);
  });
  document.getElementById("toggle-all").addEventListener("click", () => {
    const expandableKeys = [...nodesByKey]
      .filter(([, node]) => node.children?.length)
      .map(([key]) => key);
    if (expandableKeys.some((key) => expanded.has(key))) expanded.clear();
    else for (const key of expandableKeys) expanded.add(key);
    renderTree();
    setSelected(selectedKey, true);
  });
  document.getElementById("cancel-button").addEventListener("click", () => window.close());
  document.getElementById("target-form").addEventListener("submit", (event) => {
    event.preventDefault();
    confirmSelection();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") window.close();
  });

  initializeDirectPaper();
  initializeContentPicker();
  renderTree();
  if (selectedKey) setSelected(selectedKey);
  if (directPaper) {
    document.querySelector('input[name="content-mode"]:checked')?.focus();
  } else {
    document.getElementById("target-filter").focus();
  }
}

document.addEventListener("DOMContentLoaded", initialize, { once: true });
