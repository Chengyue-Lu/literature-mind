# LiteratureMind

LiteratureMind 是面向 Windows 的本地优先科研文献知识图谱软件。Zotero 仅作为只读元数据和附件来源，所有 LiteratureMind 科研数据保存在用户指定的本地目录。

0.2.0 在完整 MVP 上重新组织图谱工作区：项目总层、项目模块层、模块文献层和文献聚焦伪子层逐级展开；空白区域可自由平移并取消选择，右键空白处可直接添加文献。文献改用矩形节点，可按偏好显示英文或 Extra 中的中文译名，同时新增可搜索、自动保存的独立 Markdown 笔记。

## Windows 0.2.0

- 便携 EXE：`src-tauri/target/release/literature-mind.exe`
- 当前用户安装包：`src-tauri/target/release/bundle/nsis/LiteratureMind_0.2.0_x64-setup.exe`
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
- `docs/UX_0.2.0.md`：分层图谱、标题语言、右键添加与独立笔记
