# LiteratureMind 数据库设计状态

## 当前状态

Phase 1 已冻结并实现 migration 0001；Phase 6 新增 migration 0002；Phase 7 新增 migration 0003；0.2.0–0.7.0 依次新增 migration 0004–0008；0.8.0 的 migration 0009 加入笔记类型和正文引用索引；0.9.0 的 migration 0010 加入空间研究板；0.10.1 的 migration 0011 加入独立笔记分栏和项目文献标签；0.12.0 的 migration 0012 加入研究板多源引用、跟随来源和冻结快照；0.13.0 的 migration 0013 为关键条目加入 Zotero PDF 来源、附件 Key、页码和批注 Key；0.14.0 的 migration 0014 加入链接和本机文件资源，migration 0015 将投递内容迁移为可挂载或自由排布的独立子卡。当前 schema version 为 15。正式数据库由 Rust/rusqlite 独占连接，只在用户选择的科研目录创建。启动连接执行：

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
```

所有 migration 和元数据修改使用 IMMEDIATE 事务；schema 只允许前向迁移；迁移前用 SQLite Backup API 创建并校验备份。当前主模型还包含：模块级 `module_evidence_lanes`、文献与独立笔记的可空分栏引用、项目级 `project_paper_tags`；带归属、轻量类型和手工连接的独立笔记；由 Markdown 正文重新生成的 `standalone_note_references` 引用索引；`research_boards`、`research_board_items`、`research_board_item_sources`、`research_board_edges` 与 `research_assets`。研究板来源表使用稳定 ID 区分关键条目和论文笔记，不以外键级联删除源对象；来源缺失时保留引用和快照用于诊断。分栏、标签和板内连接都不会自动提升为项目级正式关系。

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
├── assets/
│   └── original/
├── logs/
└── cache/
```

可执行文件旁的 `literaturemind.root.json` 只记录上述数据根路径。若定位目录或主数据库丢失，启动会明确报错，不会静默生成空白替代数据库。

每天第一次初始化写入创建自动备份，自动备份最多保留 10 个；手动备份不自动删除。所有数据库备份都通过 SQLite Backup API 创建，并执行 `PRAGMA integrity_check`。恢复只接受备份列表中的精确文件名，先校验 schema 与完整性，再创建 `pre-restore-*` 安全副本、恢复、复验并重开运行时数据库。

SQLite 备份覆盖研究板结构、内容引用、Zotero 划线来源和图片元数据，但不会复制 `assets/original/` 中的图片原件；需要完整迁移或灾备时应复制整个 `LiteratureMind/` 数据目录。项目 JSON/Markdown 默认只导出研究板、来源/快照状态和图片资产元数据；启用“包含研究板图片”后，会把该项目实际引用的图片复制到同一导出目录并写入相对路径。
