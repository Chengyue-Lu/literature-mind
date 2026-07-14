# Zotero fixtures

这里仅允许保存经过脱敏的 Zotero Local API 结构样本。当前没有伪造 JSON 冒充真实返回。

在 Zotero 已启动并允许本地 API 通信后，从项目根目录运行以下命令：

    cargo run --manifest-path src-tauri/Cargo.toml --bin capture_zotero_fixture

工具最多读取三篇顶层文献和其 children，并生成 phase0-real-sanitized.json。脱敏器会替换 item key、标题、作者、期刊、Collection、附件名、笔记文本和非指标 Extra；保留数据形状、字段名、item type、link mode、content type、计数及 IF/分区匹配结果。

不得将原始 Zotero JSON、完整本地附件路径或私人笔记提交到 Git。

