# LiteratureMind 数据库设计状态

## 当前阶段

Phase 0 不创建用户科研数据库。SQLite 只在内存中验证本机捆绑库是否支持 FTS5 trigram，退出即销毁，不写入 AppData 或工作区。

## Phase 1 冻结规则

只有完成真实 Zotero 字段探查后，才冻结首版 migration。正式数据库将由 Rust/rusqlite 独占连接，并在用户选择的科研目录创建。启动连接必须执行：

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
```

所有修改使用事务；schema 只允许前向迁移；迁移前用 SQLite Backup API 备份。主模型遵循构建指南中的 `app_meta`、项目、模块、文献、作者、附件、Zotero 笔记、项目关联、关键条目、多级笔记、人工关系、图谱位置/视口和搜索文档表。

FTS5 使用 external-content 结构与同步 trigger，长度不少于 3 字符使用 trigram MATCH，1–2 字符在受限范围内回退 LIKE，不索引 PDF 正文。

