# LiteratureMind 数据库设计状态

## 当前状态

Phase 1 已冻结并实现 migration 0001；Phase 6 新增 migration 0002；Phase 7 新增 migration 0003；0.2.0 新增 migration 0004，加入独立笔记；0.3.0 新增 migration 0005，为独立笔记加入项目/模块归属、多目标连接、目标删除清理 trigger 和项目搜索同步；0.4.0 新增 migration 0006，以 `(note_id, layer_key)` 保存分层独立笔记坐标；0.5.0 新增 migration 0007，保存各图谱层的独立视口和最后工作区状态。当前 schema version 为 7。正式数据库由 Rust/rusqlite 独占连接，只在用户选择的科研目录创建。启动连接执行：

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
```

所有 migration 和元数据修改使用 IMMEDIATE 事务；schema 只允许前向迁移；迁移前用 SQLite Backup API 创建并校验备份。当前主模型已包含 `app_meta`（标题语言、动效级别、工作区恢复、显示大小、信息密度、侧栏和最后视图偏好）、`migration_history`、项目、模块、文献、作者、附件、Zotero 笔记、项目关联、关键条目、多级笔记、带层级归属的独立笔记、`standalone_note_links` 多目标连接、`standalone_note_positions` 分层坐标、人工关系、图谱节点位置、`workspace_view_states` 分层视口、`workspace_session_state` 最后层级和搜索文档表。

FTS5 使用 external-content 结构：源实体（包括独立笔记）trigger 维护 `search_documents`，文档 trigger 再维护 `search_fts`。长度不少于 3 字符使用 trigram MATCH，1–2 字符在受限范围内回退 LIKE，不索引附件或 PDF 正文。

## 数据目录

用户选择父目录后创建：

```text
LiteratureMind/
├── literature_mind.sqlite
├── config.json
├── backups/
│   ├── auto/
│   └── manual/
├── exports/
├── logs/
└── cache/
```

可执行文件旁的 `literaturemind.root.json` 只记录上述数据根路径。若定位目录或主数据库丢失，启动会明确报错，不会静默生成空白替代数据库。

每天第一次初始化写入创建自动备份，自动备份最多保留 10 个；手动备份不自动删除。所有备份都通过 SQLite Backup API 创建，并执行 `PRAGMA integrity_check`。恢复只接受备份列表中的精确文件名，先校验 schema 与完整性，再创建 `pre-restore-*` 安全副本、恢复、复验并重开运行时数据库。
