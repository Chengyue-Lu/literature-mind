import { projects, recentNotes, recentPapers } from "./mock-data.js";

function projectCard(project, index) {
  return `
    <button class="project-card tone-${project.tone}${index === 0 ? " is-selected" : ""}" type="button" data-project="${project.id}">
      <span class="project-index">0${index + 1}</span>
      <strong>${project.name}</strong>
      <p>${project.summary}</p>
      <span class="project-metrics">
        <span><b>${project.modules}</b> 模块</span>
        <span><b>${project.papers}</b> 文献</span>
        <span><b>${project.notes}</b> 笔记</span>
      </span>
      <span class="project-footer"><span>最近编辑</span><time>${project.updated}</time></span>
    </button>
  `;
}

function activityRow(item, type) {
  return `
    <button type="button" class="activity-row" data-${type}="${item.id}">
      <span class="activity-kind ${type}">${type === "note" ? "N" : "P"}</span>
      <span class="activity-main">
        <strong>${item.title}</strong>
        <small>${type === "note" ? item.preview : item.source}</small>
        <em>${item.context}</em>
      </span>
      <time>${item.updated}</time>
    </button>
  `;
}

export function renderProjectAtlas(root) {
  root.innerHTML = `
    <section class="mode-page atlas-page">
      <header class="mode-heading home-heading">
        <div>
          <span class="eyebrow">HOME / CONTINUE WORKING</span>
          <h2>继续上次的研究</h2>
          <p>首页只保留高频入口和最近编辑事件，不用状态标签替你判断研究进度。</p>
        </div>
        <button class="primary-button" type="button">＋ 新建项目</button>
      </header>

      <div class="home-stat-row" aria-label="资料总览">
        <article><span>研究项目</span><strong>${String(projects.length).padStart(2, "0")}</strong></article>
        <article><span>文献条目</span><strong>${projects.reduce((sum, project) => sum + project.papers, 0)}</strong></article>
        <article><span>独立笔记</span><strong>${projects.reduce((sum, project) => sum + project.notes, 0)}</strong></article>
        <p>数字只提供资料规模，不生成“完成度”或阶段判断。</p>
      </div>

      <div class="home-dashboard">
        <section class="home-projects">
          <header class="section-heading">
            <div><span class="eyebrow">RECENT PROJECTS</span><h3>最近打开的项目</h3></div>
            <button type="button">查看全部</button>
          </header>
          <div class="project-card-grid">
            ${projects.map(projectCard).join("")}
          </div>
        </section>

        <aside class="home-activity">
          <section class="activity-panel">
            <header class="section-heading">
              <div><span class="eyebrow">RECENT NOTES</span><h3>最近打开的笔记</h3></div>
              <button type="button">全部笔记</button>
            </header>
            <div class="activity-list">${recentNotes.map((item) => activityRow(item, "note")).join("")}</div>
          </section>

          <section class="activity-panel">
            <header class="section-heading">
              <div><span class="eyebrow">EDITED PAPERS</span><h3>最近编辑的文献条目</h3></div>
              <button type="button">全部文献</button>
            </header>
            <div class="activity-list">${recentPapers.map((item) => activityRow(item, "paper")).join("")}</div>
          </section>
        </aside>
      </div>
    </section>
  `;

  const cards = [...root.querySelectorAll(".project-card")];
  cards.forEach((card) => card.addEventListener("click", () => {
    cards.forEach((item) => item.classList.toggle("is-selected", item === card));
  }));

  root.querySelector("[data-paper='p5']").addEventListener("click", () => {
    document.querySelector("[data-view='paper']").click();
  });
}
