# LiteratureMind

LiteratureMind 是面向 Windows 的本地优先科研文献知识工作区。它把 Zotero 中的书目信息与本地项目、模块、证据分栏、研究条目、独立笔记、关系图谱和空间研究板连接起来，让“收集文献”继续向“整理证据和形成研究判断”推进。

> 当前版本：1.0.0 · schema v15 · Windows 10/11 x64
> 当前状态：1.0 正式版；核心工作流、研究板内容投递和 Zotero 9 快速采集闭环可用。

## 设计原则

- 本地优先：科研数据库、笔记、关系、图谱位置和图片资产保存在用户指定目录。
- Zotero 只读：只连接 Zotero Desktop 固定本机 API，不写回 Zotero，也不直接读取 `zotero.sqlite`。
- 人工判断优先：关系、关键结论和研究组织由用户建立，不自动生成结论。
- 工作区分工：结构、证据、图谱、论文阅读和空间排布使用不同视图，不把所有内容堆在一张图中。
- 离线可用：Zotero 关闭后，已经导入的项目、笔记、关系、搜索和研究板仍可使用。

## 核心工作区

| 工作区 | 主要用途 |
| --- | --- |
| 首页 | 查看资料规模，继续最近项目、独立笔记和最近编辑文献 |
| 项目结构 | 浏览项目、模块、项目根文献及各模块下的文献和笔记 |
| 模块证据板 | 自定义研究分栏，通过拖放或批量模式整理文献与独立笔记 |
| 融合图谱 | 在当前项目中观察模块、文献、关键条目和独立笔记的联系 |
| 论文工作台 | 阅读元数据和摘要，维护关键条目、论文笔记、关系及项目归属 |
| 独立笔记 | 使用 Markdown 记录跨文献思考，并通过稳定 ID 引用和回溯连接本地内容 |
| 空间研究板 | 自由排布文献、笔记、关键条目、论文笔记、文字和图片，构建研究方向或论证草图 |

## 五分钟开始使用

1. 安装或启动 LiteratureMind，选择一个本地父目录作为科研数据位置。
2. 启动 Zotero，并在其高级设置中允许本机其他应用通信。
3. 在 LiteratureMind 首页新建项目，再按研究问题建立模块。
4. 点击“添加文献”，从总文献库复用已有条目，或从 Zotero 搜索并导入。
5. 在证据板整理材料，在论文工作台记录结论和条目，再用独立笔记或研究板进行跨文献综合。

需要更短的采集路径时，可安装仓库随附的 Zotero 9 插件：右键文献直接发送到项目/模块，或把 PDF 选中文字发送为可回溯来源的关键条目。插件安装和配对见[使用指南](docs/USAGE.md#23-安装-zotero-快速采集插件可选)。

完整操作见[使用指南](docs/USAGE.md)，首次安装和数据目录说明见[安装文档](docs/INSTALLATION.md)。

## 数据与隐私

LiteratureMind 不包含账号、云同步、遥测、在线检索、远程 AI 或 Zotero 写操作。前端不把科研内容写入浏览器 Web Storage；SQLite、文件访问、备份、导出和 Zotero 请求均由 Rust 后端处理。

默认数据结构：

```text
用户选择的父目录\
└── LiteratureMind\
    ├── literature_mind.sqlite
    ├── config.json
    ├── backups\
    ├── exports\
    ├── assets\original\
    ├── logs\
    └── cache\
```

数据库备份不复制 `assets\original\` 中的研究板图片。换机、完整灾备或迁移数据时，应复制整个 `LiteratureMind\` 目录。

## Windows 1.0.0

- 便携 EXE：`src-tauri/target/release/literature-mind.exe`
- 当前用户安装包：`src-tauri/target/release/bundle/nsis/LiteratureMind_1.0.0_x64-setup.exe`
- Zotero 9 插件：`zotero-plugin/dist/LiteratureMind-Zotero-0.2.3.xpi`
- 安装包未使用代码签名证书，可能触发 Windows SmartScreen；请按安装文档核对 SHA-256。

## 本地开发

技术栈：Tauri 2、React 19、TypeScript、Vite、Rust、SQLite/rusqlite 和 Cytoscape.js。

项目不要求安装全局 Tauri CLI。准备好 Node.js、pnpm、Rust/Cargo 和 WebView2 后，在仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm lint
pnpm test
pnpm build
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri dev
```

完整检查和 Windows 发布流程见[测试文档](docs/TESTING.md)。

## 项目结构

```text
literature-mind/
├── src/                  # React 前端与工作区
├── src-tauri/            # Rust 后端、数据库、迁移和 Windows 打包
├── fixtures/             # 脱敏测试数据
├── prototypes/           # 早期界面原型
├── zotero-plugin/        # Zotero 9 快速采集插件源码、测试与 XPI 构建
└── docs/                 # 当前文档、路线图、历史和参考资料
```

## 当前边界与后续方向

当前研究板尚不支持多选、框选、分组、复制和图片缩略图；论文工作台中的关键条目和论文笔记会作为独立内容卡投递到研究板，默认挂载在论文下方，也可拖出为带结构连接的自由卡。项目 JSON/Markdown 导出可选复制当前项目实际引用的研究板图片。Zotero 9 插件只覆盖单篇文献和当前 PDF 划线发送；划线可选择发送原文、Translate for Zotero 当前译文或双语内容，并记录附件、页码和可用的批注 Key 供论文工作台反向定位。文献已在 LiteratureMind 时会直接写入其论文工作台，尚未导入时才要求选择项目或模块。当前不提供双向同步、批量发送或 Zotero 写操作。

后续优先级和明确边界见[路线图](docs/ROADMAP.md)。

## 文档

- [使用指南](docs/USAGE.md)：从首次启动到日常研究工作流
- [安装与数据目录](docs/INSTALLATION.md)：安装、升级、迁移和文件校验
- [产品定义](docs/PRODUCT.md)：产品定位、不可变约束和当前范围
- [架构](docs/ARCHITECTURE.md)：前后端职责、运行时数据流和安全边界
- [数据库](docs/DATABASE.md)：schema、备份、迁移和数据目录
- [测试与发布](docs/TESTING.md)：当前验证命令和发布检查
- [路线图](docs/ROADMAP.md)：尚未完成的方向
- [版本变更记录](docs/history/CHANGELOG.md)：历史版本与数据兼容性
- [完整文档导航](docs/README.md)：文档分类和维护规则
