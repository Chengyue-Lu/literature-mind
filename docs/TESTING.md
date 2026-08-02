# LiteratureMind 测试与发布验证

本文只维护当前测试入口和发布检查。历史版本的测试数字归入 [版本变更记录](history/CHANGELOG.md)，不再逐版本重复累积。

## 当前自动化基线

1.0.0 当前基线：

- TypeScript 严格检查和 Vite 生产构建通过。
- 13 个前端测试文件、45 项测试通过。
- 72 项 Rust 测试通过。
- Zotero 插件 23 项逻辑、运行时接口与清单测试通过；脚本语法检查和 XPI 构建沿用发布检查流程。
- 当前 schema version 为 15。
- Windows 1.0.0 release EXE 与 NSIS 安装包构建通过；发布验收采用现有数据根启动、覆盖安装和高频研究板路径的人工冒烟结果。

## 日常验证

在仓库根目录运行：

```powershell
pnpm lint
pnpm test
pnpm build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
node --test zotero-plugin/tests/core.test.cjs zotero-plugin/tests/manifest.test.cjs zotero-plugin/tests/prompt.test.cjs
node --check zotero-plugin/bootstrap.js
node --check zotero-plugin/core.js
node --check zotero-plugin/literature-mind.js
node --check zotero-plugin/chrome/content/preferences.js
powershell -ExecutionPolicy Bypass -File zotero-plugin/build.ps1
```

只改文档时至少执行 Markdown 本地链接检查和 `git diff --check`；不要求重建应用。

## 重点覆盖范围

- 数据根选择、定位文件、数据库重开、migration、备份完整性和恢复安全副本。
- Zotero 固定回环 GET、禁代理/重定向、搜索/导入/刷新、404 缺失保留和 PDF 路径复验。
- 项目、模块、分栏、文献归属、标签、独立笔记、研究条目和关系的数据约束。
- 正文稳定 ID 引用、派生索引、回溯、失效目标和重命名兼容。
- 研究板模板、多源引用、来源跟随/冻结/失效诊断、板内连接、位置/尺寸/视口、文字与图片粘贴、图片拖入/Blob 显示、键盘删除边界和项目导出。
- 工作区导航、图谱投影、证据拖动、论文工作台、最近编辑文献和大列表渐进渲染。
- 1000 节点/2000 边图谱与 5000 文献/20000 知识文档搜索预算。
- Zotero 插件桥接的回环绑定、单次限时配对、令牌鉴权、心跳、目标读取、属性保留、来源定位和载荷规范化。

## 原生窗口复核

涉及布局、拖动、缩放、焦点、文件选择或安装行为时，需要在 Windows 原生应用中复核，至少覆盖：

1. 从真实数据根启动，确认不会创建空白替代库。
2. 进入本轮修改页面，验证主路径和空状态。
3. 验证高 DPI、窄窗口、侧栏折叠和滚动行为。
4. 若写入测试数据，结束前恢复或删除测试记录。
5. 正常关闭并重启，确认需要持久化的状态可恢复。

## 发布检查

```powershell
pnpm tauri build
Get-FileHash src-tauri/target/release/literature-mind.exe -Algorithm SHA256
Get-FileHash src-tauri/target/release/bundle/nsis/LiteratureMind_1.0.0_x64-setup.exe -Algorithm SHA256
Get-FileHash zotero-plugin/dist/LiteratureMind-Zotero-0.2.3.xpi -Algorithm SHA256
```

发布前还需确认：

- `package.json`、`src-tauri/tauri.conf.json` 和安装文档版本一致。
- 安装包为 current-user 模式，WebView2 使用系统已有运行时。
- 便携 EXE 和覆盖安装均能读取既有数据根。
- 发布目录只保留当前需要交付的安装包，不堆积旧 release。
- 将新哈希写入 [安装文档](INSTALLATION.md)，并把用户可见变化追加到变更记录。
