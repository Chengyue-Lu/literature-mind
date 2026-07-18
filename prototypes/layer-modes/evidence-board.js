import { evidenceLanes, notes, papers } from "./mock-data.js";

function paperCard(paper) {
  return `
    <article class="evidence-card paper-evidence" data-paper="${paper.id}" data-status="${paper.reading}" tabindex="0">
      <div class="evidence-card-top">
        <span class="evidence-kind">PAPER</span>
        <span class="importance-dots" aria-label="重要度 ${paper.importance}">${Array.from({ length: 5 }, (_, i) => `<i class="${i < paper.importance ? "is-on" : ""}"></i>`).join("")}</span>
      </div>
      <strong>${paper.translatedTitle}</strong>
      <small>${paper.title}</small>
      <div class="paper-meta"><span>${paper.authors}</span><span>${paper.year}</span><span>${paper.quartile}</span></div>
      <div class="reading-progress"><i style="width:${paper.progress}%"></i></div>
      <div class="evidence-card-footer"><span>${paper.reading}</span><span>${paper.hasPdf ? "PDF" : "无附件"}</span></div>
    </article>
  `;
}

function noteCard(note) {
  return `
    <article class="evidence-card note-evidence" data-note="${note.id}" tabindex="0">
      <div class="evidence-card-top"><span class="evidence-kind">NOTE</span><span>独立笔记</span></div>
      <strong>${note.title}</strong>
      <p>${note.content}</p>
      <div class="evidence-card-footer"><span>可独立存在</span><span>关联 ${note.importance - 1} 项</span></div>
    </article>
  `;
}

export function renderEvidenceBoard(root) {
  root.innerHTML = `
    <section class="mode-page evidence-page">
      <header class="mode-heading compact-heading">
        <div>
          <span class="eyebrow">LEVEL 02 / PRIMARY CANDIDATE</span>
          <h2>实验设计 · 文献证据板</h2>
          <p>默认按研究角色组织，而不是首先展示全部关系线。</p>
        </div>
        <div class="view-switch" aria-label="模块显示模式">
          <button class="is-active" type="button">证据板</button>
          <button type="button" data-jump="graph">图谱</button>
          <button type="button">表格</button>
        </div>
      </header>

      <div class="evidence-toolbar">
        <div class="filter-group" aria-label="阅读筛选">
          <button type="button" class="is-active" data-filter="all">全部</button>
          <button type="button" data-filter="core">核心文献</button>
          <button type="button" data-filter="unread">尚未精读</button>
          <button type="button" data-filter="notes">只看笔记</button>
        </div>
        <div class="board-summary"><span>8 篇文献</span><span>3 条独立笔记</span><span>4 个研究角色</span></div>
      </div>

      <div class="evidence-board">
        ${evidenceLanes.map((lane, laneIndex) => {
          const lanePapers = papers.filter((paper) => paper.lane === lane);
          const laneNotes = notes.filter((note) => note.lane === lane);
          return `
            <section class="evidence-lane" data-lane="${lane}">
              <header>
                <span>0${laneIndex + 1}</span>
                <h3>${lane}</h3>
                <small>${lanePapers.length + laneNotes.length}</small>
              </header>
              <div class="lane-purpose">${[
                "建立概念边界与共识",
                "记录可复用的方法选择",
                "汇集支撑核心判断的材料",
                "保留冲突、限制和下一步问题",
              ][laneIndex]}</div>
              <div class="lane-cards">
                ${lanePapers.map(paperCard).join("")}
                ${laneNotes.map(noteCard).join("")}
                <button class="lane-add" type="button">＋ 添加文献或笔记</button>
              </div>
            </section>
          `;
        }).join("")}
      </div>
    </section>
  `;

  const filters = [...root.querySelectorAll("[data-filter]")];
  const paperCards = [...root.querySelectorAll(".paper-evidence")];
  const noteCards = [...root.querySelectorAll(".note-evidence")];

  filters.forEach((button) => button.addEventListener("click", () => {
    const filter = button.dataset.filter;
    filters.forEach((candidate) => candidate.classList.toggle("is-active", candidate === button));
    paperCards.forEach((card) => {
      const paper = papers.find((item) => item.id === card.dataset.paper);
      const visible = filter === "all"
        || (filter === "core" && paper.importance >= 5)
        || (filter === "unread" && paper.progress < 80);
      card.hidden = !visible;
    });
    noteCards.forEach((card) => { card.hidden = filter !== "all" && filter !== "notes"; });
  }));

  root.querySelector("[data-jump='graph']").addEventListener("click", () => {
    document.querySelector("[data-view='graph']").click();
  });
}
