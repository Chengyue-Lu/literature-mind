# Phase 7 完成报告

日期：2026-07-15

## 完成内容

- 顶栏“本地搜索”和 `Ctrl+F` 打开 LiteratureMind 本地知识搜索，不访问 Zotero 或网络。
- 搜索索引覆盖文献标题、作者、期刊、DOI、Tags、Collections、摘要、关键条目、本地笔记、Zotero 只读笔记和人工关系说明。
- 附件表和 PDF 路径/正文不进入搜索文档，明确不做 PDF 全文或 OCR 搜索。
- 3 字符及以上使用 FTS5 trigram；1–2 字符使用参数化、受筛选和首批上限约束的 LIKE 回退。
- 支持当前项目、全部项目和当前文献三种作用域。
- 支持实体类型、项目、模块、阅读等级、重要度、项目角色、年份、期刊和关系类型筛选。
- 结果按文献、关键条目、本地笔记、Zotero 笔记和关系分组；标题精确/前缀匹配优先，再使用 FTS 与实体优先级排序，没有 AI 语义相似度。
- 输入使用 180 ms 防抖；首批最多 100 条，支持继续加载和后端耗时显示。
- 当前项目结果可聚焦节点；其他项目结果可切换项目；无项目成员结果可由用户显式加入当前项目。
- 关键条目、笔记、Zotero note 和关系结果会打开对应详情标签并定位到具体实体。
- 设置在搜索面板内提供带确认的“重建索引”工具。

## 数据迁移

- 新增 migration 0003 和 schema version 3。
- 为 papers、knowledge_entries、notes、zotero_notes 和 paper_relations 建立 insert/update/delete 同步 trigger，统一维护 `search_documents`；原有 external-content trigger 同步维护 `search_fts`。
- 迁移会回填全部现有实体；v2 → v3 测试确认中文旧笔记进入索引，并生成校验通过的 `migration-pre-v2-*` 备份。

## 测试结果

- Rust：42 个测试通过，严格 Clippy 零警告。
- 搜索集成测试覆盖英文标题、中文关键结论、中文本地笔记、Zotero note、关系说明、2 字符回退、更新同步、旧词移除、PDF 排除和索引重建。
- 规模测试使用 5000 篇文献和 20000 条关键条目，常规目标词查询在 150 ms 预算内返回；首批硬限制为 100 条。
- 前端：Vitest 7 个文件、11 个测试通过；覆盖 180 ms 防抖请求、结果分组、定位 payload 和搜索结果直接定位具体关键条目。
- TypeScript strict 和 Vite 生产构建通过；主入口约 236.67 kB / gzip 73.34 kB。

## 已知风险

- 规模测试验证 SQLite 查询耗时，不含真实用户数据库所在磁盘的冷缓存波动；Phase 9 将在发布验收中复测。
- 1–2 字符回退不会使用 FTS 排名，依赖明确过滤和 100 条批次上限控制成本。

## 下一阶段

进入 Phase 8：单篇/项目 Zotero 刷新、缺失与重新绑定、备份恢复，以及 JSON/Markdown 导出。
