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

Zotero 插件桥接只绑定 `127.0.0.1:23120`，请求正文限制为 256 KiB。健康检查和一次性配对端点以外的请求均要求数据目录配置中的 64 位随机 Bearer 令牌；配对端点只在用户从 LiteratureMind 主动开启的两分钟单次窗口内返回令牌。插件每 15 秒发送鉴权心跳，主应用以 45 秒活动窗口显示连接状态。插件提交 Zotero Item Key、可选目标 ID、划线内容、附件 Key、页码和可用的批注 Key；Rust 先按 Item Key 查询既有论文，存在时直接创建带结构化来源的关键条目，不存在时才要求目标并通过 `ZoteroClient` 读取书目、调用既有事务服务完成导入。插件不接触 SQLite。事务提交后桥接通过 Tauri 事件通知主界面重读当前工作区；顶部手动刷新使用同一重读路径作为兜底。

## 运行时数据流

```text
React 页面与工作区
  -> Tauri command（输入校验和边界转换）
    -> Service（用例、权限和事务）
      -> Repository / ZoteroClient / Backup / Export
        -> 用户指定目录中的 SQLite、资产文件、固定回环 Zotero GET
Zotero 9 插件 -> 两分钟单次配对 / 令牌鉴权的 127.0.0.1:23120 -> Rust 既有导入与知识条目服务
```

搜索索引、引用回溯、研究板排布和所有科研内容均由 Rust 持久化。真实 Zotero 响应若保存为测试 fixture，必须先脱敏；原始标题、作者、DOI、URL、路径、笔记和 item key 不进入 Git。初始技术探针细节见 [Zotero API 报告](reference/ZOTERO_API.md)。

## 正式模块边界

后端按 `commands / db / models / repositories / services / zotero / search / backup / export` 拆分。Repository 管理 SQL，Service 管理用例和事务，Tauri command 只做边界转换。前端按 graph、projects、library、knowledge、boards、relations、search 和 settings 分区；论文工作台、独立笔记、空间研究板与 Markdown/KaTeX 按需加载。分层图谱是同一份持久化项目图的只读投影：总层投影项目，项目层投影模块，模块层投影文献；独立笔记按归属和显式连接投影到有关层级，并通过独立位置表按 `universe`、`project:<id>`、`module:<id>` 保存坐标。论文工作台使用专用 React 结构化视图；研究板引用已有对象的稳定 ID，在独立表中保存板内位置、尺寸、连接和视口，不复制科研正文，也不写回图谱位置。
