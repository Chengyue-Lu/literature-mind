import { paperFocus } from "./mock-data.js";

export function renderPaperWorkbench(root) {
  root.innerHTML = `
    <section class="mode-page paper-page">
      <header class="paper-titlebar">
        <div class="paper-back">← 数据分析 / 关键证据</div>
        <div class="paper-title-main">
          <span class="eyebrow">PAPER WORKBENCH / 2025</span>
          <h2>${paperFocus.translatedTitle}</h2>
          <p>${paperFocus.title}</p>
          <div class="paper-title-meta">
            <span>${paperFocus.authorsFull}</span>
            <span>${paperFocus.journal}</span>
            <span>${paperFocus.quartile}</span>
            <span>DOI ${paperFocus.doi}</span>
          </div>
        </div>
        <div class="paper-title-actions">
          <button class="quiet-button" type="button">打开 PDF</button>
          <button class="primary-button" type="button">＋ 记录结论</button>
        </div>
      </header>

      <div class="paper-workbench">
        <main class="paper-reading-column">
          <section class="workbench-card abstract-card">
            <header><span>01</span><h3>摘要与研究问题</h3></header>
            <p>${paperFocus.abstract}</p>
            <blockquote><span>研究问题</span>${paperFocus.question}</blockquote>
          </section>

          <div class="paper-method-grid">
            <section class="workbench-card">
              <header><span>02</span><h3>方法与数据</h3></header>
              <p>${paperFocus.method}</p>
            </section>
            <section class="workbench-card conclusion-card">
              <header><span>03</span><h3>作者结论</h3></header>
              <p>${paperFocus.conclusion}</p>
            </section>
          </div>

          <section class="workbench-card key-entry-card">
            <header><span>04</span><h3>关键条目</h3><small>始终保留空白添加位</small></header>
            <div class="key-entry-list">
              ${paperFocus.keyEntries.map(([type, content], index) => `
                <button type="button" class="key-entry-row${index === 0 ? " is-active" : ""}">
                  <span>${type}</span><strong>${content}</strong><i>↗</i>
                </button>
              `).join("")}
              <button type="button" class="key-entry-row is-empty"><span>新条目</span><strong>点击记录新的证据、结论或研究问题</strong><i>＋</i></button>
            </div>
          </section>

          <section class="workbench-card paper-notes-card">
            <header><span>05</span><h3>我的论文笔记</h3><small>自动保存</small></header>
            <div class="mock-editor" contenteditable="true" role="textbox" aria-label="论文笔记">
              <h4>对当前项目的意义</h4>
              <p>这篇论文可以作为“网络冗余—功能稳定性”路径的核心证据，但需要和采样偏差笔记一起引用。</p>
              <p class="editor-placeholder">继续输入 Markdown 笔记……</p>
            </div>
          </section>
        </main>

        <aside class="paper-relation-column">
          <section class="workbench-card paper-location-card">
            <header><span>归属</span><h3>文献位置</h3><small>可在此调整</small></header>
            <button type="button"><i></i><span><strong>深海生物能量网络</strong><small>数据分析 / 关键证据</small></span><b>›</b></button>
            <dl>
              <div><dt>本地 PDF</dt><dd>已连接</dd></div>
              <div><dt>资料来源</dt><dd>Zotero · 只读探针</dd></div>
              <div><dt>最近编辑</dt><dd>8 分钟前</dd></div>
            </dl>
          </section>

          <section class="workbench-card research-judgement">
            <header><span>研究判断</span><small>我的结论</small></header>
            <strong>高价值，但不能单独证明因果关系。</strong>
            <p>模型结果稳健，现场验证仍然不足；应降低直接因果表述。</p>
          </section>

          <section class="workbench-card limitation-card">
            <header><span>06</span><h3>局限</h3></header>
            <p>${paperFocus.limitation}</p>
          </section>

          <section class="workbench-card relation-rail">
            <header><span>07</span><h3>局部关联</h3><small>6</small></header>
            <div class="relation-focus-node"><i></i><span>当前论文</span></div>
            <div class="relation-chips">
              <button type="button" data-tone="mint">理论支持 <b>2</b></button>
              <button type="button" data-tone="blue">数据来源 <b>1</b></button>
              <button type="button" data-tone="amber">结论冲突 <b>1</b></button>
              <button type="button" data-tone="violet">关联笔记 <b>2</b></button>
            </div>
            <button class="open-local-graph" type="button">打开局部关系图 →</button>
          </section>

          <section class="workbench-card linked-note-list">
            <header><span>08</span><h3>关联独立笔记</h3></header>
            <button type="button"><strong>下一轮验证</strong><small>尝试以能量通量作为网络边权</small></button>
            <button type="button"><strong>采样偏差</strong><small>保压条件需要作为限制共同引用</small></button>
          </section>
        </aside>
      </div>
    </section>
  `;

  const entryRows = [...root.querySelectorAll(".key-entry-row:not(.is-empty)")];
  entryRows.forEach((row) => row.addEventListener("click", () => {
    entryRows.forEach((candidate) => candidate.classList.toggle("is-active", candidate === row));
  }));
  root.querySelector(".open-local-graph").addEventListener("click", () => {
    document.querySelector("[data-view='graph']").click();
  });
}
