# Phase 4 完成报告

日期：2026-07-15

## 完成内容

- 安全移除指向参考项目的 `node_modules` Junction，在 LiteratureMind 内建立独立项目依赖目录；未修改任何全局环境。
- 锁定 Cytoscape.js 3.34.0，并将实例封装在独立 `GraphCanvas` 组件中。
- 图谱展示项目、模块和文献节点，以及项目—模块、模块—文献成员边。
- 文献气泡大小只由当前项目 importance 1–5 控制；边框宽度由全局 reading level 0–4 控制。
- 模块颜色、PDF、多项目和 Zotero source missing 均有独立视觉编码；缩放较小时文本退化为第一作者与年份。
- 支持单击选择、双击 PDF、框选、画布平移、滚轮缩放、拖拽结束保存、Delete 和右键菜单。
- 右键菜单与检查器支持详情、PDF、重要度、阅读等级、多模块归属、隐藏/取消隐藏和从项目移除。
- 从项目移除仅删除当前 `project_papers`、模块关联和当前项目 paper 图谱节点，全局 paper 及其他项目不受影响。
- 导入到模块的初始位置使用确定性环形偏移；重复导入不重置手工位置。
- “一次性整理”只在按钮点击后执行有限布局、保存后停止，并支持一次撤销；运行时不存在持续 force layout。
- 视口保存采用停止交互后的短防抖，节点位置仅在 `dragfree` 时写库。
- Cytoscape 单独拆分为 Vite chunk，避免主应用 bundle 膨胀。
- 按指南补齐 Vitest、React Testing Library、jest-dom、user-event 和 jsdom 项目测试环境。

## 数据迁移

无新增 migration。schema v1 已包含 graph_nodes、graph_views、project_papers 和 project_paper_modules。

## 测试结果

- Rust：34 个测试通过，严格 Clippy 零警告。
- Rust 集成断言覆盖成员边、模块颜色、PDF、多项目标记、重要度/阅读等级更新、隐藏、移动模块、显式布局和移出项目保留全局 paper。
- 前端：Vitest 4 个文件、6 个测试通过，其中 React Testing Library 覆盖多级模块树交互。
- 500 文献 + 500 边的 Cytoscape headless preset 构图约 25–30 ms；1000 次位置变更在 1 秒预算内。
- TypeScript strict、Vite 生产构建和 Windows Tauri release EXE 构建通过。

## 已知风险

- headless 基准验证元素创建与位置更新预算；实际 GPU/WebView2 拖拽体验仍需在 Phase 9 使用目标机器和 500/1000 节点样本做人工发布验收。
- Cytoscape chunk 未按路由懒加载，但已与 React 和应用代码分块，gzip 约 142 kB。
- 关系边和完整文献详情标签页属于 Phase 5–6，不在本阶段提前实现。

## 下一阶段

进入 Phase 5：关键条目 CRUD、类型/排序、多级 Markdown 笔记、自动保存、Zotero note 只读显示和关键条目提升节点。
