# LiteratureMind Zotero 插件

插件面向 Zotero 9，提供两条只读采集路径：

- 在 Zotero 文献条目上右键，选择“发送到 LiteratureMind…”。
- 在 Zotero PDF 阅读器中选中文字，通过“工具 → 发送当前 PDF 划线到 LiteratureMind…”或 `Ctrl+Shift+M` 保存为关键条目。

插件不会修改 Zotero 条目，也不会直接访问 LiteratureMind 的 SQLite。它只向
`127.0.0.1:23120` 发送带连接令牌的本机请求。正常使用由两分钟一次性配对窗口自动交换令牌，手动令牌只保留为故障排查兜底。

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

1. 在 Zotero 打开“工具 → 插件”，点击齿轮菜单，选择“Install Plugin From File…”。
2. 选择 `dist/LiteratureMind-Zotero-0.2.3.xpi`。
3. 在 LiteratureMind“设置 → 插件连接”中点击“开始配对”。
4. 打开 Zotero 设置中的 LiteratureMind 页面，点击“自动连接”。

Zotero 设置页还可以选择默认发送原文、译文或双语、切换兼容/弹窗入口、断开连接，以及在自动配对不可用时手动验证令牌。发送失败使用 Windows 系统通知提示。

发送位置使用项目/模块树：点击项目本身保存到项目根，展开项目后可选择其模块，也可按名称筛选。

PDF 划线发送会同时提交附件 Key、页码和可用的批注 Key。LiteratureMind 关键条目中的“在 Zotero 中定位”可以据此返回原 PDF 页面或批注。

## 自动更新

插件在 `manifest.json` 中指向仓库的 `updates.json`。首次手动安装 XPI 后，后续稳定版本可通过 GitHub Release 与带 SHA-256 的更新清单自动升级；发布前必须先构建 XPI、计算哈希并确保更新链接真实存在。
