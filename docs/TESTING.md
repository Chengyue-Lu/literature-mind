# Phase 0 测试记录

日期：2026-07-15

## 已通过

- pnpm lint：TypeScript strict project build 通过。
- pnpm test：2 个前端格式化/确定性测试通过。
- pnpm build：Vite 生产构建通过；33 个模块，JS 200.02 kB / gzip 63.36 kB。
- cargo fmt --all：通过。
- cargo clippy --offline --all-targets --all-features -- -D warnings：通过。
- cargo test --offline --all-features：14 个 Rust 测试通过。
- pnpm tauri build --debug：生成 Windows debug EXE。
- 启动冒烟：连接真实 Zotero 时窗口持续运行、响应正常，窗口标题和句柄有效，随后由测试命令关闭。

Rust 覆盖：Zotero key 校验与路径注入拒绝、Collection 层级、Extra 冒号/等号映射、PDF 与 note 结构、fixture 脱敏、捆绑 SQLite FTS5 trigram 中文查询。

本地 mock HTTP 集成覆盖：只发送 GET、Zotero-API-Version 头、顶层文献→Collection→children 完整探针链、403 权限错误、404/500 API 错误、无效 JSON、Zotero 未启动，以及不跟随 HTTP 重定向。测试同时发现并修复了系统代理接管回环请求的问题；正式 Client 现在显式 no_proxy 直连 127.0.0.1。

## 环境处理

没有安装全局工具或系统环境，也没有修改 Zotero。pnpm 独立离线安装因本机 store 缺少 plugin-react tarball 而在下载前停止；本轮构建通过目录联接复用 stickydesk-develop 已有且版本一致的 node_modules。node_modules 被 Git 忽略，pnpm-lock.yaml 已生成。

前端早期阶段曾使用 Node 24 内置 test runner；用户授权项目独立依赖后，Phase 4 已迁移至指南指定的 Vitest + React Testing Library。

## 真实 Zotero 复验

- 使用显式 no_proxy 的 Rust Client 成功直连 Zotero Local API。
- 读取 3 篇真实顶层文献、25 个 Collection、3 个 PDF attachment 和 3 个 note child。
- 3 篇样本均从 Extra 的“影响因子”标签匹配到 IF。
- 三篇样本中没有出现可匹配的分区标签，因此分区保持空值，不做猜测。
- PDF 路径信息来自 links.enclosure；样本同时包含 imported_url 和 imported_file。
- Zotero note HTML 位于 child 的 data.note。
- data 中观察到 citationKey 字段；仍保留 Extra 原文用于后续兼容。
- 真实 fixture 已脱敏，并由第 14 个 Rust 测试按策略复验。

## 尚未通过

- 正式 release 构建、安装包与性能预算：属于后续阶段。

## Phase 1 增量验证

- Rust 测试总数增至 24，全部通过。
- 覆盖目录树、便携定位文件、默认配置、完整 schema、WAL/外键、每日备份、手动备份、重启持久化、实例 UUID、迁移前备份和主数据库丢失保护。
- Tauri 目录选择插件和单实例插件在现有本机缓存中完成离线 Rust 构建，没有安装全局环境。
- 双进程冒烟测试证明第二实例以状态 0 退出，第一实例保持响应。

## Phase 2 增量验证

- Rust 测试总数增至 28，全部通过。
- Workspace Service 集成测试覆盖三层模块、跨项目父模块拒绝、循环拒绝、模块子树删除、项目归档，以及节点位置和视口在数据库重开后恢复。
- `cargo fmt --check` 通过。
- `cargo clippy --offline --all-targets --all-features -- -D warnings` 通过，零警告。
- 前端 Node 测试总数增至 4，新增三层模块树和孤立模块可见性测试。
- TypeScript strict 检查和 Vite 生产构建通过；41 个模块，JS 218.86 kB / gzip 68.73 kB。
- `pnpm tauri build --no-bundle` release 构建通过，生成 `src-tauri/target/release/literature-mind.exe`。
- 本阶段没有安装依赖或修改系统环境，Rust 与 Tauri 构建均使用本机已有离线缓存。

## Phase 3 增量验证

- Rust 测试总数增至 34，全部通过；严格 Clippy 零警告。
- Zotero Client 测试新增搜索词 URL 编码、固定路径、GET only 与 API version header 验证。
- 完整解析测试覆盖作者、标签、Collection 路径、IF/分区、PDF enclosure 路径、主附件和 HTML note 纯文本清理。
- 导入集成测试覆盖单一全局 paper、两个项目复用、独立重要度、作者/附件/note 去重刷新、paper 图谱节点、跨项目模块整笔回滚。
- PDF 路径测试覆盖打开前重新确认文件存在，以及文件移除后的明确失败。
- TypeScript strict 检查、4 个前端测试和 Vite 生产构建通过；43 个模块，JS 224.36 kB / gzip 70.29 kB。
- 真实 Zotero 只读搜索复验：命中 1 个顶层书目条目，首项读取 3 个 children，完整读取 25 个 Collection；未执行导入或写库。
- `pnpm tauri build --no-bundle` release 构建通过，更新 `src-tauri/target/release/literature-mind.exe`。
- 本阶段未安装任何依赖或修改系统环境。

## Phase 4 增量验证

- 用户明确授权后，仅删除 LiteratureMind 自身 `node_modules` Junction；`stickydesk-develop/node_modules` 目标保持不变。
- 在当前项目建立独立依赖目录，锁定 Cytoscape 3.34.0 和 Vitest/React Testing Library 测试依赖；未全局安装或升级任何环境。
- Rust 34 个测试与严格 Clippy 通过；导入集成测试扩展覆盖 Phase 4 图谱字段和移除语义。
- Vitest：4 个文件、6 个测试通过；React Testing Library 交互测试通过。
- 500 文献 + 500 边 preset 构图约 25–30 ms，1000 次位置更新满足 1 秒测试预算；没有启动持续布局。
- TypeScript strict 与 Vite 生产构建通过，Cytoscape 独立 chunk 442.92 kB / gzip 141.93 kB。
- `pnpm tauri build --no-bundle` Windows release 构建通过。

## Phase 5 增量验证

- Rust 测试总数增至 37，全部通过；严格 Clippy 零警告。
- 关键条目集成测试覆盖 CRUD、完整集合排序、提升/撤销知识节点，以及数据库重开后的持久化。
- 多级笔记集成测试覆盖三层父子树、600 ms 前端自动保存 payload、循环/跨文献父节点拒绝和确认后的子树级联删除。
- Zotero note 仅通过文献信息只读命令返回，前端测试确认只读来源区没有编辑控件。
- Vitest：5 个文件、8 个测试通过；新增 Markdown、KaTeX 和笔记自动保存交互覆盖。
- TypeScript strict 与 Vite 生产构建通过；文献详情及 Markdown/KaTeX 按需拆分，不进入约 224.76 kB 的主入口脚本。
- `pnpm tauri build --no-bundle` Windows release 构建通过。
- 依赖仅安装在 LiteratureMind 自身目录，未安装或升级全局 Node、pnpm、Rust 或系统组件。

## Phase 6 增量验证

- schema version 升至 2；v1 → v2 测试确认迁移前备份、旧关系保留和新增字段默认值。
- Rust 测试总数增至 39，全部通过；严格 Clippy 零警告。
- 人工关系集成测试覆盖类别/类型、全局/项目作用域、重复阻止、项目图谱隔离、临时外部节点、显式加入项目和删除关系不删除文献。
- Vitest：6 个文件、9 个测试通过；关系表单交互测试验证显式目标、方向和类型 payload。
- TypeScript strict 与 Vite 生产构建通过；主入口约 228.63 kB / gzip 71.19 kB。

## Phase 7 增量验证

- schema version 升至 3；v2 → v3 测试确认迁移前备份和旧数据索引回填。
- Rust 测试总数增至 42，全部通过；严格 Clippy 零警告。
- 搜索集成测试覆盖五类实体、中英文、2 字符回退、更新/删除式 FTS 同步、索引重建和 PDF 内容排除。
- 5000 篇文献 + 20000 条关键条目规模测试通过 150 ms 常规查询预算，后端单批强制不超过 100 条。
- Vitest：7 个文件、11 个测试通过；覆盖防抖搜索、分组、定位和详情内具体条目聚焦。
- TypeScript strict 与 Vite 生产构建通过；主入口约 236.67 kB / gzip 73.34 kB。

## Phase 8 增量验证

- Rust 测试总数增至 47，全部通过；覆盖 Zotero 缺失标记、来源刷新、手动重绑、本地知识数据保留、Collection 只读端点与 key 校验、备份恢复安全副本和 JSON/Markdown 导出完整性。
- 导出测试向附件表写入 PDF 文件名与路径，确认项目 JSON 不包含附件、路径或 PDF 内容。
- 备份恢复测试使用真实 SQLite 文件完成备份、修改、恢复和恢复后查询，并确认自动创建 `pre-restore-*` 安全备份。
- Vitest：7 个文件、11 个测试通过；TypeScript strict 与 Vite 生产构建通过；主入口约 240.73 kB / gzip 74.51 kB。
- 项目使用自身真实 `node_modules`，原目录联接已按用户授权移除；未安装或升级全局 Node、pnpm、Rust 或系统组件。

## Phase 9 最终验证

- Rust 测试总数增至 50，全部通过；严格 Clippy 零警告。新增 DOI 规范化/自由文本年份、跨项目成员属性隔离和 1000 节点/2000 边 SQLite 图谱预算测试。
- 大图数据库查询约 9.98 ms，1000 个位置使用单事务 prepared statement 保存并重新加载约 12.57 ms。
- Vitest：7 个文件、14 个测试通过；1000 文献节点 + 2000 边 preset 图模型、拖线最近目标、字段映射展示和文献项目页均有覆盖。
- 前端规模测试断言构图低于 2 秒、1000 次位置帧更新低于 1 秒、增量 RSS 低于 250 MB；本次目标文件总耗时约 56 ms。
- 5000 文献 + 20000 知识文档搜索测试继续通过 150 ms 预算。
- 全新目录 release EXE 在 527 ms 出现可响应窗口，空工作区工作集约 23 MB；第二实例 48 ms 内 code 0 退出。
- `pnpm tauri build` 生成 15,022,080 byte release EXE 和 5,111,466 byte current-user NSIS 安装包。
- 最终 `pnpm lint`、`pnpm test`、`pnpm build`、`cargo fmt`、严格 Clippy、全部 Rust 测试和 diff whitespace 检查通过。

## 0.2.0 分层工作区增量验证

- schema version 升至 4；v3 → v4 前向迁移新增独立笔记及其 FTS 同步 trigger，迁移前仍创建校验备份。
- Rust 测试总数增至 54：新增中文标题 Extra 解析、标题语言偏好重启持久化、独立笔记 CRUD/重启持久化/搜索同步覆盖。
- Vitest 增至 8 个文件、17 个测试：新增层级图投影、中文标题缺失回退和独立笔记自动保存覆盖。
- 图谱选择只更新检查器，不再触发居中动画；空白点击取消选择，空白拖动保留视口，显式居中只作用于当前层。
- 项目、模块、文献和文献元数据伪子层使用同一项目图投影；伪子层元数据节点不写入数据库。
- TypeScript strict、Vite 生产构建、Rust fmt、严格 Clippy 和全部测试均通过。
- `pnpm tauri build` 生成 15,049,728 byte 的 0.3.0 release EXE 和 5,134,108 byte 的 current-user NSIS 安装包。
- 0.3.0 release EXE 在无定位文件的隔离便携目录中启动成功，窗口标题正确且可响应；启动未生成定位文件。
- `pnpm tauri build` 生成 15,090,176 byte 的 0.2.0 release EXE 和 5,128,858 byte 的 current-user NSIS 安装包。
- release EXE 在无定位文件的隔离便携目录中启动，1 秒内出现标题为“LiteratureMind · 本地科研工作区”的可响应窗口；启动前后未生成定位文件，确认仍等待用户明确选择数据目录。

## 0.3.0 视觉与层级笔记增量验证

- schema version 升至 5；独立笔记归属、连接唯一性、目标存在性、自连接防护、目标删除清理和搜索项目作用域均由数据库/Service 边界维护。
- Rust 54 个测试全部通过，独立笔记集成测试扩展覆盖项目归属、论文连接、自动保存、重启持久化和搜索 trigger。
- Vitest 增至 9 个文件、18 个测试；新增独立笔记图谱投影/连接边和结构化论文聚焦空状态测试。
- 1000 文献节点 / 2000 边规模测试继续通过；环境浮动仅在不超过 48 个节点时启用，并在系统要求减少动态效果时关闭。
- TypeScript strict、Vite 生产构建、Rust fmt、严格 Clippy 和全部测试均通过。

## 0.4.0 分层位置与动效偏好验证

- schema version 升至 6；独立笔记坐标以笔记和层级联合主键写入，服务层校验层级目标、有限坐标和安全范围。
- Rust 54 个测试全部通过；独立笔记集成测试覆盖分层坐标写入、数据库重开恢复，偏好测试覆盖标题语言和三级动效共同持久化。
- Vitest：9 个文件、20 个测试通过；新增连接目标搜索/类型筛选、保存坐标投影、三级悬浮尺度覆盖。
- TypeScript strict、Vite production build、Rust fmt、严格 Clippy 和完整 Tauri/NSIS 构建通过。
- 使用独立应用标识和隔离 schema v6 数据启动原生窗口，实操完成总层、项目切换、项目级笔记显示和笔记拖动；拖动后 `project:project-a` 坐标由 `(430, 150)` 更新为约 `(490, 260.59)`。
- 实操发现并修正高 DPI 下常驻工具条覆盖节点问题：高级操作收进“更多”，顶部栏进入紧凑模式，层级 fit 增加顶部安全留白。
- 正式 release EXE 为 15,164,416 byte；current-user NSIS 安装包为 5,146,792 byte。
- 清理 4 个旧版本安装包、4 个历史 smoke 目录、本轮 2 个 UI smoke 目录和临时 seed 二进制；发布目录只保留 0.4.0 安装包。

## 0.5.0 现代化界面与工作区恢复验证

- schema version 升至 7；新增分层视口与最后工作区状态，migration 同时迁移旧项目视口和模块级独立笔记位置键。
- Rust 55 个测试全部通过；新增工作区总层、项目层、模块层的视口/会话持久化、数据库重开恢复和一键重置覆盖。
- Vitest：9 个文件、21 个测试通过；TypeScript strict、Vite production build、Rust fmt、严格 Clippy 和完整 Tauri/NSIS 构建均通过。
- 取消节点自动漂浮和周期闪烁；总项目层圆形节点的悬浮/选择光环使用同形椭圆 underlay，悬浮节点时同步强调直接关联边。
- 使用隔离 schema v7 数据原生实操总层和项目层：进入项目、放大到 113%、拖动空白视口、正常关闭并重启，应用正确恢复项目层、113% 缩放和最后平移位置。
- 高 DPI 原生窗口复核三栏布局、紧凑顶部栏、设置侧栏默认勾选“恢复上次工作区”和“重置层级与视野位置”入口均正常。
- 正式 release EXE 为 15,207,424 byte，SHA-256 为 `BE3EC3739467F181DB7681F06480EC46A8BC1AEAFF96BE011276C2A8E61FFD22`；current-user NSIS 安装包为 5,166,071 byte，SHA-256 为 `8877A932500889187F11A1567089D73338A9E6EE378E5AF3B94DE58826B7DF21`。
- 清理 0.4.0 安装包、本轮隔离 smoke 数据、截图和临时 seed 构建产物；发布目录只保留 0.5.0 安装包。

## 0.6.0 多视图工作区验证

- Rust 55 个测试全部通过；偏好持久化测试覆盖显示大小、信息密度、侧栏折叠和最后工作区模式，项目图查询继续通过真实仓储集成测试。
- Vitest：9 个文件、21 个测试通过；TypeScript strict、Vite production build、Rust fmt 与严格 Clippy 均通过。
- 完整 Tauri/NSIS 构建通过；主入口为 277.60 kB / gzip 85.06 kB，论文工作台与 Cytoscape 继续按需拆分。
- 在 200% Windows 高 DPI 下安装并启动正式包，实操首页、项目结构、模块证据板、融合图谱和论文工作台；应用窗口持续可响应。
- 原生复核发现并修正侧栏折叠按钮和窄画布内容触发的横向滚动；项目结构在窄画布自动改为纵向编排，证据板保持两列/单列自适应。
- 正常关闭并覆盖安装后，最后论文/项目视图可恢复；既有数据根定位文件与 schema v7 数据保持不变。
- release EXE 为 15,248,384 byte，SHA-256 为 `7EEE151D1DD5224448CE3C8405F9E8EE6EA74DAE93CCF9321CC1AEE22A7866EB`；current-user NSIS 安装包为 5,172,393 byte，SHA-256 为 `C83FDCBEA0080954A6857B81FA5CABB7BC15597A48700F8DBAE26AC231123A6D`。
- 旧 0.5.0 安装包已清理，发布目录只保留 0.6.0 安装包；复核截图仅保存在被忽略的 `target` 目录。
