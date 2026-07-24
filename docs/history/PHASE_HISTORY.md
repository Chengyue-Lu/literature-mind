# LiteratureMind 初始阶段历史

本文件汇总构建指南 Phase 0–9。它是 0.1.x MVP 的历史记录，不作为未来路线图；当前能力以 [产品定义](../PRODUCT.md) 和代码为准。

## Phase 0：技术探针

确认 Tauri 2、React、TypeScript、Rust、WebView2 和 bundled SQLite 环境；验证固定回环地址的 Zotero GET-only Local API、附件/笔记/Collection/Extra 解析、响应脱敏和 FTS5 trigram 中文子串搜索。详细实测见 [Zotero API 报告](../reference/ZOTERO_API.md)。

## Phase 1：数据根与数据库

实现首次选择便携数据目录、定位文件、migration 0001、WAL/事务、迁移前备份、每日备份、日志、缺失数据明确报错和单实例。数据库重开、备份保留与完整性均有集成测试。

## Phase 2：项目、模块与基础布局

实现项目 CRUD/归档、多级模块、跨项目与循环防护、三栏界面、固定项目节点、模块位置和视口持久化。

## Phase 3：Zotero 搜索与导入

实现标题/作者/年份搜索、Collection 分页、完整元数据与附件/只读笔记导入、IF/分区字段映射、单一全局文献多项目复用、事务导入和本地 PDF 打开前复验。

## Phase 4：文献图谱

建立独立 Cytoscape.js 实例，支持项目、模块、文献、成员边、筛选、框选、平移缩放、右键菜单、确定性初始位置、显式整理/撤销和批量位置保存；加入千节点级规模测试。

## Phase 5：研究条目与多级笔记

实现六类关键条目、拖动排序、文献详情、多级 Markdown 笔记、自动保存、数学公式预览、Zotero 只读笔记区和研究条目图谱提升。

## Phase 6：关系系统

通过 migration 0002 引入引用、思想和项目关系，支持方向、类别、作用域、说明、证据位置、重复检查、外部关系总览和显式加入项目；删除关系不删除文献。

## Phase 7：本地知识搜索

通过 migration 0003 建立 `search_documents` 和 FTS5 trigram 索引，覆盖文献、研究条目、笔记、Zotero note 与关系说明；支持项目/文献作用域、筛选、分组、分页、短词回退和索引重建。

## Phase 8：刷新、恢复与导出

实现单篇/项目 Zotero 刷新、404 缺失保留本地数据、显式重新绑定、Collection 导入、安全备份恢复，以及不携带 PDF/附件路径的 JSON 与 Markdown 导出。

## Phase 9：性能与发布

完成 MVP 审计、1000 节点/2000 边和 5000 文献/20000 知识文档预算测试、低缩放标签、批量位置写入、便携 EXE、current-user NSIS 安装包、单实例与首次启动冒烟。

## 后续版本

Phase 0–9 之后不再延续 Phase 编号。0.2.0 起的功能演进统一记录在 [CHANGELOG.md](CHANGELOG.md)，未来工作统一记录在 [路线图](../ROADMAP.md)。
