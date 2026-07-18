import { projects } from "./mock-data.js";

export function renderProjectAtlas(root) {
  root.innerHTML = `
    <section class="mode-page atlas-page">
      <header class="mode-heading">
        <div>
          <span class="eyebrow">LEVEL 00 / CANDIDATE</span>
          <h2>研究项目总览</h2>
          <p>总层先回答“接下来进入哪个项目”，关系分析由独立图谱模式承担。</p>
        </div>
        <div class="heading-actions">
          <button class="quiet-button is-active" type="button">最近使用</button>
          <button class="quiet-button" type="button">研究方向</button>
          <button class="primary-button" type="button">＋ 新建项目</button>
        </div>
      </header>

      <div class="atlas-summary">
        <article><span>活跃项目</span><strong>03</strong><small>1 个等待实验</small></article>
        <article><span>本周新增文献</span><strong>12</strong><small>来自 4 个 Collection</small></article>
        <article><span>待处理笔记</span><strong>09</strong><small>3 个尚未归类</small></article>
        <div class="atlas-callout"><span>设计问题</span><p>总层是否需要展示跨项目关系，还是只保留清晰的工作入口？</p></div>
      </div>

      <div class="project-card-grid">
        ${projects.map((project, index) => `
          <button class="project-card tone-${project.tone}${index === 0 ? " is-selected" : ""}" type="button" data-project="${project.id}">
            <span class="project-index">0${index + 1}</span>
            <span class="project-status"><i></i>${project.status}</span>
            <strong>${project.name}</strong>
            <p>${project.summary}</p>
            <span class="project-metrics">
              <span><b>${project.modules}</b> 模块</span>
              <span><b>${project.papers}</b> 文献</span>
              <span><b>${project.notes}</b> 笔记</span>
            </span>
            <span class="project-progress"><i style="width:${project.progress}%"></i></span>
            <span class="project-footer"><span>${project.progress}% 梳理完成</span><span>${project.updated}</span></span>
          </button>
        `).join("")}
      </div>
    </section>
  `;

  const cards = [...root.querySelectorAll(".project-card")];
  cards.forEach((card) => card.addEventListener("click", () => {
    cards.forEach((item) => item.classList.toggle("is-selected", item === card));
  }));
}
