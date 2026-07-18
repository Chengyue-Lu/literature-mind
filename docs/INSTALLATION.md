# LiteratureMind 0.6.0 安装与数据目录说明

## 系统要求

- Windows 10/11 x64。
- Microsoft Edge WebView2 Runtime 已安装。Windows 11 和多数仍受支持的 Windows 10 通常已包含；本安装包不会联网下载运行时。
- Zotero Desktop 仅在需要搜索、导入或刷新来源数据时启动；其余本地功能离线可用。

## 安装

推荐运行：

```text
src-tauri\target\release\bundle\nsis\LiteratureMind_0.6.0_x64-setup.exe
```

安装包使用当前用户模式，不要求把科研数据库放入安装目录。当前 0.6.0 未使用代码签名证书，Windows SmartScreen 可能显示“未知发布者”；请核对下方 SHA-256 后再运行。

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
- 0.6.0 数据库 schema 仍为 v7；本版不新增 migration。首页/结构/证据板/图谱/论文工作台模式、显示大小、信息密度和侧栏状态使用现有 `app_meta` 保存，旧数据库缺省时自动采用安全默认值。
- “恢复上次工作区”默认开启；可在设置中关闭，或使用“重置层级与视野位置”清空所有层级的缩放、平移和最后访问位置。
- 移动便携 EXE 时同时移动 `literaturemind.root.json`，或在新位置重新选择同一科研数据目录。
- 卸载应用不会把用户主动选择的外部科研数据目录当作安装文件删除。仍建议保留手动备份和 JSON/Markdown 导出。
- 恢复备份会先生成 `pre-restore-*` 安全副本，并要求两次确认。

## 发布文件校验

```text
literature-mind.exe
SHA-256 7EEE151D1DD5224448CE3C8405F9E8EE6EA74DAE93CCF9321CC1AEE22A7866EB

LiteratureMind_0.6.0_x64-setup.exe
SHA-256 C83FDCBEA0080954A6857B81FA5CABB7BC15597A48700F8DBAE26AC231123A6D
```

若重新构建，哈希会变化，应以新构建后 `Get-FileHash` 的结果为准。
