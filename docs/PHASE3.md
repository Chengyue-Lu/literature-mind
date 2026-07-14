# Phase 3 完成报告

日期：2026-07-15

## 完成内容

- 工作台“添加 Zotero 文献”打开搜索/导入弹窗，支持标题、作者或年份查询。
- 搜索仅访问固定 `http://127.0.0.1:23119/api`，用户输入经过 URL query 编码，HTTP 方法始终为 GET。
- 只展示顶层书目条目；结果卡显示作者、年份、期刊、IF/分区、Collection 完整路径、PDF 数量和项目复用状态。
- Collection 按 100 条分页读取，构建多级路径并保护循环和未知父节点。
- 正式导入重新获取完整条目及 children，解析全局文献、作者、标签、附件、只读 Zotero note 和可配置期刊指标。
- 导入在单个 IMMEDIATE 事务内 upsert paper、子记录、项目关联、多个模块关联和 paper 图谱节点。
- 全局唯一键固定为 `user + 0 + zotero_item_key`；重复导入保持 paper UUID 不变。
- 同一全局文献可加入多个项目，每个项目独立保存 importance、role 和模块归属。
- PDF 使用 Zotero Local API 的本地 enclosure/path 缓存；打开前重新检查文件存在，再交给 Windows 默认应用。
- Zotero note 保存原始 HTML 和清理后的纯文本，数据来源在模型中与软件自建 note 分离。
- 增加真实 Zotero 只读搜索复验工具，不输出标题、不写 fixture、不执行导入。

## 主要修改文件

- `src-tauri/src/zotero/client.rs`
- `src-tauri/src/zotero/parser.rs`
- `src-tauri/src/models/library.rs`
- `src-tauri/src/repositories/library_repository.rs`
- `src-tauri/src/services/library_service.rs`
- `src-tauri/src/commands/library.rs`
- `src-tauri/src/bin/verify_zotero_search.rs`
- `src/features/library/ZoteroSearchDialog.tsx`
- `src/features/library/libraryApi.ts`
- `src/types/library.ts`

## 数据迁移

无新增 migration。schema v1 已包含 papers、paper_creators、attachments、zotero_notes、project_papers、project_paper_modules 和 graph_nodes；本阶段接入这些表的事务化读写。

## 测试结果

- Rust：34 个测试通过；`cargo fmt --check` 和严格 Clippy 通过。
- 前端：TypeScript strict、4 个 Node 单元测试和 Vite 生产构建通过。
- 真实 Zotero：只读搜索命中 1 个书目条目，首项 3 个 children，25 个 Collection。
- Windows release EXE 构建通过，结果记录于 `docs/TESTING.md`。

## 尚未完成

- Cytoscape 文献节点、项目/模块成员边、节点大小和正式布局属于 Phase 4。
- 元数据批量刷新、missing/rebind 流程属于 Phase 8。
- Zotero note 与其他实体的统一 FTS 搜索界面属于 Phase 7。
- 安装包、性能预算和发布验证属于 Phase 9。

## 已知风险

- 搜索结果为了显示 PDF 状态会逐条读取 children；大结果集下需要在后续性能阶段评估并发与取消策略。
- Zotero 未返回绝对 `data.path` 或 `file://` enclosure 时不会猜测路径，PDF 按钮保持不可用。
- HTML note 的纯文本清理是保守的标签剥离和常用实体解码；复杂结构仍保留原始 HTML 供后续改进。
- 前端仍未引入本机缓存中不存在的 Vitest/RTL，遵照用户要求没有安装环境。

## 下一阶段

进入 Phase 4：用 Cytoscape 呈现项目、模块和文献气泡，添加成员边、重要度尺寸、模块色环、手动位置与显式一次性布局，同时保持导入后节点位置稳定。
