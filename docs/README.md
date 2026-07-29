# LiteratureMind 文档导航

本文档目录按“当前事实、后续计划、历史记录、参考基线”组织。日常开发优先阅读当前事实文档；历史与参考资料只用于追溯，不再重复维护。

## 当前事实

| 文档 | 用途 | 何时更新 |
| --- | --- | --- |
| [USAGE.md](USAGE.md) | 面向用户的完整操作指南 | 工作流、入口或交互语义变化时 |
| [PRODUCT.md](PRODUCT.md) | 产品定位、边界和当前能力 | 产品范围变化时 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 当前技术结构、数据流与安全边界 | 模块边界或关键依赖变化时 |
| [DATABASE.md](DATABASE.md) | 当前 schema、数据目录、备份与迁移规则 | 新增 migration 或改变数据安全规则时 |
| [INSTALLATION.md](INSTALLATION.md) | 安装、升级、数据迁移和发布校验 | 发布新版本时 |
| [TESTING.md](TESTING.md) | 当前验证命令、覆盖范围与发布检查 | 测试流程或当前基线变化时 |
| [../zotero-plugin/README.md](../zotero-plugin/README.md) | Zotero 7–9 插件构建、安装和安全边界 | 插件接口或安装流程变化时 |

## 计划与历史

| 文档 | 用途 |
| --- | --- |
| [ROADMAP.md](ROADMAP.md) | 只记录尚未完成或需要继续验证的方向 |
| [history/CHANGELOG.md](history/CHANGELOG.md) | 0.1.1 起的版本变化与兼容性摘要 |
| [history/PHASE_HISTORY.md](history/PHASE_HISTORY.md) | 初始 Phase 0–9 的完成历史 |

## 参考资料

| 文档 | 用途 |
| --- | --- |
| [reference/INITIAL_BUILD_GUIDE.md](reference/INITIAL_BUILD_GUIDE.md) | 项目启动时的完整构建约束与设计基线 |
| [reference/MVP_AUDIT.md](reference/MVP_AUDIT.md) | MVP 完成定义与安全审计快照 |
| [reference/ZOTERO_API.md](reference/ZOTERO_API.md) | Zotero Desktop Local API 探针与实测结论 |

## 维护规则

- `docs/` 根目录只放仍需持续更新的文档，不为每个小版本新建文件。
- 发布变化追加到 `history/CHANGELOG.md`；旧版本的测试数字不再重复写入多份文档。
- 已完成的路线项从 `ROADMAP.md` 移入变更记录，路线图只保留未来工作。
- 参考资料是历史快照；若当前实现与参考资料冲突，以当前事实文档和代码为准。
- 版本号、schema version 和发布文件哈希只在确有职责的文档中出现，避免多处漂移。
