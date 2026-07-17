# LiteratureMind 架构

## 技术基线

- Windows WebView2 + Tauri 2 桌面容器
- React + TypeScript + Vite 前端
- Rust 后端
- SQLite / rusqlite（bundled + backup），启用 foreign keys、WAL、事务、前向迁移和校验备份
- Cytoscape.js preset 分层图谱；无持续布局，低缩放使用紧凑标签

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

## 正式模块边界

后端按 `commands / db / models / repositories / services / zotero / search / backup / export` 拆分。Repository 管理 SQL，Service 管理用例和事务，Tauri command 只做边界转换。前端按 graph、projects、library、knowledge、relations、search 和 settings 分区；文献详情、独立笔记编辑器与 Markdown/KaTeX 懒加载。分层图谱是同一份持久化项目图的只读投影：总层投影项目，项目层投影模块，模块层投影文献；独立笔记按归属和显式连接投影到有关层级，并通过独立位置表按 `universe`、`project:<id>`、`module:<id>` 保存坐标。文献伪子层使用专用 React 结构化阅读视图，不复制科研数据，也不把大量信息卡转换为 Cytoscape 节点。
