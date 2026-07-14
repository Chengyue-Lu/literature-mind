# LiteratureMind

LiteratureMind 是面向 Windows 的本地优先科研文献知识图谱软件。Zotero 仅作为只读元数据和附件来源，所有 LiteratureMind 科研数据将在后续阶段保存在用户指定的本地目录。

当前仓库严格处于 **Phase 0 技术探针**：验证 Tauri 2、React、TypeScript、Windows WebView2、Zotero Desktop Local API 与 SQLite FTS5 trigram。正式项目/模块数据库、文献导入和气泡图谱尚未实现。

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

