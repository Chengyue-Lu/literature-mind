# Zotero Desktop Local API 技术探针报告

> 历史参考：本文记录项目初始探针和本机实测；当前安全边界以 `docs/ARCHITECTURE.md` 为准。

更新日期：2026-07-15

## 安全与接入设计

- 唯一基址编译为 http://127.0.0.1:23119/api。
- Client 显式 `no_proxy()` 直连回环地址、禁用 HTTP 重定向，并设置 2 秒连接超时和 6 秒总超时。
- 技术探针只实现 GET：连接样本、顶层条目、单条 children 和 Collection。
- 不接受用户自定义地址，不读取或修改 zotero.sqlite，不发送 Zotero 写请求。
- children 请求前校验 8 位大写字母/数字 item key，防止路径注入。

## 已实现解析

- 顶层 key、version 和 data 字段名诊断。
- itemType、标题、creator、年份、期刊与 Collection key。
- Collection 的 name / parentCollection 递归路径，含循环保护。
- children 中 attachment / note 分类。
- PDF 的 contentType、filename、linkMode，以及 data.path 或 links.enclosure.href 是否存在；界面不泄露完整目录。
- Zotero HTML note 的短纯文本诊断预览；正式 HTML 清理器留到导入阶段。
- Extra 中 Key: Value 和 Key = Value。
- IF 标签：IF、Impact Factor、影响因子、SCIIF。
- 分区标签：JCR、JCR Quartile、中科院分区、CAS。

## 本机实测状态

- Windows WebView2：已发现 150.0.4078.65。
- Tauri Windows debug 应用：已构建并通过 3 秒进程存活冒烟测试。
- 捆绑 SQLite：FTS5 tokenize='trigram' 已用中文子串“流层飞”实际查询成功。
- Zotero Local API：显式绕过系统代理后成功直连 127.0.0.1:23119。此前 PowerShell 探查被系统代理接管并产生了错误的“未响应”结论。
- 实际读取 3 篇顶层文献、25 个 Collection、3 个 PDF attachment 和 3 个 Zotero note child。
- 三篇样本都从 Extra 的“影响因子”标签解析到 IF；没有样本包含可匹配的分区标签，因此分区保持空值。
- PDF 路径信息由 links.enclosure 返回；观察到 imported_url 与 imported_file 两种 linkMode。
- Zotero note HTML 位于 child 的 data.note。
- 顶层 data 中观察到 citationKey；IF 仍位于 Extra，不猜测 Zotero SQLite 或插件内部表。
- 已生成 fixtures/zotero/phase0-real-sanitized.json，并通过写盘前隐私策略和提交后 fixture 测试。

## 真实库复验结论

Phase 1 可以冻结以下映射：Zotero item key 使用响应顶层 key；作者、题名、日期和期刊来自 data；PDF/网页附件来自 children attachment；note 来自 children note 的 data.note；IF 从 Extra 的可配置标签解析；分区缺失时保留空值。Collection 当前共 25 个，未触发分页，正式适配层仍应实现分页而不是假定永远少于 100。

## 当前构建产物

开发构建位于 src-tauri/target/debug/literature-mind.exe。该目录属于可再生成的 Git 忽略产物，不是正式发布包。

## Mock 集成验证

仅测试构建允许把 Client 指向动态回环端口，正式构建没有自定义基址入口。mock server 已验证：

- 请求方法始终为 GET，携带 Zotero-API-Version: 3；
- 顶层文献、Collection、children 的完整解析链；
- PDF、只读 note、IF、分区和 Collection 路径；
- 403、404、500、无效 JSON 和端口未监听；
- 302 不跟随，避免被重定向到任意地址；
- 回环请求不经过系统代理。
