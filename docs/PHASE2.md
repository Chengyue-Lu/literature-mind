# Phase 2 完成报告

日期：2026-07-15

## 完成内容

- 建立 Project、Module、Graph Repository/Service/Command 分层。
- 项目支持创建、列表、编辑、归档和删除；归档不删除数据。
- 模块支持任意层级创建、编辑、移动和子树删除，并拒绝跨项目父模块与循环层级。
- 所有写操作在事务前执行统一写入准备和每日备份检查。
- 主界面切换为顶部工具栏、左侧项目/模块树、中部图谱和右侧检查器的三栏工作台。
- 设置检查器显示便携数据目录、schema、实例 ID，支持手动备份和只读 Zotero 探针。
- 图谱包含固定项目节点和可拖拽模块节点；拖拽只在 pointer up 时写库。
- 图谱节点位置、缩放与视口偏移保存到 SQLite，并在重开数据库后恢复。
- 项目删除会清理项目关联和图谱数据，但不会删除全局文献记录。

## 主要修改文件

- `src-tauri/src/models/workspace.rs`
- `src-tauri/src/repositories/workspace_repository.rs`
- `src-tauri/src/services/workspace_service.rs`
- `src-tauri/src/commands/workspace.rs`
- `src/features/projects/Workspace.tsx`
- `src/features/projects/WorkspaceEditor.tsx`
- `src/features/modules/ModuleTree.tsx`
- `src/features/graph/GraphCanvas.tsx`
- `src/styles/global.css`

## 数据迁移

无新增 migration。Phase 1 的 schema v1 已包含 projects、modules、graph_nodes 和 graph_views；本阶段仅接入其正式读写路径。

## 测试结果

- Rust：28 个测试通过。
- Workspace 集成测试覆盖项目/三层模块 CRUD 约束、归档、级联删除、节点位置和视口跨重启恢复。
- TypeScript strict 检查通过。
- 前端：4 个 Node 单元测试通过。
- Vite 生产构建和 Tauri Windows release EXE 构建通过。

## 尚未完成

- Zotero 搜索、完整条目导入、PDF 打开和多项目文献复用属于 Phase 3。
- 文献节点、Cytoscape 布局和图谱筛选属于 Phase 4。
- 备份恢复与导出属于 Phase 8；安装包发布验证属于 Phase 9。

## 已知风险

- 当前基础图谱使用轻量 DOM/SVG 实现，适合 Phase 2 项目/模块骨架；Phase 4 需要按指南接入 Cytoscape 以承载文献规模和关系边。
- 前端组件交互测试仍使用 Node 内置测试器；Vitest/RTL 未在本机离线缓存中，遵照用户要求未擅自安装。
- 本阶段构建了 release EXE，但未宣称完成 Phase 9 的安装包、签名和性能预算。

## 下一阶段

进入 Phase 3：Zotero 搜索弹窗、Collection 路径、完整条目/作者/附件/note 导入、IF/分区映射、加入项目和模块，以及同一全局文献的多项目复用。
