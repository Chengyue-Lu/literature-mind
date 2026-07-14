# LiteratureMind 产品定义

## 定位

LiteratureMind 是 Windows 单用户、本地优先、离线可用的科研文献知识图谱软件。它以科研项目和研究模块组织文献，承载人工关系、关键条目、多级笔记、项目重要度和图谱位置。

Zotero 继续负责标准元数据、Collection、Tag、附件、Zotero 笔记和引用输出。LiteratureMind 只通过 Desktop Local API 读取 Zotero；不写入 Zotero，不直接访问 `zotero.sqlite`。

## 不可变约束

- 所有科研数据保存在用户指定目录，不把科研内容放入浏览器 `localStorage`。
- Zotero 断开后，本地项目、笔记、关系和图谱仍可用。
- Zotero 条目缺失、合并或附件移动不会自动删除本地记录。
- 文献全局笔记与结论只保存一份；项目重要度、角色、模块和位置按项目保存。
- 所有文献关系由用户人工创建。
- 不包含在线 API、云同步、账号、协作、互联网检索、AI、遥测、PDF 全文索引、自动引用抓取或持续力导向动画。
- 仅支持 Windows，不建立跨平台抽象。

## 当前范围

Phase 0 只交付技术探针：Tauri/React 骨架、WebView2 确认、Zotero 只读连接与三条样本探查、Collection/children/PDF/Extra 结构展示、IF/分区映射试验、FTS5 trigram 验证、脱敏 fixture 生成能力和技术报告。正式气泡图谱不在本阶段。

