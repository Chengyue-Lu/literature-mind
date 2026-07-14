# 阶段任务清单

## Phase 0：技术探针（已完成）

- [x] 阅读并冻结产品边界
- [x] 创建产品、架构、数据库文档
- [x] 确认 Node、pnpm、Rust/Cargo 与 WebView2 环境
- [x] 建立 Tauri 2 + React + TypeScript 项目并完成构建
- [x] 实现固定回环地址的 Zotero 只读连接
- [x] 实现最多 3 篇顶层文献及 children/Collection/Extra 的读取与显示
- [x] 实现附件、Zotero 笔记、IF 与分区字段解析
- [x] 使用本地 mock HTTP 覆盖正常探针、403/404/500、无效 JSON、断开连接和禁重定向
- [x] 生成脱敏真实 fixture并通过写盘前隐私策略校验
- [x] 验证 SQLite FTS5 trigram 中文子串
- [x] 完成 Rust、TypeScript 检查与测试
- [x] 使用真实 Zotero 库复验三篇文献、PDF、note、Collection 与 IF 字段

## Phase 1：数据根目录和数据库（已完成）

- [x] 首次启动目录选择与便携定位文件
- [x] 创建数据库、配置、备份、导出、日志和缓存目录
- [x] migration 0001 与全部核心表
- [x] foreign keys、WAL、NORMAL synchronous 与 busy timeout
- [x] migration/元数据事务
- [x] 迁移前自动备份、每日自动备份和最近 10 个保留策略
- [x] 手动备份与备份列表
- [x] 本地错误日志
- [x] 丢失目录/数据库明确报错且不静默新建
- [x] 单实例和第二实例聚焦
- [x] 重启持久化、实例 UUID、迁移备份与完整性测试

## Phase 2–9（尚未开始）

2. 项目/模块 CRUD、三栏基础布局和图谱视口
3. Zotero 搜索、完整导入、附件/笔记、字段映射和多项目复用
4. Cytoscape 文献气泡图谱、手动位置与一次性布局
5. 关键条目、多级 Markdown 笔记和提升节点
6. 人工关系系统、作用域和外部关联
7. 本地知识搜索、索引同步和定位
8. 刷新、缺失/重绑、备份恢复与导出
9. 性能预算、Windows 打包与发布验证

每阶段必须独立完成、测试并记录迁移、风险和未完成项；不得跨阶段堆叠未验证功能。
