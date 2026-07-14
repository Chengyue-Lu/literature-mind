# LiteratureMind 架构

## 技术基线

- Windows WebView2 + Tauri 2 桌面容器
- React + TypeScript + Vite 前端
- Rust 后端
- SQLite / rusqlite（bundled + backup）；后续正式库启用 foreign keys、WAL、事务、前向迁移和备份
- Phase 4 使用 Cytoscape.js；Phase 0 不引入图谱依赖

## 安全边界

React 只负责显示、输入和临时交互状态。所有 Zotero HTTP、SQLite、路径校验、备份、导出和科研数据持久化均由 Rust 负责。前端不能拼 SQL、不能直接请求 Zotero、不能把科研数据写入 Web Storage。

`ZoteroClient` 将 API 基址编译为常量 `http://127.0.0.1:23119/api`，显式绕过系统代理、禁用重定向，只暴露 GET 操作并设置短超时。用户不能注入主机或任意 URL。

## Phase 0 调用链

```text
React ProbePage
  -> Tauri command: zotero_check_connection / zotero_run_probe
    -> ZoteroClient (fixed loopback GET)
      -> typed parser + metric mapping + collection path builder

React ProbePage
  -> Tauri command: run_fts5_probe
    -> in-memory rusqlite database
      -> FTS5 tokenize='trigram'
```

真实 Zotero 响应只用于当前诊断显示。保存 fixture 时必须经过脱敏器，原始标题、作者、DOI、URL、路径、笔记和 item key 不进入 Git。

## 后续模块边界

后续阶段按 `commands / db / models / repositories / services / zotero / search / backup / export` 拆分。Repository 管理 SQL，Service 管理用例和事务，Tauri command 只做边界转换。Phase 0 不提前实现正式数据库或 UI 图谱。
