# LiteratureMind

LiteratureMind 是面向 Windows 的本地优先科研文献知识图谱软件。Zotero 仅作为只读元数据和附件来源，所有 LiteratureMind 科研数据保存在用户指定的本地目录。

0.1.1 已完成构建指南 Phase 0–9，并修复 Windows 首次选择科研数据目录时无法定位当前 EXE 的问题。软件包括真实 Zotero Local API 字段探查、便携数据根目录、前向 SQLite migrations、项目/多级模块 CRUD、Zotero 只读搜索与完整导入、持久化文献气泡图谱、关键条目与多级 Markdown 笔记、人工关系系统、中文 trigram 本地知识搜索、安全刷新/重绑、备份恢复、项目导出，以及 Windows release/NSIS 发布验证。

## Windows 0.1.1

- 便携 EXE：`src-tauri/target/release/literature-mind.exe`
- 当前用户安装包：`src-tauri/target/release/bundle/nsis/LiteratureMind_0.1.1_x64-setup.exe`
- 安装与数据目录说明：`docs/INSTALLATION.md`

## 本地开发

本项目不要求安装全局 CLI。依赖准备完成后执行：

```powershell
pnpm lint
pnpm test
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri dev
```

技术探针只向固定地址 `http://127.0.0.1:23119/api` 发出 GET 请求，不接受用户自定义 URL，不写入 Zotero，也不读取 `zotero.sqlite`。

## 文档入口

- `docs/PRODUCT.md`：不可变产品边界
- `docs/ARCHITECTURE.md`：前后端边界与阶段架构
- `docs/DATABASE.md`：数据库冻结策略
- `docs/PHASES.md`：阶段任务清单
- `docs/ZOTERO_API.md`：Phase 0 实测报告
- `docs/PHASE1.md`：Phase 1 完成报告
- `docs/PHASE2.md`：Phase 2 完成报告
- `docs/PHASE3.md`：Phase 3 完成报告
- `docs/PHASE4.md`：Phase 4 完成报告
- `docs/PHASE5.md`：Phase 5 完成报告
- `docs/PHASE6.md`：Phase 6 完成报告
- `docs/PHASE7.md`：Phase 7 完成报告
- `docs/PHASE8.md`：Phase 8 完成报告
- `docs/PHASE9.md`：Phase 9 完成报告
- `docs/REQUIREMENTS_AUDIT.md`：MVP 逐项审计
- `docs/INSTALLATION.md`：安装、数据目录、升级与文件校验
