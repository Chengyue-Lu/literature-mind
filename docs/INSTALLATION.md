# LiteratureMind 0.2.0 安装与数据目录说明

## 系统要求

- Windows 10/11 x64。
- Microsoft Edge WebView2 Runtime 已安装。Windows 11 和多数仍受支持的 Windows 10 通常已包含；本安装包不会联网下载运行时。
- Zotero Desktop 仅在需要搜索、导入或刷新来源数据时启动；其余本地功能离线可用。

## 安装

推荐运行：

```text
src-tauri\target\release\bundle\nsis\LiteratureMind_0.2.0_x64-setup.exe
```

安装包使用当前用户模式，不要求把科研数据库放入安装目录。当前 0.2.0 未使用代码签名证书，Windows SmartScreen 可能显示“未知发布者”；请核对下方 SHA-256 后再运行。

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
├── logs\
└── cache\
```

数据库、笔记、关系、搜索索引和图位置只保存在该目录。Zotero PDF 不会复制进来。可执行文件旁的定位 JSON 只保存数据根路径，不含科研内容。

## Zotero 连接

在 Zotero 高级设置中允许本机其他应用通信。LiteratureMind 只连接固定地址 `http://127.0.0.1:23119/api`，只发送 GET，不需要在线 API Key，不读取或修改 `zotero.sqlite`。

Zotero 关闭时，项目、图谱、关键条目、笔记、关系、搜索、备份和导出仍可使用。重新打开 Zotero 后可刷新单篇或整个项目。

## 更新、移动与卸载

- 更新前建议在设置页创建手动备份。
- 0.2.0 数据库 schema 为 v4；旧 schema 会先自动备份再执行前向 migration。v4 新增独立笔记表与搜索索引，不会改变已有项目、文献或笔记。
- 移动便携 EXE 时同时移动 `literaturemind.root.json`，或在新位置重新选择同一科研数据目录。
- 卸载应用不会把用户主动选择的外部科研数据目录当作安装文件删除。仍建议保留手动备份和 JSON/Markdown 导出。
- 恢复备份会先生成 `pre-restore-*` 安全副本，并要求两次确认。

## 发布文件校验

```text
literature-mind.exe
SHA-256 36CED3434BB6D5EDE73A56F2D75F93C3AA3F91432E13B4171789A74FAE685210

LiteratureMind_0.2.0_x64-setup.exe
SHA-256 698FF88F79B7DFFF5C11C57EA9BDE7D432B382AAE9A4D4047F9618F23209A091
```

若重新构建，哈希会变化，应以新构建后 `Get-FileHash` 的结果为准。
