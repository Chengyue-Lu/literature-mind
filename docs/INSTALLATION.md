# LiteratureMind 1.0.0 安装与数据目录说明

## 系统要求

- Windows 10/11 x64。
- Microsoft Edge WebView2 Runtime 已安装。Windows 11 和多数仍受支持的 Windows 10 通常已包含；本安装包不会联网下载运行时。
- Zotero Desktop 仅在需要搜索、导入或刷新来源数据时启动；其余本地功能离线可用。

## 安装

推荐运行：

```text
src-tauri\target\release\bundle\nsis\LiteratureMind_1.0.0_x64-setup.exe
```

安装包使用当前用户模式，不要求把科研数据库放入安装目录。当前 1.0.0 未使用代码签名证书，Windows SmartScreen 可能显示“未知发布者”；请核对下方 SHA-256 后再运行。

也可将 `src-tauri\target\release\literature-mind.exe` 复制到用户有写权限的固定目录，作为便携版本运行。便携版本旁会保存一个很小的 `literaturemind.root.json` 定位文件。

## 首次启动

1. 启动 LiteratureMind。
2. 选择一个本地父目录，例如 `D:\Research`。
3. 软件会创建 `D:\Research\LiteratureMind\`，其中包含：

```text
LiteratureMind\
├── literature_mind.sqlite
├── config.json
├── backups\auto\
├── backups\manual\
├── exports\
├── assets\original\
├── logs\
└── cache\
```

数据库、笔记、关系、研究板、研究板图片、搜索索引和图位置只保存在该目录。Zotero PDF 不会复制进来。可执行文件旁的定位 JSON 只保存数据根路径，不含科研内容。

## Zotero 连接

在 Zotero 高级设置中允许本机其他应用通信。LiteratureMind 只连接固定地址 `http://127.0.0.1:23119/api`，只发送 GET，不需要在线 API Key，不读取或修改 `zotero.sqlite`。

Zotero 关闭时，项目、图谱、关键条目、笔记、关系、搜索、备份和导出仍可使用。重新打开 Zotero 后可刷新单篇或整个项目。

## Zotero 快速采集插件

插件包位于：

```text
zotero-plugin\dist\LiteratureMind-Zotero-0.2.3.xpi
```

在 Zotero 9 的“工具 → 插件”中通过齿轮菜单选择“Install Plugin From File…”并选择该 XPI。安装后在 LiteratureMind“设置 → 插件连接”开始两分钟配对，再到 Zotero 设置的 LiteratureMind 页面点击“自动连接”。插件只向固定回环地址 `127.0.0.1:23120` 发送带令牌的请求，不修改 Zotero。PDF 划线默认通过工具菜单或 `Ctrl+Shift+M` 发送，不改写翻译插件使用的选区结果区域；发送窗口可预览并选择原文、译文或双语，并记录可反向定位的附件、页码和批注信息。

禁用或卸载插件不会删除已导入 LiteratureMind 的内容。若令牌疑似泄露，可在 LiteratureMind 设置中重新生成；这会使 Zotero 中保存的旧令牌失效。

## 更新、移动与卸载

- 更新前建议在设置页创建手动备份。
- 1.0.0 正式冻结当前核心工作流；数据库继续使用 schema v15，不新增迁移，既有 0.14.0 数据可直接打开。
- 0.14.0 将数据库升级到 schema v15：研究板支持链接/本机文件资源，并将原来嵌在文献卡内的投递内容迁移为可挂载或自由排布的独立子卡。项目 JSON/Markdown 导出可选择复制实际引用的研究板图片并使用相对路径。
- 0.13.1 修复 Zotero 插件设置页初始化卡住和 Windows 来源回溯无法唤起 Zotero 的问题；数据库 schema 为 v13。
- 0.13.0 将数据库升级到 schema v13，为 Zotero PDF 划线关键条目增加结构化来源、页码和批注定位。旧库升级前会自动创建并校验数据库备份，原有关键条目内容保持不变。
- 0.12.0 将数据库升级到 schema v12，为研究板增加关键条目/论文笔记稳定引用、来源跟随和冻结快照。
- 0.10.1 将数据库升级到 schema v11，增加独立笔记分栏归属与项目文献标签。若从旧版本更新，升级前会自动创建并校验数据库备份，再依次执行尚未应用的前向迁移；原有项目、模块、文献、笔记、研究板、图谱位置与设置保持不变。旧的非默认项目角色会迁移为项目标签，默认 `supporting` 不生成无意义标签。
- 研究板图片原件位于 `assets\original\`。当前数据库备份不复制图片原件；需要完整备份、换机或移动数据时，请复制整个 `LiteratureMind\` 目录，而不是只复制 SQLite 文件。
- 全局字号、信息密度、左右栏状态和右栏宽度使用 `app_meta` 保存；旧版 `ui_scale` 不再参与布局。
- “恢复上次工作区”默认开启；可在设置中关闭，或使用“重置层级与视野位置”清空所有层级的缩放、平移和最后访问位置。
- 移动便携 EXE 时同时移动 `literaturemind.root.json`，或在新位置重新选择同一科研数据目录。
- 卸载应用不会把用户主动选择的外部科研数据目录当作安装文件删除。仍建议保留手动备份和 JSON/Markdown 导出。
- 恢复备份会先生成 `pre-restore-*` 安全副本，并要求两次确认。

## 发布文件校验

```text
literature-mind.exe
SHA-256 6AC0DB29D677D767ED99AA2C76379DC71572A93407D2AABD3DE553E249058DB9

LiteratureMind_1.0.0_x64-setup.exe
SHA-256 5120296552EFDAE53B01B8E3B063B80714BD3A9829D97F42BFE530FA07386EDA

LiteratureMind-Zotero-0.2.3.xpi
SHA-256 DF01C1BDD1E665104B40F5CE3A9DC70FB2392868A3F4EE1B04D334FE3071F273
```

若重新构建，哈希会变化，应以新构建后 `Get-FileHash` 的结果为准。
