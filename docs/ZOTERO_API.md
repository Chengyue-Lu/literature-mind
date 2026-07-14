# Zotero Desktop Local API 技术报告

更新日期：2026-07-15

## 安全与接入设计

- 唯一基址编译为 http://127.0.0.1:23119/api。
- Client 禁用 HTTP 重定向，并设置 2 秒连接超时和 6 秒总超时。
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
- Zotero Local API：2026-07-15 探查时 127.0.0.1:23119 未响应。可能原因是 Zotero 未启动，或“Allow other applications on this computer to communicate with Zotero”尚未启用。
- 因 API 未响应，本轮没有获得三篇真实文献，也没有声称验证用户插件的实际 IF 存储字段。
- 仓库没有用伪造 JSON 冒充真实 fixture。连接恢复后运行 capture_zotero_fixture，即可生成经过单元测试保护的脱敏 fixture。

## 待真实库复验清单

1. 三篇样本至少包含中文/英文标题。
2. 至少一篇有 PDF，确认路径来自 data.path 还是 links.enclosure.href。
3. 至少一篇有 Zotero note，确认 HTML 所在字段。
4. 核对实际 Extra 标签、IF 值、年份和分区表达。
5. 核对 Collection 数量超过 100 时是否需要分页。
6. 生成并人工审阅 fixtures/zotero/phase0-real-sanitized.json。

完成以上实测后，才能冻结 Phase 1 的 Zotero 字段映射。

## 当前构建产物

开发构建位于 src-tauri/target/debug/literature-mind.exe。该目录属于可再生成的 Git 忽略产物，不是正式发布包。
