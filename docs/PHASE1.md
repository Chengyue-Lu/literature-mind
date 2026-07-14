# Phase 1 完成报告

日期：2026-07-15

## 完成内容

- 用户首次启动选择科研数据目录，应用创建固定 LiteratureMind 子目录。
- 可执行文件旁保存只含数据根路径的便携定位文件。
- migration 0001 建立构建指南规定的全部核心表、约束、索引和 FTS5 trigger。
- SQLite 启用 foreign keys、WAL、NORMAL synchronous 与 5000 ms busy timeout。
- migration 和元数据修改使用 IMMEDIATE 事务。
- 迁移前、每日首次写入和手动操作使用 SQLite Backup API，备份后执行完整性检查。
- 自动备份保留最近 10 个；手动备份不自动清理。
- 配置文件包含默认 IF/分区映射。
- 本地日志写入用户数据目录。
- 定位目录或主数据库缺失时明确报错，不创建空白替代库。
- Tauri 单实例已启用，第二实例退出并聚焦第一窗口。

## 修改文件

- `src-tauri/migrations/0001_initial.sql`
- `src-tauri/src/data_root.rs`
- `src-tauri/src/config.rs`
- `src-tauri/src/db/`
- `src-tauri/src/state.rs`
- `src-tauri/src/logging.rs`
- `src-tauri/src/commands/app.rs`
- `src/features/settings/appApi.ts`
- `src/types/app.ts`
- `src/app/App.tsx`

## 数据迁移

schema version 从 0 升至 1。首次新建不需要迁移前备份；已有数据库升级前生成 `migration-pre-v0-*.sqlite`。向前版本检查会拒绝打开高于当前软件支持版本的数据库。

## 测试结果

- Rust：24 个测试通过。
- TypeScript strict 检查、前端测试和 Vite 生产构建通过。
- Tauri Windows debug 构建通过。
- 双进程冒烟验证：第一实例持续响应，第二实例以状态 0 退出。

## 尚未完成

- 备份恢复属于 Phase 8。
- 项目/模块 CRUD、主界面三栏与图谱视口属于 Phase 2。
- 正式 release 安装包属于 Phase 9。

## 已知风险

- 便携定位文件要求可执行文件目录可写；若最终安装到受保护目录，Phase 9 需采用明确的便携发布位置或提供可理解的权限提示。
- 当前前端测试仍使用 Node 内置测试器；Vitest/RTL 依赖未在离线缓存中，未擅自安装。

## 下一阶段

进入 Phase 2：项目和模块 Repository/Service/Command、三栏主界面、空图谱骨架、项目/模块节点和图谱视口持久化。
