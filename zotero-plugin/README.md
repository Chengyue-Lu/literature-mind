# LiteratureMind Zotero 插件

首版插件面向 Zotero 7–9，提供两条只读采集路径：

- 在 Zotero 文献条目上右键，选择“发送到 LiteratureMind…”。
- 在 Zotero PDF 阅读器中选中文字，通过“工具 → 发送当前 PDF 划线到 LiteratureMind…”或 `Ctrl+Shift+M` 保存为关键条目。

插件不会修改 Zotero 条目，也不会直接访问 LiteratureMind 的 SQLite。它只向
`127.0.0.1:23120` 发送带连接令牌的本机请求。

PDF 划线入口默认使用兼容模式，不向选区弹窗追加内容，因此可与 Translate for Zotero 等翻译插件共同使用。发送窗口会同时预览原文和 Translate for Zotero 当前译文，并可逐次选择原文、译文或双语及关键条目类型；未检测到译文时仅允许发送原文。同一选区发送后仍会保留。若对应文献已在 LiteratureMind，划线会直接写入该论文，不再选择项目或模块；仅在文献尚未导入时选择项目/模块并同时完成导入。

若希望翻译结果区域内直接出现发送按钮，可在“工具 → LiteratureMind PDF 划线入口设置…”中手动开启紧凑按钮。按钮会等待 Translate for Zotero 控件建立后再加入结果区域末尾。第三方阅读器插件组合不同，出现冲突时请恢复默认兼容模式并使用工具菜单或 `Ctrl+Shift+M`。

## 构建与测试

```powershell
node --test .\tests\core.test.cjs
node --check .\bootstrap.js
node --check .\core.js
node --check .\literature-mind.js
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

生成的 XPI 位于 `dist`。构建脚本会删除 `dist` 中旧版本的插件包，只保留本次产物。

## 安装

1. 打开 LiteratureMind，在“设置 → Zotero 插件”中复制连接令牌。
2. 在 Zotero 打开“工具 → 插件”，点击齿轮菜单，选择“Install Plugin From File…”。
3. 选择 `dist/LiteratureMind-Zotero-0.1.9.xpi`。
4. 首次发送时粘贴连接令牌。令牌只保存在当前 Zotero 配置中。

若在 LiteratureMind 中重新生成令牌，下一次发送会提示重新粘贴。
也可随时通过 Zotero“工具 → LiteratureMind 连接设置…”或文献右键菜单重设令牌。

发送位置使用项目/模块树：点击项目本身保存到项目根，展开项目后可选择其模块，也可按名称筛选。
