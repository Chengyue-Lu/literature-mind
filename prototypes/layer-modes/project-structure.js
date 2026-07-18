import { modules, notes, papers } from "./mock-data.js";

function titleList(items, type) {
  if (!items.length) return `<span class="tree-empty">暂无${type === "paper" ? "文献" : "笔记"}</span>`;
  return items.map((item) => `
    <button class="tree-item type-${type}" type="button" data-${type}="${item.id}">
      <i>${type === "paper" ? "P" : "N"}</i>
      <span><strong>${type === "paper" ? item.translatedTitle : item.title}</strong>${type === "paper" ? `<small>${item.authors} · ${item.year}</small>` : `<small>${item.content}</small>`}</span>
      <b>›</b>
    </button>
  `).join("");
}

export function renderProjectStructure(root) {
  root.innerHTML = `
    <section class="mode-page structure-page">
      <header class="mode-heading compact-heading">
        <div>
          <span class="eyebrow">LEVEL 01 / PROJECT STRUCTURE</span>
          <h2>深海生物能量网络</h2>
          <p>模块是结构节点；展开后直接列出该模块的全部文献标题与笔记标题。</p>
        </div>
        <div class="heading-actions">
          <button class="quiet-button" type="button" id="collapse-all">折叠全部模块</button>
          <button class="primary-button" type="button">＋ 新建模块</button>
        </div>
      </header>

      <div class="structure-stage">
        <aside class="structure-overview">
          <span class="eyebrow">PROJECT ROOT</span>
          <h3>从能量来源到群落稳定性</h3>
          <p>建立“环境能量输入—代谢路径—群落功能”之间可检验的证据链。</p>
          <dl>
            <div><dt>模块</dt><dd>${modules.length}</dd></div>
            <div><dt>示例文献</dt><dd>${papers.length}</dd></div>
            <div><dt>示例笔记</dt><dd>${notes.length}</dd></div>
          </dl>
          <button class="project-note-entry" type="button"><i>N</i><span><small>项目级笔记</small><strong>研究边界与术语约定</strong></span><b>›</b></button>
        </aside>

        <div class="structure-connector" aria-hidden="true"><i></i></div>
        <div class="module-tree">
          ${modules.map((module, index) => {
            const modulePapers = papers.filter((paper) => paper.module === module.id);
            const moduleNotes = notes.filter((note) => note.module === module.id);
            return `
              <article class="module-branch" data-module="${module.id}">
                <button class="module-branch-card" type="button" aria-expanded="true">
                  <span class="branch-order">0${index + 1}</span>
                  <span class="branch-main"><strong>${module.title}</strong><small>${module.subtitle}</small></span>
                  <span class="branch-counts">${modulePapers.length} 文献 · ${moduleNotes.length} 笔记</span>
                  <span class="branch-toggle">−</span>
                </button>
                <div class="module-branch-detail">
                  <section class="tree-title-group">
                    <header><span>文献</span><small>${modulePapers.length}</small></header>
                    <div>${titleList(modulePapers, "paper")}</div>
                  </section>
                  <section class="tree-title-group">
                    <header><span>独立笔记</span><small>${moduleNotes.length}</small></header>
                    <div>${titleList(moduleNotes, "note")}</div>
                  </section>
                  <button class="enter-module" type="button">进入模块证据板 →</button>
                </div>
              </article>
            `;
          }).join("")}
        </div>
      </div>
    </section>
  `;

  const branches = [...root.querySelectorAll(".module-branch")];
  const setCollapsed = (branch, collapsed) => {
    branch.classList.toggle("is-collapsed", collapsed);
    const button = branch.querySelector(".module-branch-card");
    button.setAttribute("aria-expanded", String(!collapsed));
    branch.querySelector(".branch-toggle").textContent = collapsed ? "+" : "−";
  };

  branches.forEach((branch) => branch.querySelector(".module-branch-card").addEventListener("click", () => {
    setCollapsed(branch, !branch.classList.contains("is-collapsed"));
  }));

  root.querySelector("#collapse-all").addEventListener("click", (event) => {
    const collapse = branches.some((branch) => !branch.classList.contains("is-collapsed"));
    branches.forEach((branch) => setCollapsed(branch, collapse));
    event.currentTarget.textContent = collapse ? "展开全部模块" : "折叠全部模块";
  });

  root.querySelectorAll(".enter-module").forEach((button) => button.addEventListener("click", () => {
    document.querySelector("[data-view='evidence']").click();
  }));

  root.querySelector("[data-paper='p5']").addEventListener("click", () => {
    document.querySelector("[data-view='paper']").click();
  });
}
