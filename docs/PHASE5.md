# Phase 5 完成报告

日期：2026-07-15

## 完成内容

- 文献节点双击、右键菜单和右侧检查器均可打开文献详情；提升的知识节点可返回所属文献详情。
- 详情页提供信息、关键条目、笔记、关系和项目标签；Zotero 元数据仅展示，支持复制 DOI/Zotero Key 和打开已复验路径的附件。
- 关键条目支持结论、参考思想、方法、数据/参数、局限和问题六类，以及创建、编辑、删除和拖动排序。
- 关键条目可主动提升为小型知识标签节点；提升会出现在包含该文献的项目图谱中，撤销后同步移除。
- 本地笔记支持任意层级父子树、创建、编辑和带确认的整棵子树删除；服务层拒绝跨文献父节点和循环。
- Markdown 预览支持基础数学公式；没有引入富文本编辑器或原始 HTML 渲染。
- 本地笔记编辑后约 600 ms 自动保存；切换笔记、标签页或关闭详情前会先完成待保存内容。
- Zotero 笔记在独立“只读笔记”区域展示，不提供编辑入口，且离线时仍读取 LiteratureMind 本地快照。
- 文献详情与 Markdown/KaTeX 按需加载，避免增加主工作区首屏脚本体积。

## 数据迁移

无新增 migration。schema v1 已包含 `knowledge_entries`、`notes`、`zotero_notes` 和 `graph_nodes`；本阶段实现对应 Repository、Service 和 Command，并保持所有写操作事务化。

## 测试结果

- Rust：37 个测试通过，严格 Clippy 零警告。
- Rust 集成测试覆盖关键条目 CRUD/排序/提升/撤销、数据库重开持久化、三层笔记、循环拒绝、子树级联删除，以及 Zotero note 只读查询。
- 前端：Vitest 5 个文件、8 个测试通过；新增 Markdown/KaTeX 渲染、600 ms 自动保存和 Zotero note 无编辑控件测试。
- TypeScript strict 和 Vite 生产构建通过；主入口约 224.76 kB / gzip 70.34 kB，文献详情按需 chunk 约 404.70 kB / gzip 122.66 kB。
- `pnpm tauri build --no-bundle` Windows release 构建通过，生成 `src-tauri/target/release/literature-mind.exe`。

## 已知风险

- Markdown/KaTeX 的字体资源数量较多，但仅在详情 chunk 加载；Phase 9 将继续做冷启动和内存预算验证。
- 关系和项目标签当前只显示阶段说明；完整内容属于 Phase 6 的关系系统。

## 下一阶段

进入 Phase 6：人工关系 CRUD、类别/类型、项目或全局作用域、图谱边、外部文献/网页实体和筛选。
