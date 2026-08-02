# LiteratureMind

> 把 Zotero 中的文献，继续整理成可以推理、引用和推进研究的本地工作区。

LiteratureMind 是一款面向 Windows 的本地优先科研文献知识工具。它不替代 Zotero，而是承接 Zotero 之后的工作：按项目组织材料、整理证据、提炼论文内容、记录跨文献思考，并在研究板和图谱中建立研究语境。

**1.0.0 正式版 · Windows 10/11 x64 · Zotero 9 · schema v15**

[下载 1.0.0](https://github.com/Chengyue-Lu/literature-mind/releases/tag/v1.0.0) · [使用指南](docs/USAGE.md) · [安装与数据目录](docs/INSTALLATION.md) · [路线图](docs/ROADMAP.md)

## 从“收集文献”到“形成判断”

```mermaid
flowchart LR
    Z["Zotero 文献与 PDF"] --> P["项目与模块"]
    P --> E["证据分栏"]
    E --> W["论文工作台"]
    W --> N["独立笔记与本地引用"]
    W --> B["空间研究板"]
    N --> G["融合图谱与回溯"]
    B --> G
```

Zotero 继续负责书目、附件和 PDF；LiteratureMind 保存你的项目结构、关键条目、笔记、关系、研究板排布和图片资产。科研判断始终由用户建立，软件不会自动生成结论或擅自修改 Zotero。

## 核心能力

### 项目化组织

- 用项目和多级模块拆分研究方向、问题、实验或章节。
- 文献可以保留在项目根，也可以加入多个模块和多个项目。
- 每个模块拥有自定义证据分栏，并保留“未分类”内容。
- 项目重要度、标签、模块和分栏归属互不干扰全局文献记录。

### 论文工作台

- 集中查看书目信息、摘要、附件、影响因子和 Zotero 只读笔记。
- 记录核心结论、参考思想、方法、数据与证据、局限和研究问题。
- 使用多级 Markdown 论文笔记，并在结构概览与研究内容模式间切换。
- 从 Zotero PDF 划线条目返回原 PDF 页或批注位置。

### 独立笔记与引用回溯

- 创建全局、项目根或模块级独立笔记。
- 在正文中通过稳定 ID 引用文献、模块、关键条目和其他笔记。
- 自动显示“引用了什么”和“被谁引用”，改名不会破坏引用。
- 手工语义关系与普通正文引用分开维护，避免关系图谱失控。

### 空间研究板

- 放入文献、独立笔记、关键条目、论文笔记、文字、图片、网页链接和本机文件引用。
- 将论文内容挂载在文献下方，或拖出成为带结构连接的自由卡。
- 调整卡片尺寸和位置，建立可选中、可删除的曲线语义连接。
- 直接粘贴文字或图片；视野、缩放和布局自动保存。
- JSON/Markdown 导出可选择一并复制当前项目实际引用的图片。

### 图谱、搜索与继续工作

- 融合图谱按当前项目呈现模块、文献、关键条目和独立笔记。
- 本地搜索覆盖文献、关键条目、论文笔记、独立笔记和关系说明。
- 首页保留最近项目、最近笔记和最近编辑文献入口。
- 前进/后退恢复语义位置，左右侧栏支持折叠和宽度调整。

## Zotero 9 快速采集

仓库附带 LiteratureMind Bridge 插件：

- 右键 Zotero 文献，发送到 LiteratureMind 项目根或模块。
- 将 PDF 当前选区发送为原文、译文或双语关键条目。
- 已导入文献直接写入对应论文工作台；未导入时才选择项目和模块。
- 自动配对本机应用，失败时使用 Windows 系统通知。
- 默认使用工具菜单或 `Ctrl+Shift+M`，避免干扰 Translate for Zotero 的选区界面。

插件只连接 `127.0.0.1:23120`，不会直接访问 LiteratureMind SQLite，也不会写入 Zotero。详细安装和操作见[使用指南](docs/USAGE.md#23-安装-zotero-快速采集插件可选)。

## 下载

| 文件 | 用途 |
| --- | --- |
| [LiteratureMind_1.0.0_x64-setup.exe](https://github.com/Chengyue-Lu/literature-mind/releases/download/v1.0.0/LiteratureMind_1.0.0_x64-setup.exe) | 推荐的 Windows 当前用户安装包 |
| [LiteratureMind_1.0.0_portable_x64.exe](https://github.com/Chengyue-Lu/literature-mind/releases/download/v1.0.0/LiteratureMind_1.0.0_portable_x64.exe) | 便携版主程序 |
| [LiteratureMind-Zotero-0.2.3.xpi](https://github.com/Chengyue-Lu/literature-mind/releases/download/v1.0.0/LiteratureMind-Zotero-0.2.3.xpi) | Zotero 9 快速采集插件 |

当前安装包没有代码签名，Windows SmartScreen 可能显示“未知发布者”。请按[安装文档](docs/INSTALLATION.md#发布文件校验)核对 SHA-256。

## 五分钟开始使用

1. 安装或启动 LiteratureMind，选择一个长期使用的本地父目录。
2. 新建研究项目，并按问题、章节或实验建立模块。
3. 从总文献库复用已有条目，或从 Zotero 搜索并导入。
4. 在证据板整理材料，在论文工作台提炼结论和条目。
5. 使用独立笔记进行跨文献写作，或在研究板中排布论证与研究方向。

完整流程见[使用指南](docs/USAGE.md)。

## 数据与隐私

- 科研数据库、笔记、关系、图谱位置和图片资产都保存在用户指定目录。
- 不提供账号、云同步、遥测、远程 AI 或在线文献抓取。
- Zotero Local API 只读；不读取或修改 `zotero.sqlite`。
- Zotero 关闭后，已导入的项目、笔记、搜索、关系和研究板仍可离线使用。
- 数据库备份不包含研究板图片原件；完整灾备和换机应复制整个 `LiteratureMind\` 数据目录。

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

## 本地开发

技术栈：Tauri 2、React 19、TypeScript、Vite、Rust、SQLite/rusqlite 和 Cytoscape.js。

```powershell
pnpm install --frozen-lockfile
pnpm lint
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml
pnpm tauri dev
```

项目不要求安装全局 Tauri CLI。完整测试和 Windows 发布流程见[测试文档](docs/TESTING.md)。

## 文档

- [使用指南](docs/USAGE.md)：从首次启动到日常研究工作流
- [安装与数据目录](docs/INSTALLATION.md)：安装、升级、迁移与文件校验
- [产品定义](docs/PRODUCT.md)：产品定位、约束与 1.0 范围
- [架构](docs/ARCHITECTURE.md)：前后端职责和本地数据流
- [数据库](docs/DATABASE.md)：schema、备份和迁移
- [路线图](docs/ROADMAP.md)：1.0 之后的增强方向
- [版本变更记录](docs/history/CHANGELOG.md)：历史版本和兼容性

当前明确不包含云同步、远程 AI、自建 PDF 阅读器、Zotero 写操作或自动生成研究关系。研究板多选/框选、图片缩略图和更完整的资产管理列入后续路线图。
