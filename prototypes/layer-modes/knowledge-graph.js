import { modules, notes, papers, relations } from "./mock-data.js";

const typeMeta = {
  module: { label: "模块", color: "#a98ad7" },
  paper: { label: "文献", color: "#75c8a0" },
  note: { label: "独立笔记", color: "#e0ad62" },
};

function graphItems() {
  return [
    ...modules.map((item) => ({ ...item, type: "module", label: item.title })),
    ...papers.map((item) => ({ ...item, type: "paper", label: item.translatedTitle })),
    ...notes.map((item) => ({ ...item, type: "note", label: item.title })),
  ];
}

export function renderKnowledgeGraph(root) {
  const items = graphItems();
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const degree = new Map(items.map((item) => [item.id, 0]));
  relations.forEach(([source, target]) => {
    degree.set(source, (degree.get(source) ?? 0) + 1);
    degree.set(target, (degree.get(target) ?? 0) + 1);
  });
  const maxDegree = Math.max(...degree.values());

  const sizeFor = (item) => {
    const base = item.type === "module" ? 48 : item.type === "note" ? 34 : 30;
    const step = item.type === "module" ? 8 : 7;
    return base + item.importance * step;
  };

  root.innerHTML = `
    <section class="mode-page graph-page">
      <header class="mode-heading compact-heading graph-heading">
        <div>
          <span class="eyebrow">INDEPENDENT MODE / PROJECT + MODULE</span>
          <h2>深海生物能量网络 · 融合图谱</h2>
          <p>图谱是一种独立显示模式，不再等同于项目层或模块层。</p>
        </div>
        <div class="graph-encoding">
          <span><i class="legend-size"></i>大小 = 重要度</span>
          <span><i class="legend-light"></i>亮度 = 关联度</span>
          ${Object.entries(typeMeta).map(([type, meta]) => `<span><i style="background:${meta.color}"></i>${meta.label}</span>`).join("")}
        </div>
      </header>

      <div class="graph-toolbar">
        <div class="filter-group type-filters">
          ${Object.entries(typeMeta).map(([type, meta]) => `<button class="is-active" type="button" data-type="${type}"><i style="background:${meta.color}"></i>${meta.label}</button>`).join("")}
        </div>
        <div class="graph-actions">
          <button class="quiet-button" type="button" id="toggle-labels">始终显示名称：关</button>
          <button class="icon-button" type="button" id="zoom-out" aria-label="缩小">−</button>
          <span id="zoom-value">100%</span>
          <button class="icon-button" type="button" id="zoom-in" aria-label="放大">＋</button>
          <button class="quiet-button" type="button" id="center-graph">居中</button>
        </div>
      </div>

      <div class="graph-viewport" tabindex="0">
        <div class="graph-scene">
          <svg class="graph-edges" viewBox="0 0 1000 650" aria-hidden="true">
            ${relations.map(([source, target, label], index) => {
              const from = itemMap.get(source);
              const to = itemMap.get(target);
              if (!from || !to) return "";
              return `<line data-edge="${index}" data-source="${source}" data-target="${target}" x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}"><title>${label}</title></line>`;
            }).join("")}
          </svg>
          ${items.map((item) => {
            const normalizedDegree = (degree.get(item.id) ?? 0) / maxDegree;
            const size = sizeFor(item);
            return `
              <button
                class="graph-node type-${item.type}"
                type="button"
                data-node="${item.id}"
                data-type="${item.type}"
                style="--x:${item.x}px;--y:${item.y}px;--node-size:${size}px;--node-color:${typeMeta[item.type].color};--relation:${normalizedDegree.toFixed(2)}"
                aria-label="${typeMeta[item.type].label}：${item.label}，重要度 ${item.importance}，关联 ${degree.get(item.id)} 项"
              >
                <span class="graph-node-core"><i></i></span>
                <span class="graph-node-label">${item.label}<small>${typeMeta[item.type].label} · 重要度 ${item.importance} · ${degree.get(item.id)} 条关联</small></span>
              </button>
            `;
          }).join("")}
        </div>
        <div class="graph-empty-tip">拖动空白区域平移 · 点击空白取消选择 · 滚轮缩放 · 悬浮查看名称</div>
      </div>
    </section>
  `;

  const viewport = root.querySelector(".graph-viewport");
  const scene = root.querySelector(".graph-scene");
  const nodeElements = [...root.querySelectorAll(".graph-node")];
  const edgeElements = [...root.querySelectorAll(".graph-edges line")];
  const typeButtons = [...root.querySelectorAll("[data-type].is-active")];
  const enabledTypes = new Set(Object.keys(typeMeta));
  let showLabels = false;
  let selectedId = null;
  let scale = 1;
  let panX = 0;
  let panY = 0;
  let panning = null;

  const applyTransform = () => {
    scene.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
    root.querySelector("#zoom-value").textContent = `${Math.round(scale * 100)}%`;
  };

  const updateVisibility = () => {
    nodeElements.forEach((node) => node.classList.toggle("is-filtered", !enabledTypes.has(node.dataset.type)));
    edgeElements.forEach((edge) => {
      const source = root.querySelector(`[data-node="${edge.dataset.source}"]`);
      const target = root.querySelector(`[data-node="${edge.dataset.target}"]`);
      edge.classList.toggle("is-filtered", source.classList.contains("is-filtered") || target.classList.contains("is-filtered"));
    });
  };

  const clearEmphasis = () => {
    nodeElements.forEach((node) => node.classList.remove("is-related", "is-dimmed", "is-hovered"));
    edgeElements.forEach((edge) => edge.classList.remove("is-active", "is-dimmed"));
  };

  const clearSelection = () => {
    selectedId = null;
    nodeElements.forEach((node) => node.classList.remove("is-selected"));
    clearEmphasis();
  };

  const emphasize = (id, hovered = false) => {
    const neighbors = new Set([id]);
    edgeElements.forEach((edge) => {
      const incident = edge.dataset.source === id || edge.dataset.target === id;
      edge.classList.toggle("is-active", incident);
      edge.classList.toggle("is-dimmed", !incident);
      if (incident) {
        neighbors.add(edge.dataset.source);
        neighbors.add(edge.dataset.target);
      }
    });
    nodeElements.forEach((node) => {
      node.classList.toggle("is-related", node.dataset.node !== id && neighbors.has(node.dataset.node));
      node.classList.toggle("is-dimmed", !neighbors.has(node.dataset.node));
      node.classList.toggle("is-hovered", hovered && node.dataset.node === id);
    });
  };

  nodeElements.forEach((node) => {
    node.addEventListener("pointerenter", () => emphasize(node.dataset.node, true));
    node.addEventListener("pointerleave", () => {
      clearEmphasis();
      if (selectedId) emphasize(selectedId);
    });
    node.addEventListener("click", () => {
      selectedId = selectedId === node.dataset.node ? null : node.dataset.node;
      nodeElements.forEach((candidate) => candidate.classList.toggle("is-selected", candidate.dataset.node === selectedId));
      clearEmphasis();
      if (selectedId) emphasize(selectedId);
    });
  });

  typeButtons.forEach((button) => button.addEventListener("click", () => {
    const type = button.dataset.type;
    if (enabledTypes.has(type) && enabledTypes.size > 1) enabledTypes.delete(type);
    else enabledTypes.add(type);
    button.classList.toggle("is-active", enabledTypes.has(type));
    updateVisibility();
  }));

  root.querySelector("#toggle-labels").addEventListener("click", (event) => {
    showLabels = !showLabels;
    scene.classList.toggle("show-labels", showLabels);
    event.currentTarget.textContent = `始终显示名称：${showLabels ? "开" : "关"}`;
  });
  root.querySelector("#zoom-in").addEventListener("click", () => { scale = Math.min(1.65, scale + 0.12); applyTransform(); });
  root.querySelector("#zoom-out").addEventListener("click", () => { scale = Math.max(0.55, scale - 0.12); applyTransform(); });
  root.querySelector("#center-graph").addEventListener("click", () => { scale = 1; panX = 0; panY = 0; applyTransform(); });

  viewport.addEventListener("wheel", (event) => {
    event.preventDefault();
    scale = Math.max(0.55, Math.min(1.65, scale + (event.deltaY < 0 ? 0.09 : -0.09)));
    applyTransform();
  }, { passive: false });

  viewport.addEventListener("pointerdown", (event) => {
    if (event.target.closest(".graph-node")) return;
    panning = { x: event.clientX, y: event.clientY, panX, panY, moved: false };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("is-panning");
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!panning) return;
    const deltaX = event.clientX - panning.x;
    const deltaY = event.clientY - panning.y;
    if (Math.hypot(deltaX, deltaY) > 5) panning.moved = true;
    panX = panning.panX + deltaX;
    panY = panning.panY + deltaY;
    applyTransform();
  });
  viewport.addEventListener("pointerup", (event) => {
    if (!panning) return;
    const shouldClearSelection = !panning.moved;
    panning = null;
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
    viewport.classList.remove("is-panning");
    if (shouldClearSelection) clearSelection();
  });
  viewport.addEventListener("pointercancel", () => {
    panning = null;
    viewport.classList.remove("is-panning");
  });
}
