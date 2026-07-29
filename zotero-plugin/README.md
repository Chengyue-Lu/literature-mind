# LiteratureMind Zotero 插件

首版插件面向 Zotero 7–9，提供两条只读采集路径：

- 在 Zotero 文献条目上右键，选择“发送到 LiteratureMind…”。
- 在 Zotero PDF 阅读器中选中文字，通过“工具 → 发送当前 PDF 划线到 LiteratureMind…”或 `Ctrl+Alt+M` 保存为关键条目。

插件不会修改 Zotero 条目，也不会直接访问 LiteratureMind 的 SQLite。它只向
`127.0.0.1:23120` 发送带连接令牌的本机请求。

PDF 划线入口默认使用兼容模式，不向选区弹窗追加整块内容，因此可与 Translate for Zotero 等翻译插件共同使用。若确实需要旧式弹窗按钮，可在“工具 → LiteratureMind PDF 划线入口设置…”中手动开启。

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
3. 选择 `dist/LiteratureMind-Zotero-0.1.5.xpi`。
4. 首次发送时粘贴连接令牌。令牌只保存在当前 Zotero 配置中。

若在 LiteratureMind 中重新生成令牌，下一次发送会提示重新粘贴。
也可随时通过 Zotero“工具 → LiteratureMind 连接设置…”或文献右键菜单重设令牌。

发送位置使用项目/模块树：点击项目本身保存到项目根，展开项目后可选择其模块，也可按名称筛选。
