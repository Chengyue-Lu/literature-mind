import { useCallback, useEffect, useState } from "react";

import {
  checkZoteroConnection,
  isTauriRuntime,
  runFtsProbe,
  runZoteroProbe,
  toErrorMessage,
} from "../features/zotero/probeApi";
import { formatMetric, summarizeFields } from "../features/zotero/formatters";
import type {
  ConnectionReport,
  FtsProbeResult,
  ProbeChild,
  ProbePaper,
  ProbeReport,
} from "../types/zotero";

type LoadState = "idle" | "loading" | "ready" | "error";

function StatusDot({ ok }: { ok: boolean }) {
  return <span className={ok ? "status-dot is-ok" : "status-dot"} aria-hidden="true" />;
}

function ChildRow({ child }: { child: ProbeChild }) {
  const label = child.itemType === "attachment" ? "附件" : child.itemType === "note" ? "Zotero 笔记" : child.itemType;
  return (
    <li className="child-row">
      <div>
        <span className="chip">{label}</span>
        <strong>{child.filename || child.title || child.itemKey}</strong>
      </div>
      <div className="muted compact">
        {[child.contentType, child.linkMode, child.localPathState].filter(Boolean).join(" · ")}
      </div>
      {child.notePreview ? <p className="note-preview">{child.notePreview}</p> : null}
      <details>
        <summary>Local API 字段</summary>
        <code>{summarizeFields(child.rawFieldNames)}</code>
      </details>
    </li>
  );
}

function PaperCard({ paper, index }: { paper: ProbePaper; index: number }) {
  return (
    <article className="paper-card">
      <div className="paper-heading">
        <span className="sample-index">0{index + 1}</span>
        <div>
          <div className="eyebrow">{paper.itemType} · Zotero {paper.itemKey}</div>
          <h3>{paper.title || "（无标题）"}</h3>
          <p>{[paper.creators, paper.year, paper.publicationTitle].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      <div className="metric-grid">
        <div><span>影响因子映射</span><strong>{formatMetric(paper.impactFactor)}</strong></div>
        <div><span>分区映射</span><strong>{formatMetric(paper.quartile)}</strong></div>
        <div><span>子条目</span><strong>{paper.pdfCount} PDF · {paper.noteCount} 笔记</strong></div>
      </div>

      <div className="paper-section">
        <h4>Collection 路径</h4>
        {paper.collectionPaths.length ? (
          <ul className="plain-list">{paper.collectionPaths.map((path) => <li key={path}>{path}</li>)}</ul>
        ) : <p className="muted">该样本未加入 Collection</p>}
      </div>

      <div className="paper-section">
        <h4>Extra 原始字段</h4>
        <pre>{paper.extraRaw || "（空）"}</pre>
      </div>

      <div className="paper-section">
        <h4>Children</h4>
        {paper.children.length ? (
          <ul className="children-list">{paper.children.map((child) => <ChildRow key={child.itemKey} child={child} />)}</ul>
        ) : <p className="muted">Local API 未返回 children</p>}
      </div>

      <details className="raw-fields">
        <summary>顶层 data 字段</summary>
        <code>{summarizeFields(paper.rawFieldNames)}</code>
      </details>
    </article>
  );
}

export function App() {
  const [connection, setConnection] = useState<ConnectionReport | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const [fts, setFts] = useState<FtsProbeResult | null>(null);
  const [ftsError, setFtsError] = useState("");
  const [probe, setProbe] = useState<ProbeReport | null>(null);
  const [probeState, setProbeState] = useState<LoadState>("idle");
  const [probeError, setProbeError] = useState("");
  const inDesktop = isTauriRuntime();

  const refreshChecks = useCallback(async () => {
    if (!inDesktop) {
      setConnectionError("当前是浏览器预览。请使用 `pnpm tauri dev` 运行桌面探针。");
      return;
    }
    setConnectionError("");
    setFtsError("");
    const [connectionResult, ftsResult] = await Promise.allSettled([
      checkZoteroConnection(),
      runFtsProbe(),
    ]);
    if (connectionResult.status === "fulfilled") {
      setConnection(connectionResult.value);
    } else {
      setConnection(null);
      setConnectionError(toErrorMessage(connectionResult.reason));
    }
    if (ftsResult.status === "fulfilled") {
      setFts(ftsResult.value);
    } else {
      setFts(null);
      setFtsError(toErrorMessage(ftsResult.reason));
    }
  }, [inDesktop]);

  useEffect(() => {
    void refreshChecks();
  }, [refreshChecks]);

  const handleRunProbe = async () => {
    setProbeState("loading");
    setProbeError("");
    try {
      const report = await runZoteroProbe();
      setProbe(report);
      setConnection(report.connection);
      setProbeState("ready");
    } catch (error) {
      setProbe(null);
      setProbeError(toErrorMessage(error));
      setProbeState("error");
    }
  };

  return (
    <main>
      <header className="hero">
        <div>
          <div className="eyebrow">LiteratureMind / Engineering Probe</div>
          <h1>先验证数据，再构建知识图谱。</h1>
          <p>Phase 0 只读技术探针：检查 Zotero 实际字段、附件、笔记、期刊指标与 SQLite 中文子串搜索。</p>
        </div>
        <div className="phase-badge"><span>PHASE</span><strong>00</strong></div>
      </header>

      <section className="status-grid" aria-label="技术状态">
        <article className="status-card">
          <div className="status-title"><StatusDot ok={connection?.connected === true} />Zotero Local API</div>
          <strong>{connection?.connected ? "已连接 / 只读" : "未连接"}</strong>
          <p>{connection?.message || connectionError || "正在检查固定回环地址…"}</p>
        </article>
        <article className="status-card">
          <div className="status-title"><StatusDot ok={fts?.available === true} />SQLite FTS5</div>
          <strong>{fts?.available ? "trigram 可用" : "等待验证"}</strong>
          <p>{fts ? `“${fts.query}” 命中，${fts.elapsedMicros} μs` : ftsError || "正在运行内存探针…"}</p>
        </article>
        <article className="status-card">
          <div className="status-title"><StatusDot ok={inDesktop} />运行边界</div>
          <strong>{inDesktop ? "Tauri Desktop" : "Browser Preview"}</strong>
          <p>后端只允许 127.0.0.1:23119 GET；不读取 Zotero SQLite。</p>
        </article>
      </section>

      <section className="probe-toolbar">
        <div>
          <h2>真实库结构探查</h2>
          <p>最多读取 3 篇顶层书目及其 children，并获取前 100 个 Collection 构造完整路径。</p>
        </div>
        <div className="button-row">
          <button className="secondary" type="button" onClick={() => void refreshChecks()} disabled={!inDesktop}>重新检查</button>
          <button type="button" onClick={() => void handleRunProbe()} disabled={!connection?.connected || probeState === "loading"}>
            {probeState === "loading" ? "只读探查中…" : "运行三篇样本探针"}
          </button>
        </div>
      </section>

      {probeError ? <div className="notice is-error">{probeError}</div> : null}
      {probe?.warnings.map((warning) => <div className="notice" key={warning}>{warning}</div>)}

      {probe ? (
        <section className="results">
          <div className="results-heading">
            <h2>探查结果</h2>
            <span>{probe.papers.length} 篇样本 · {probe.collectionCount} 个 Collection</span>
          </div>
          <div className="paper-list">
            {probe.papers.map((paper, index) => <PaperCard key={paper.itemKey} paper={paper} index={index} />)}
          </div>
        </section>
      ) : (
        <section className="empty-state">
          <span>01</span>
          <div><h2>等待真实 Zotero 样本</h2><p>启动 Zotero 并启用本地 API 权限后，连接状态会变为可运行。正式气泡图谱将在字段确认后的后续 Phase 开发。</p></div>
        </section>
      )}

      <footer>
        <span>LOCAL-FIRST · WINDOWS · NO TELEMETRY</span>
        <span>固定 API：127.0.0.1:23119</span>
      </footer>
    </main>
  );
}

