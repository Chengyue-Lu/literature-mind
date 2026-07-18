import { modules } from "./mock-data.js";

export function renderProjectStructure(root) {
  root.innerHTML = `
    <section class="mode-page structure-page">
      <header class="mode-heading compact-heading">
        <div>
          <span class="eyebrow">LEVEL 01 / STRUCTURE CANDIDATE</span>
          <h2>深海生物能量网络</h2>
          <p>只表达项目与模块结构；论文不在这一层铺开。</p>
        </div>
        <div class="heading-actions">
          <button class="quiet-button" type="button" id="collapse-all">折叠次级内容</button>
          <button class="primary-button" type="button">＋ 新建模块</button>
        </div>
      </header>

      <div class="structure-stage">
        <aside class="structure-overview">
          <span class="eyebrow">PROJECT ROOT</span>
          <h3>从能量来源到群落稳定性</h3>
          <p>建立“环境能量输入—代谢路径—群落功能”之间可检验的证据链。</p>
          <dl>
            <div><dt>模块</dt><dd>03</dd></div>
            <div><dt>文献</dt><dd>28</dd></div>
            <div><dt>研究缺口</dt><dd>04</dd></div>
          </dl>
        </aside>

        <div class="structure-line" aria-hidden="true"></div>
        <div class="module-tree">
          ${modules.map((module, index) => `
            <article class="module-branch" data-module="${module.id}">
              <button class="module-branch-card" type="button" aria-expanded="true">
                <span class="branch-order">0${index + 1}</span>
                <span class="branch-main"><strong>${module.title}</strong><small>${module.subtitle}</small></span>
                <span class="branch-state">${module.status}</span>
                <span class="branch-toggle">−</span>
              </button>
              <div class="module-branch-detail">
                <span><b>${module.count}</b> 篇文献</span>
                <span><b>${module.noteCount}</b> 条笔记</span>
                <button type="button">进入模块 →</button>
              </div>
            </article>
          `).join("")}
        </div>
      </div>

      <div class="structure-note">
        <span>项目级独立笔记</span>
        <strong>研究边界与术语约定</strong>
        <p>悬挂在项目结构旁，不伪装成模块，也不会挤入模块父子链。</p>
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
    event.currentTarget.textContent = collapse ? "展开次级内容" : "折叠次级内容";
  });
}
