# LiteratureMind 初始软件构建指南

> 历史设计基线：本文保留项目启动时的完整约束与阶段规划，不再随每个版本同步更新。当前产品、架构和数据库事实分别以 `docs/PRODUCT.md`、`docs/ARCHITECTURE.md` 和 `docs/DATABASE.md` 为准。

> 本文档用于直接交付 Codex。  
> 工作名：`LiteratureMind`，后续可重命名。  
> 目标平台：Windows。  
> 产品性质：单用户、本地优先、离线运行、Zotero 只读联动的科研文献知识图谱软件。

---

## 0. 已确认且不得擅自改变的产品约束

### 0.1 软件定位

LiteratureMind 不是 Zotero 的替代品，也不负责编辑 Zotero 数据。

Zotero 继续承担：

- 文献标准元数据管理；
- Zotero Collection 与 Tag 管理；
- PDF、网页快照和其他附件管理；
- Zotero 内部笔记与插件字段管理；
- 引用格式和参考文献输出。

LiteratureMind 承担：

- 以“科研项目”为最高层级组织文献；
- 将文献显示为可拖拽的气泡节点；
- 人工建立文献之间的引用、思想和项目关系；
- 保存关键结论、关键参考思想和多级精读笔记；
- 保存同一文献在不同项目中的不同重要度；
- 搜索 Zotero 文献并加入当前项目；
- 搜索本软件中的标题、关键条目、结论、笔记和关系说明；
- 显示 Zotero 已有的期刊、IF、分区、分类和附件信息。

### 0.2 明确排除的功能

首版及当前规划中不得加入：

- Zotero 写入；
- 在线 Zotero Web API；
- 云同步；
- 用户账号；
- 多人协作；
- 互联网检索；
- 在线 IF 查询；
- AI 总结、AI 搜索、AI 关系推荐；
- PDF 全文解析或全文索引；
- 自动引用网络抓取；
- 自动建立关系；
- 移动端和其他桌面平台；
- 持续运行的力导向动画；
- 粒子、漂浮、呼吸等装饰动画；
- 自动更新器、遥测、使用统计和崩溃上传。

### 0.3 核心质量要求

1. 软件轻量，启动和常用交互必须迅速。
2. 图谱平移、缩放、拖拽尽量保持流畅。
3. 动画仅用于必要的状态过渡，持续时间控制在 120–180 ms。
4. 所有科研数据保存在用户指定的本地科研子文件夹。
5. Zotero 数据严格只读。
6. 断开 Zotero 后，已有项目、笔记和图谱仍可正常使用。
7. 不得因 Zotero 条目删除、合并或附件移动而自动删除本地科研记录。
8. 所有关系必须由用户人工创建。
9. 同一篇文献允许存在于多个项目，并拥有不同项目重要度。
10. 关键结论和笔记属于文献本身，不为每个项目重复生成一份“结论摘要”。

---

## 1. 产品结构

### 1.1 层级模型

```text
项目 Project
├── 研究模块 Module
│   ├── 文献 Paper
│   │   ├── 关键条目 Knowledge Entry
│   │   │   ├── 关键结论
│   │   │   ├── 参考思想
│   │   │   ├── 方法
│   │   │   ├── 数据/参数
│   │   │   ├── 局限
│   │   │   └── 问题
│   │   ├── 多级笔记 Note Tree
│   │   ├── Zotero 元数据
│   │   ├── Zotero 附件
│   │   └── 文献关系
│   └── 文献
└── 研究模块
```

### 1.2 文献的全局属性与项目属性

文献的全局属性：

- Zotero 唯一标识；
- 标题、作者、年份、期刊、DOI；
- Zotero Collection、Tag；
- IF、分区等插件字段；
- 附件；
- 阅读等级；
- 关键条目；
- 多级笔记；
- 全局文献关系。

文献的项目属性：

- 是否属于当前项目；
- 所属项目模块；
- 重要度；
- 项目角色；
- 图谱位置；
- 是否隐藏、固定或折叠；
- 当前项目内的关系边。

不得为同一文献在不同项目中复制全局笔记或关键结论。

---

## 2. 推荐技术栈

### 2.1 桌面容器

采用：

```text
Tauri 2
Rust backend
Windows WebView2
```

理由：

- 相比 Electron，运行时更轻；
- 可以使用系统 WebView2；
- Rust 后端适合安全地访问 SQLite、文件系统和 Zotero Local API；
- 可严格限制网络地址和文件访问；
- 可输出 Windows 可执行程序。

本项目只面向 Windows，不做跨平台抽象。

### 2.2 前端

```text
React
TypeScript
Vite
Cytoscape.js
Zustand
```

约束：

- 不使用大型 UI 组件库；
- 使用原生 HTML 控件、少量自建组件和 CSS Variables；
- 图标可使用 Lucide，但只按需导入；
- 不使用 Tailwind，避免类名膨胀和不必要配置；
- 不使用 Redux；
- 不使用前端 ORM；
- 不允许前端直接执行 SQL。

### 2.3 图谱

采用 `Cytoscape.js`。

原因：

- 适合节点—边网络；
- Canvas 渲染适合大量简单气泡节点；
- 支持平移、缩放、选择、拖拽和图算法；
- 可关闭连续布局；
- 可保存并恢复节点位置。

禁止：

- 页面打开后持续运行 force layout；
- 节点持续漂移；
- 边持续动画；
- 每个节点使用复杂 DOM 卡片。

### 2.4 本地数据库

采用 SQLite，由 Rust 后端通过 `rusqlite` 访问。

推荐 Rust 特性：

```toml
rusqlite = { version = "...", features = ["bundled-full", "backup"] }
```

要求：

- 使用内置 SQLite，避免依赖用户机器上的 SQLite 版本；
- 开启 foreign keys；
- 开启 WAL；
- 所有修改使用事务；
- 数据库迁移只允许向前升级；
- 迁移前自动备份；
- 禁止前端持有数据库连接。

### 2.5 搜索

采用 SQLite FTS5。

由于笔记中会包含大量中文，优先使用：

```sql
tokenize = 'trigram'
```

搜索策略：

- 长度不少于 3 个字符：FTS5 trigram；
- 1–2 个字符：受限范围内使用 `LIKE` 回退；
- 拉丁字母统一转小写；
- 输入文本进行 Unicode NFKC 规范化；
- Markdown 内容在索引前去除控制符和常见标记；
- 不建立 PDF 全文索引。

### 2.6 Rust 后端依赖建议

```text
tauri
serde
serde_json
reqwest
rusqlite
uuid
chrono
thiserror
tracing
regex
url
ammonia
```

其中：

- `reqwest` 只能访问固定的 Zotero 本地地址；
- `ammonia` 用于清理 Zotero HTML 笔记；
- `regex` 用于解析 IF 等 Extra 字段；
- `url` 用于校验本地 file URL；
- `thiserror` 用于统一错误类型。

---

## 3. 数据存储与目录结构

### 3.1 用户数据目录

首次启动时要求用户选择科研数据根目录。

示例：

```text
D:\Research\LiteratureMind\
```

在根目录下创建：

```text
LiteratureMind/
├── literature_mind.sqlite
├── config.json
├── backups/
│   ├── auto/
│   └── manual/
├── exports/
├── logs/
└── cache/
```

说明：

- `literature_mind.sqlite`：唯一主数据库；
- `config.json`：数据根目录相关设置、界面设置、Zotero 字段映射；
- `backups/`：数据库备份；
- `exports/`：项目 JSON、Markdown、图谱图片等；
- `logs/`：本地日志；
- `cache/`：可删除的临时缓存。

不得复制 Zotero PDF 到该目录。

### 3.2 数据根目录定位

首版采用个人向“便携模式”：

- 可执行文件旁保存 `literaturemind.root.json`；
- 文件只记录用户数据根目录；
- 所有科研内容、数据库、搜索索引和日志均保存在该根目录；
- 若定位文件丢失，重新选择目录即可；
- 软件通过数据库内的实例 UUID 确认目录有效。

不要依赖 Windows 注册表保存科研数据。

### 3.3 SQLite 设置

应用启动后执行：

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA busy_timeout = 5000;
```

退出时可执行被动 checkpoint，但不得每次写入都强制 checkpoint。

---

## 4. Zotero 只读适配层

### 4.1 接入方式

仅使用 Zotero Desktop Local API：

```text
http://127.0.0.1:23119/api/
```

不使用在线 Web API，不要求 API Key。

用户必须在 Zotero 设置中启用：

```text
Allow other applications on this computer to communicate with Zotero
```

### 4.2 固定 API 基址

后端必须将基址写死为：

```text
http://127.0.0.1:23119/api
```

可将 `localhost` 作为连接回退，但不允许用户输入任意 URL。

### 4.3 常用端点

连接测试：

```http
GET /users/0/items?limit=1
```

搜索 Zotero 文献：

```http
GET /users/0/items/top?q={query}&qmode=titleCreatorYear&limit=50&format=json
```

获取单篇文献：

```http
GET /users/0/items/{itemKey}?format=json
```

获取子条目：

```http
GET /users/0/items/{itemKey}/children?format=json
```

获取分类：

```http
GET /users/0/collections?format=json
```

批量刷新已导入文献：

```http
GET /users/0/items?itemKey=KEY1,KEY2,...&format=json
```

单次批量不超过 50 个 item key。

### 4.4 唯一标识

本软件不得使用 Zotero SQLite 内部整数 `itemID`。

唯一约束：

```text
zotero_library_type + zotero_library_id + zotero_item_key
```

个人库首版通常为：

```text
library_type = user
library_id = 0
item_key = 8 位 Zotero Key
```

内部文献仍使用自己的 UUID，Zotero 标识只用于绑定和刷新。

### 4.5 搜索添加流程

用户在当前项目中执行“添加 Zotero 文献”：

1. 输入标题、作者或年份；
2. 后端调用 Zotero Local API；
3. 前端只显示顶层书目条目；
4. 过滤 `note`、`attachment` 等非书目条目；
5. 结果显示：
   - 标题；
   - 作者；
   - 年份；
   - 期刊；
   - IF/分区；
   - Zotero Collection 路径；
   - 是否有 PDF；
   - 是否已经在当前项目；
   - 是否已被其他项目导入；
6. 用户选择目标模块；
7. 后端获取完整条目及 children；
8. Upsert 全局文献；
9. Upsert 附件和 Zotero 笔记；
10. 创建 `project_papers` 关联；
11. 创建项目图谱节点；
12. 保存事务；
13. 聚焦新节点。

### 4.6 Zotero 分类

启动后或首次打开 Zotero 搜索时获取 Collection 列表。

需要根据：

```text
collection.key
collection.data.name
collection.data.parentCollection
```

构建完整路径，例如：

```text
平流层飞艇 / 能源系统 / 光伏姿态
```

文献可以属于多个 Collection，全部显示，不将其误解为物理文件夹。

### 4.7 附件

对子条目中 `itemType = attachment` 的项目保存：

- attachment key；
- parent item key；
- 标题；
- filename；
- content type；
- link mode；
- API 返回的本地 enclosure/file 信息；
- 是否为首选 PDF。

打开附件时：

1. 重新确认文件路径；
2. 只允许打开存在的本地文件；
3. 使用 Windows 默认应用；
4. 不修改文件；
5. 文件不存在时显示明确错误；
6. 不自动搜索网络副本。

### 4.8 Zotero 笔记

对子条目中 `itemType = note` 的项目：

- 保存 Zotero note key；
- 保存原始 HTML；
- 生成清理后的纯文本；
- 标记为只读；
- 可被本软件搜索；
- 与本软件自建笔记在 UI 上明确区分。

### 4.9 元数据刷新

刷新分为：

- 打开文献详情时的单条轻量检查；
- 用户触发的“刷新当前文献”；
- 用户触发的“刷新当前项目”；
- 启动后的低优先级批量检查。

刷新规则：

- Zotero 元数据覆盖本地缓存字段；
- 不覆盖本软件的关键条目、笔记、关系和图谱位置；
- Zotero 条目不存在时，将 `source_state` 标记为 `missing`；
- 不删除本地文献；
- Zotero 条目被合并导致 key 变化时，只提示“需要重新绑定”；
- 可以用 DOI、标题和年份提示候选项，但不得自动重绑。

### 4.10 IF 和期刊插件字段

优先从 Zotero Local API 返回的字段中读取。

首版必须实现可配置映射：

```json
{
  "impact_factor": {
    "source": "extra",
    "patterns": [
      "IF",
      "Impact Factor",
      "影响因子",
      "SCIIF"
    ]
  },
  "quartile": {
    "source": "extra",
    "patterns": [
      "JCR",
      "JCR Quartile",
      "中科院分区",
      "CAS"
    ]
  }
}
```

解析规则：

- 支持 `Key: Value`；
- 支持 `Key = Value`；
- 保留原始 Extra；
- 解析失败不影响文献导入；
- UI 提供“字段映射测试”，对选中文献显示：
  - 原始字段；
  - 匹配结果；
  - 最终导入值。

若插件数据没有出现在 Local API 中：

- 首版不得直接猜测 Zotero 数据库结构；
- 先输出诊断 JSON；
- 明确插件名称和存储方式后再增加专用只读适配器；
- 不允许直接修改 `zotero.sqlite`。

---

## 5. 数据库模型

所有 ID 使用 UUID 文本。

时间统一使用 ISO 8601 UTC 字符串。

### 5.1 元信息

```sql
CREATE TABLE app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
```

至少包含：

- schema_version；
- instance_uuid；
- created_at；
- last_backup_at。

### 5.2 项目

```sql
CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
```

### 5.3 模块

```sql
CREATE TABLE modules (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    parent_id TEXT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color_key TEXT NOT NULL DEFAULT 'default',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(parent_id) REFERENCES modules(id) ON DELETE CASCADE
);
```

模块允许多级，但 UI 首版建议最多展开三层。

### 5.4 文献

```sql
CREATE TABLE papers (
    id TEXT PRIMARY KEY,

    zotero_library_type TEXT NOT NULL DEFAULT 'user',
    zotero_library_id TEXT NOT NULL DEFAULT '0',
    zotero_item_key TEXT NOT NULL,
    zotero_version INTEGER,

    item_type TEXT NOT NULL,
    title TEXT NOT NULL,
    short_title TEXT NOT NULL DEFAULT '',
    date_text TEXT NOT NULL DEFAULT '',
    year INTEGER,
    publication_title TEXT NOT NULL DEFAULT '',
    volume TEXT NOT NULL DEFAULT '',
    issue TEXT NOT NULL DEFAULT '',
    pages TEXT NOT NULL DEFAULT '',
    doi TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    abstract_note TEXT NOT NULL DEFAULT '',

    creators_display TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    collections_json TEXT NOT NULL DEFAULT '[]',
    extra_raw TEXT NOT NULL DEFAULT '',

    impact_factor_value TEXT NOT NULL DEFAULT '',
    impact_factor_year TEXT NOT NULL DEFAULT '',
    journal_quartile TEXT NOT NULL DEFAULT '',
    journal_metric_raw TEXT NOT NULL DEFAULT '',

    reading_level INTEGER NOT NULL DEFAULT 0,
    source_state TEXT NOT NULL DEFAULT 'available',

    zotero_date_added TEXT,
    zotero_date_modified TEXT,
    imported_at TEXT NOT NULL,
    refreshed_at TEXT NOT NULL,

    UNIQUE(zotero_library_type, zotero_library_id, zotero_item_key)
);
```

`reading_level`：

```text
0 已收集
1 已筛选
2 已浏览
3 已精读
4 已复现/验证
```

### 5.5 作者

```sql
CREATE TABLE paper_creators (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    creator_type TEXT NOT NULL,
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    single_field_name TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);
```

### 5.6 附件

```sql
CREATE TABLE attachments (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    zotero_attachment_key TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    filename TEXT NOT NULL DEFAULT '',
    content_type TEXT NOT NULL DEFAULT '',
    link_mode TEXT NOT NULL DEFAULT '',
    local_path_cache TEXT NOT NULL DEFAULT '',
    is_primary INTEGER NOT NULL DEFAULT 0,
    source_state TEXT NOT NULL DEFAULT 'available',
    refreshed_at TEXT NOT NULL,
    UNIQUE(paper_id, zotero_attachment_key),
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);
```

### 5.7 Zotero 只读笔记

```sql
CREATE TABLE zotero_notes (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    zotero_note_key TEXT NOT NULL,
    zotero_version INTEGER,
    html_raw TEXT NOT NULL DEFAULT '',
    plain_text TEXT NOT NULL DEFAULT '',
    refreshed_at TEXT NOT NULL,
    UNIQUE(paper_id, zotero_note_key),
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);
```

### 5.8 项目—文献关联

```sql
CREATE TABLE project_papers (
    project_id TEXT NOT NULL,
    paper_id TEXT NOT NULL,
    importance INTEGER NOT NULL DEFAULT 3,
    project_role TEXT NOT NULL DEFAULT 'supporting',
    added_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(project_id, paper_id),
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    CHECK(importance BETWEEN 1 AND 5)
);
```

`project_role` 推荐枚举：

```text
core
supporting
review
method
data
validation
comparison
candidate
```

### 5.9 项目—文献—模块关联

```sql
CREATE TABLE project_paper_modules (
    project_id TEXT NOT NULL,
    paper_id TEXT NOT NULL,
    module_id TEXT NOT NULL,
    PRIMARY KEY(project_id, paper_id, module_id),
    FOREIGN KEY(project_id, paper_id)
        REFERENCES project_papers(project_id, paper_id)
        ON DELETE CASCADE,
    FOREIGN KEY(module_id) REFERENCES modules(id) ON DELETE CASCADE
);
```

同一文献允许属于同一项目的多个模块，但图谱中只有一个文献节点。

### 5.10 关键条目

统一使用一张表：

```sql
CREATE TABLE knowledge_entries (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    entry_type TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content_md TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_promoted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);
```

`entry_type`：

```text
conclusion
reference_idea
method
data
limitation
question
```

### 5.11 多级笔记

```sql
CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    parent_note_id TEXT,
    title TEXT NOT NULL,
    content_md TEXT NOT NULL DEFAULT '',
    note_type TEXT NOT NULL DEFAULT 'freeform',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    FOREIGN KEY(parent_note_id) REFERENCES notes(id) ON DELETE CASCADE
);
```

`note_type`：

```text
overview
method
result
formula
figure
limitation
reproduction
freeform
```

### 5.12 文献关系

```sql
CREATE TABLE paper_relations (
    id TEXT PRIMARY KEY,
    scope_project_id TEXT,
    relation_class TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    source_paper_id TEXT NOT NULL,
    target_paper_id TEXT NOT NULL,
    description_md TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,

    FOREIGN KEY(scope_project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(source_paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    FOREIGN KEY(target_paper_id) REFERENCES papers(id) ON DELETE CASCADE,

    CHECK(source_paper_id <> target_paper_id)
);
```

`relation_class`：

```text
citation
intellectual
project
```

推荐 `relation_type`：

引用：

```text
cites
```

思想：

```text
extends
supports
contradicts
reuses_method
compares_with
provides_data_for
validates
reviews
similar_to
```

项目：

```text
provides_parameter
provides_validation
replaces_baseline
candidate_for_replication
supports_module
```

规定：

- 所有关系由人工创建；
- 同一方向、同一类型、同一作用域的重复关系应阻止创建；
- `scope_project_id = NULL` 表示全局关系；
- 项目关系必须有 `scope_project_id`；
- 引用关系默认有方向；
- `similar_to` 和 `compares_with` 可在 UI 中按无向边展示，但数据库仍保存一个规范方向。

### 5.13 图谱节点位置

```sql
CREATE TABLE graph_nodes (
    project_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    node_ref_id TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(project_id, node_type, node_ref_id),
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
);
```

`node_type`：

```text
project
module
paper
knowledge
external_paper
```

`knowledge` 仅用于用户主动“提升为观点节点”的关键条目。

`external_paper` 是临时展示状态，不应持久化为正式项目成员；首版可以只在内存中生成。

### 5.14 图谱视口

```sql
CREATE TABLE graph_views (
    project_id TEXT PRIMARY KEY,
    viewport_x REAL NOT NULL DEFAULT 0,
    viewport_y REAL NOT NULL DEFAULT 0,
    zoom REAL NOT NULL DEFAULT 1,
    show_membership_edges INTEGER NOT NULL DEFAULT 1,
    show_relation_labels INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
);
```

### 5.15 搜索索引

普通文档表：

```sql
CREATE TABLE search_documents (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    paper_id TEXT,
    project_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    keywords TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE(entity_type, entity_id)
);
```

FTS 表：

```sql
CREATE VIRTUAL TABLE search_fts USING fts5(
    title,
    body,
    keywords,
    content='search_documents',
    content_rowid='rowid',
    tokenize='trigram'
);
```

为 insert、update、delete 建立同步 trigger。

索引对象：

- paper；
- knowledge_entry；
- note；
- zotero_note；
- relation。

---

## 6. 搜索设计

### 6.1 搜索一：从 Zotero 添加文献

快捷键：

```text
Ctrl + Shift + A
```

或：

```text
Ctrl + K → 添加 Zotero 文献
```

搜索内容：

- 标题；
- 作者；
- 年份；
- 期刊标题。

不搜索 PDF 全文。

输入行为：

- 250 ms debounce；
- 新请求发出时取消前一请求；
- 最少输入 2 个字符；
- Enter 添加当前高亮项；
- Ctrl+Enter 添加但不关闭；
- Esc 关闭。

结果卡片：

```text
标题
作者 · 年份
期刊 · IF · 分区
Zotero Collection
[PDF] [已导入其他项目] [已在当前项目]
```

添加时必须选择：

- 当前项目；
- 一个或多个模块；
- 项目重要度，默认 3；
- 项目角色，默认 supporting。

### 6.2 搜索二：本地科研知识搜索

快捷键：

```text
Ctrl + F
```

搜索范围：

- 文献标题；
- 作者；
- 期刊；
- DOI；
- Zotero Tag 和 Collection；
- 本软件关键条目；
- 本软件多级笔记；
- Zotero 只读笔记；
- 关系说明。

不搜索：

- PDF 正文；
- PDF OCR；
- 摘要以外的附件内容。

搜索作用域：

```text
当前项目
全部项目
当前文献
```

筛选条件：

- 实体类型；
- 项目；
- 模块；
- 阅读等级；
- 重要度；
- 项目角色；
- 年份；
- 期刊；
- 关系类型。

结果分组：

```text
文献
关键条目
本地笔记
Zotero 笔记
关系
```

点击结果：

- 当前项目已有节点：聚焦并选中；
- 文献属于其他项目：提示切换项目；
- 文献未加入当前项目：显示“加入当前项目”；
- 笔记/结论：打开对应文献详情并定位条目。

### 6.3 搜索排序

建议综合评分：

```text
标题精确匹配
> 标题前缀匹配
> 标题 FTS 匹配
> 关键条目标题
> 关键条目正文
> 笔记标题
> 笔记正文
> 关系说明
```

不要加入 AI 语义相似度。

---

## 7. 主界面

### 7.1 总体布局

```text
┌───────────────────────────────────────────────────────────────────┐
│ 项目切换 │ 添加文献 │ 搜索 │ 图谱筛选 │ Zotero 状态 │ 设置       │
├───────────────┬──────────────────────────────┬────────────────────┤
│ 项目/模块树    │          文献图谱画布         │ 文献详情面板       │
│               │                              │                    │
│ Zotero 分类    │  项目、模块、论文气泡和细线   │ 信息               │
│ 筛选器         │                              │ 关键条目           │
│               │                              │ 笔记               │
│               │                              │ 关系               │
│               │                              │ 项目属性           │
├───────────────┴──────────────────────────────┴────────────────────┤
│ 文献数 │ 筛选状态 │ 搜索状态 │ 数据库状态 │ Zotero 连接状态      │
└───────────────────────────────────────────────────────────────────┘
```

### 7.2 顶栏

必须提供：

- 项目切换；
- Zotero 添加搜索；
- 本地搜索；
- 筛选；
- 一次性自动整理；
- 保存状态；
- Zotero 连接状态；
- 设置。

连接状态：

```text
已连接
未启动
权限未开启
API 错误
```

### 7.3 左侧栏

上半部分：

- 项目列表；
- 模块树；
- 新建/重命名/移动模块；
- 当前模块文献数量。

下半部分：

- Zotero Collection 只读树；
- 点击 Collection 后，打开 Zotero 搜索并附加 Collection 过滤；
- 不允许从本软件修改 Zotero Collection。

可折叠，折叠后只保留图标。

### 7.4 中央图谱

节点类型：

- 项目节点：最大，固定；
- 模块节点：中等；
- 文献节点：气泡；
- 提升后的关键条目：小型标签节点；
- 外部关联节点：虚线边框、低透明度。

文献节点视觉编码：

- 节点大小：当前项目重要度；
- 边框层数或粗细：阅读等级；
- 模块颜色：节点外环或小标记；
- 缺失 Zotero 源：警告角标；
- 有 PDF：小型附件图标；
- 已在多个项目：多项目图标。

不使用 IF 作为节点大小。

显示文本：

```text
第一作者 年份
短标题
```

缩放较小时只显示：

```text
第一作者 年份
```

### 7.5 边

成员关系边：

- 项目—模块；
- 模块—文献；
- 使用浅色虚线；
- 可整体隐藏。

文献关系边：

- 使用细实线；
- 根据 relation_class 使用不同线型；
- 默认不显示文字标签；
- 选中边或相关节点时显示类型；
- 关系说明在右侧面板显示；
- 不做流动动画。

### 7.6 图谱交互

- 单击节点：选中；
- 双击文献：打开详情；
- 拖动节点：修改位置；
- 框选：多选；
- 鼠标滚轮：缩放；
- 空白区域拖动：平移；
- Delete：
  - 文献节点：从当前项目移除，不删除全局文献；
  - 模块节点：要求确认；
  - 关系边：删除本软件关系；
- 右键节点：
  - 打开详情；
  - 打开 PDF；
  - 刷新 Zotero 元数据；
  - 创建关系；
  - 调整重要度；
  - 移动到模块；
  - 隐藏；
  - 从项目移除；
- 右键边：
  - 编辑关系；
  - 删除关系；
- 节点移动结束后保存位置，不在移动过程中频繁写库。

### 7.7 布局

初次添加文献：

- 若选择模块，则放在模块附近；
- 使用确定性环形偏移；
- 检查简单碰撞；
- 不启动全图 force layout。

“一次性自动整理”：

- 只在用户点击后运行；
- 运行结束后停止；
- 保存最终位置；
- 提供撤销；
- 不在后台持续调整。

---

## 8. 文献详情面板

### 8.1 标签页

```text
信息
关键条目
笔记
关系
项目
```

### 8.2 信息页

只读显示：

- 标题；
- 作者；
- 年份；
- 期刊；
- IF；
- IF 年份；
- 分区；
- DOI；
- URL 文本；
- Zotero Item Key；
- Zotero Collection；
- Zotero Tag；
- 附件列表；
- Zotero 更新时间；
- 本地刷新时间；
- 来源状态。

允许操作：

- 复制 DOI；
- 复制 Zotero Key；
- 打开 PDF；
- 刷新元数据。

不得编辑 Zotero 元数据。

### 8.3 关键条目页

每条包含：

- 类型；
- 可选短标题；
- Markdown 内容；
- 排序；
- 是否提升为图谱节点。

提供快捷创建：

```text
结论
参考思想
方法
数据/参数
局限
问题
```

支持拖动排序。

### 8.4 笔记页

左侧小型笔记树，右侧 Markdown 编辑区。

要求：

- 支持多级父子笔记；
- 自动保存延迟约 600 ms；
- 支持 Markdown；
- 支持基础数学公式显示；
- 不使用复杂富文本编辑器；
- 切换文献前确保完成保存；
- Zotero 笔记只读显示并带来源标识。

### 8.5 关系页

分组：

```text
引用关系
思想关系
项目关系
外部项目关系
```

每项显示：

- 方向；
- 关系类型；
- 对方文献；
- 作用域；
- 关系说明。

提供：

- 创建关系；
- 编辑关系；
- 删除关系；
- 在图中聚焦；
- 若对方不在当前项目，临时展开外部节点；
- 将对方加入当前项目。

### 8.6 项目页

显示该文献所在的全部项目：

```text
项目名
重要度
项目角色
所属模块
```

当前项目内可编辑：

- 重要度；
- 项目角色；
- 所属模块。

不提供项目专属结论摘要。

---

## 9. 关系创建流程

### 9.1 创建入口

- 文献详情页；
- 节点右键；
- 快捷键 `R`；
- 从一个节点拖到另一个节点。

### 9.2 创建表单

必须选择：

- 目标文献；
- 关系类别；
- 关系类型；
- 作用域；
- 方向。

可选填写：

- 关系说明；
- 证据位置；
- 自定义短标签。

### 9.3 外部关联总览

单篇文献详情中显示所有全局关系，即使目标文献不在当前项目。

图谱中的默认行为：

- 只显示当前项目已有节点间的关系；
- 点击“展开外部关联”后，临时显示外部节点；
- 外部节点不能被误认为项目成员；
- 关闭展开后清除临时节点；
- 用户显式点击“加入项目”后才创建 `project_papers`。

---

## 10. 状态管理与后端边界

### 10.1 Rust 后端负责

- 数据根目录；
- SQLite；
- 数据迁移；
- 事务；
- 备份；
- Zotero HTTP；
- Zotero JSON 解析；
- IF 字段解析；
- HTML 清理；
- 文件路径校验；
- 打开本地附件；
- 搜索查询；
- 导入和导出；
- 错误日志。

### 10.2 React 前端负责

- 布局；
- 图谱显示；
- 搜索输入；
- 编辑表单；
- 临时选择状态；
- 视口交互；
- 用户提示；
- 快捷键。

### 10.3 禁止事项

- 前端直接拼接 SQL；
- 前端直接访问 Zotero Local API；
- 前端保存科研数据到 localStorage；
- 后端接受任意 HTTP URL；
- 使用 `unwrap()` 处理用户数据；
- 删除 Zotero 文件；
- 修改 Zotero 数据库；
- 将错误静默吞掉。

---

## 11. Rust 命令接口建议

按领域划分 Tauri commands。

### 11.1 App

```text
initialize_data_root
get_app_status
get_settings
update_settings
create_manual_backup
list_backups
restore_backup
```

### 11.2 Zotero

```text
zotero_check_connection
zotero_search_items
zotero_get_item
zotero_get_collections
zotero_import_item
zotero_refresh_paper
zotero_refresh_project
zotero_test_field_mapping
zotero_resolve_attachment
```

### 11.3 Project

```text
list_projects
create_project
update_project
archive_project
delete_project
list_modules
create_module
update_module
move_module
delete_module
```

### 11.4 Paper

```text
get_paper
list_project_papers
add_paper_to_project
remove_paper_from_project
update_project_paper
update_reading_level
open_attachment
```

### 11.5 Knowledge

```text
list_knowledge_entries
create_knowledge_entry
update_knowledge_entry
delete_knowledge_entry
reorder_knowledge_entries
promote_knowledge_entry
```

### 11.6 Notes

```text
list_notes
create_note
update_note
move_note
delete_note
```

### 11.7 Relations

```text
list_paper_relations
create_paper_relation
update_paper_relation
delete_paper_relation
list_external_relations
```

### 11.8 Graph

```text
get_project_graph
save_node_positions
save_graph_view
auto_layout_snapshot
```

### 11.9 Search

```text
search_local_knowledge
get_search_filters
rebuild_search_index
```

### 11.10 Export

```text
export_project_json
export_project_markdown
export_paper_markdown
```

---

## 12. 错误处理

统一错误类型：

```rust
enum AppError {
    DataRootNotConfigured,
    Database,
    Migration,
    ZoteroUnavailable,
    ZoteroPermissionDisabled,
    ZoteroApi,
    ZoteroItemMissing,
    AttachmentMissing,
    InvalidAttachmentPath,
    Validation,
    DuplicateRelation,
    Export,
    Io,
}
```

前端显示的错误必须可理解。

不可接受：

```text
Request failed
```

正确示例：

```text
未连接到 Zotero。请确认 Zotero 已启动，并在高级设置中允许其他应用与 Zotero 通信。
```

```text
该 PDF 附件已被移动或删除。文献笔记和关系未受影响。
```

```text
Zotero 中已找不到该条目。你可以保留本地记录或手动重新绑定。
```

日志中保存技术细节，界面不显示堆栈。

---

## 13. 备份、恢复与导出

### 13.1 自动备份

触发条件：

- 数据库迁移前；
- 每天第一次写入前；
- 距上次自动备份超过 24 小时；
- 用户执行高风险批量操作前。

使用 SQLite Backup API，不直接复制正在写入的数据库文件。

保留：

- 最近 10 个自动备份；
- 手动备份不自动删除。

### 13.2 恢复

恢复前：

1. 关闭写入；
2. 备份当前数据库；
3. 校验备份；
4. 替换；
5. 重新打开；
6. 校验 schema version。

### 13.3 JSON 导出

项目 JSON 必须包含：

- 项目；
- 模块；
- 文献 Zotero 标识；
- 项目重要度；
- 项目角色；
- 关键条目；
- 本地笔记；
- 文献关系；
- 图谱位置；
- 图谱视口。

不包含 PDF 二进制。

### 13.4 Markdown 导出

结构：

```markdown
# 项目名称

## 模块名称

### 文献标题

- 作者：
- 年份：
- 期刊：
- IF：
- Zotero Key：
- 项目重要度：
- 项目角色：

#### 关键结论

#### 参考思想

#### 方法

#### 数据与参数

#### 局限

#### 笔记

#### 关系
```

---

## 14. 性能约束

以下是开发验收目标，不是营销承诺。

### 14.1 启动

在正常 Windows 机器上：

- 冷启动目标：3 秒内出现主界面；
- 热启动目标：2 秒内；
- Zotero 不在线时不得阻塞启动；
- 图谱和数据库先加载，Zotero 状态异步检查。

### 14.2 图谱

测试数据：

```text
1000 个节点
2000 条边
```

要求：

- 平移和缩放可正常交互；
- 拖动单节点无明显延迟；
- 低缩放时自动隐藏次要标签；
- 不持续运行布局算法；
- 节点位置批量保存；
- 只渲染必要的标签和边标签。

### 14.3 搜索

测试数据：

```text
5000 篇文献
20000 条关键条目和笔记
```

目标：

- 常规本地搜索 150 ms 内返回首批结果；
- 输入过程中无界面冻结；
- 搜索结果数量限制为首批 100 条；
- 允许继续加载。

### 14.4 内存

加载 1000 节点项目时，目标常驻内存不超过约 250 MB。

不得为每个节点创建复杂 React DOM 子树。

---

## 15. 动画和视觉规范

### 15.1 动画

允许：

- 面板展开；
- 搜索框出现；
- 节点选中；
- 聚焦节点；
- 缩放到选中项；
- Toast 提示。

统一时长：

```text
120–180 ms
```

禁止：

- 节点呼吸；
- 背景粒子；
- 关系线流动；
- 无限循环；
- 进入页面后全图弹跳；
- 持续物理模拟。

### 15.2 视觉

- 界面以中性灰、低饱和度为主；
- 模块颜色用于区分，不使用大面积高饱和背景；
- 关系线保持细；
- 节点边框比填充更承担状态表达；
- 不做玻璃拟态；
- 不做重阴影；
- 不做花哨渐变；
- 支持浅色和深色主题，但首版可先完成深色主题。

### 15.3 字体

使用 Windows 系统字体栈：

```css
font-family:
  "Segoe UI",
  "Microsoft YaHei UI",
  "Microsoft YaHei",
  sans-serif;
```

---

## 16. 项目目录结构

```text
literature-mind/
├── README.md
├── package.json
├── pnpm-lock.yaml
├── vite.config.ts
├── tsconfig.json
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.ts
│   │   └── shortcuts.ts
│   ├── components/
│   │   ├── common/
│   │   ├── layout/
│   │   └── forms/
│   ├── features/
│   │   ├── projects/
│   │   ├── modules/
│   │   ├── zotero/
│   │   ├── papers/
│   │   ├── graph/
│   │   ├── knowledge/
│   │   ├── notes/
│   │   ├── relations/
│   │   ├── search/
│   │   ├── backup/
│   │   └── settings/
│   ├── stores/
│   ├── types/
│   ├── lib/
│   └── styles/
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   ├── capabilities/
│   ├── migrations/
│   └── src/
│       ├── main.rs
│       ├── state.rs
│       ├── error.rs
│       ├── commands/
│       ├── db/
│       ├── models/
│       ├── repositories/
│       ├── services/
│       ├── zotero/
│       ├── search/
│       ├── backup/
│       └── export/
├── docs/
│   ├── PRODUCT.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE.md
│   ├── reference/ZOTERO_API.md
│   ├── SEARCH.md
│   ├── UI.md
│   └── TESTING.md
├── fixtures/
│   └── zotero/
└── scripts/
```

---

## 17. 分阶段开发计划

Codex 不得一次性生成完整软件。必须按阶段完成、测试和提交。

### Phase 0：技术探针

目标：确认环境和 Zotero 实际字段。

任务：

1. 创建 Tauri + React + TypeScript 空项目；
2. 确认 Windows WebView2；
3. 添加 Zotero 连接测试；
4. 获取 3 篇实际 Zotero 文献 JSON；
5. 获取其 children；
6. 检查 item key、Collection、PDF 路径、Zotero 笔记、IF 和分区字段位置；
7. 将脱敏后的 JSON 保存为 fixture；
8. 测试 FTS5 trigram；
9. 编写 Zotero API 技术报告（现归档为 `docs/reference/ZOTERO_API.md`）。

验收：

- 能显示 Zotero 已连接；
- 能在开发页面显示一篇文献；
- 能解析一个 PDF 附件；
- 能解析 IF 字段；
- 能完成中文子串搜索。

### Phase 1：数据根目录和数据库

任务：

1. 实现首次启动目录选择；
2. 创建目录结构；
3. 建立 SQLite；
4. 建立迁移框架；
5. 建立全部核心表；
6. WAL、事务和 foreign keys；
7. 自动备份；
8. 错误日志；
9. 单实例保护。

验收：

- 重启后数据仍在；
- 不在 AppData 保存科研数据；
- 迁移前生成备份；
- 数据库损坏或目录缺失时给出明确提示。

### Phase 2：项目、模块和基础布局

任务：

1. 项目 CRUD；
2. 模块树；
3. 主界面三栏；
4. 设置页；
5. Zotero 状态；
6. 空图谱；
7. 项目节点和模块节点；
8. 图谱视口保存。

验收：

- 可创建项目；
- 可创建多级模块；
- 可切换项目；
- 图谱位置和视口重启后恢复。

### Phase 3：Zotero 搜索与文献导入

任务：

1. Zotero 搜索弹窗；
2. Collection 路径；
3. 文献结果卡；
4. 导入完整条目；
5. 导入作者；
6. 导入附件；
7. 导入 Zotero 笔记；
8. IF 字段解析；
9. 添加到项目和模块；
10. 多项目复用。

验收：

- 同一 Zotero 文献只创建一个全局 paper；
- 可加入多个项目；
- 不同项目重要度独立；
- PDF 可打开；
- Zotero 数据不被修改。

### Phase 4：文献气泡图谱

任务：

1. 文献节点；
2. 项目和模块成员边；
3. 拖拽和位置保存；
4. 右键菜单；
5. 节点视觉编码；
6. 一次性整理；
7. 筛选；
8. 聚焦。

验收：

- 500 节点下拖拽流畅；
- 不存在持续布局；
- 节点大小随项目重要度变化；
- 阅读等级正确显示；
- 从项目移除不会删除全局文献。

### Phase 5：关键条目与多级笔记

任务：

1. 关键条目 CRUD；
2. 类型和排序；
3. 多级笔记；
4. Markdown 编辑；
5. 自动保存；
6. Zotero 笔记只读显示；
7. 提升关键条目为图谱节点。

验收：

- 编辑后重启不丢失；
- Zotero 笔记不可编辑；
- 提升节点可显示和撤销；
- 笔记树删除行为有确认。

### Phase 6：关系系统

任务：

1. 关系创建；
2. 类别和类型；
3. 项目/全局作用域；
4. 边显示；
5. 关系详情；
6. 外部关联总览；
7. 临时外部节点；
8. 重复关系检查。

验收：

- 所有关系只能人工创建；
- 外部节点不会自动成为项目成员；
- 删除关系不删除文献；
- 项目关系只在对应项目中显示。

### Phase 7：本地搜索

任务：

1. search_documents；
2. FTS5 trigram；
3. 索引同步 trigger；
4. 本地搜索面板；
5. 分组；
6. 项目范围；
7. 过滤；
8. 聚焦和打开；
9. 1–2 字符回退；
10. 重建索引工具。

验收：

- 搜索中文笔记；
- 搜索英文标题；
- 搜索关键结论；
- 搜索关系说明；
- 不搜索 PDF 正文；
- 搜索结果可定位到具体条目。

### Phase 8：刷新、备份和导出

任务：

1. 单文献刷新；
2. 项目刷新；
3. Zotero 缺失处理；
4. 重新绑定；
5. 手动备份；
6. 恢复；
7. JSON 导出；
8. Markdown 导出；
9. 图谱图片导出可作为可选项。

验收：

- Zotero 条目删除后本地数据保留；
- 导出后内容完整；
- 备份可恢复；
- 数据迁移有回滚路径。

### Phase 9：性能与发布

任务：

1. 生成 1000 节点测试数据；
2. 性能分析；
3. 简化低缩放显示；
4. 优化批量位置保存；
5. 优化搜索；
6. 清理无用依赖；
7. 生成 Windows 可执行版本；
8. 编写安装和数据目录说明。

验收：

- 达到性能预算；
- 无外部网络请求；
- 无遥测；
- 数据根目录清晰；
- 发布包可在目标 Windows 机器运行。

---

## 18. 测试计划

### 18.1 Rust 单元测试

必须覆盖：

- Zotero item key 绑定；
- 作者解析；
- 年份解析；
- DOI 规范化；
- Collection 路径；
- IF 字段解析；
- HTML 笔记清理；
- 附件路径校验；
- 重复关系；
- 项目重要度边界；
- 数据库迁移；
- 备份创建；
- 搜索索引更新。

### 18.2 集成测试

使用本地 mock HTTP server 模拟 Zotero：

- 正常搜索；
- Zotero 未启动；
- 403/404/500；
- 条目缺失；
- attachment 缺失；
- children 为空；
- Extra 字段变化；
- item version 更新；
- 批量刷新。

### 18.3 前端测试

使用 Vitest 和 React Testing Library：

- 项目切换；
- 搜索弹窗；
- 添加文献；
- 详情面板；
- 笔记自动保存；
- 关系表单；
- 删除确认；
- 连接状态提示。

### 18.4 手工验收

必须使用用户真实 Zotero 库验证：

1. 搜索一篇中文标题文献；
2. 搜索一篇英文标题文献；
3. 添加有 PDF 的文献；
4. 添加有 Zotero 笔记的文献；
5. 导入 IF 字段；
6. 加入两个项目；
7. 设置不同重要度；
8. 创建三类关系；
9. 搜索中文结论；
10. Zotero 关闭后继续编辑笔记；
11. Zotero 重启后刷新；
12. 备份并恢复。

---

## 19. 编码规范

### 19.1 Rust

每阶段必须运行：

```bash
cargo fmt
cargo clippy --all-targets --all-features -- -D warnings
cargo test
```

要求：

- 用户路径和 API 数据不使用 `unwrap()`；
- 数据库写入必须使用事务；
- 错误通过 `Result` 传播；
- Repository 不包含 UI 逻辑；
- Service 不直接依赖 React；
- Zotero Client 不访问任意网络地址；
- SQL 统一放在 repository 或 migration 中。

### 19.2 TypeScript

每阶段必须运行：

```bash
pnpm lint
pnpm test
pnpm build
```

要求：

- 禁止 `any`；
- 领域类型集中定义；
- React 组件避免超大文件；
- Cytoscape 实例单独封装；
- 持久化操作必须调用后端；
- UI 字符串集中管理；
- 所有表单进行输入校验。

### 19.3 Git 提交

每个 Phase 至少一个独立提交。

示例：

```text
feat(database): initialize local data root and migrations
feat(zotero): add read-only local API search and import
feat(graph): add persistent paper nodes and manual layout
feat(search): add trigram knowledge search
```

---

## 20. Codex 执行规则

Codex 开始开发前必须：

1. 阅读本构建指南；
2. 创建 `docs/PRODUCT.md`；
3. 创建 `docs/ARCHITECTURE.md`；
4. 创建 `docs/DATABASE.md`；
5. 创建阶段任务清单；
6. 先完成 Phase 0，不得直接跳到图谱 UI。

Codex 每完成一个 Phase 必须输出：

- 完成内容；
- 修改文件；
- 数据迁移；
- 测试结果；
- 尚未完成项；
- 已知风险；
- 下一阶段建议。

Codex 不得：

- 自行加入 AI；
- 自行加入在线服务；
- 自行修改 Zotero；
- 自行改为 Electron；
- 自行改为跨平台；
- 自行引入复杂动画；
- 自行读取 PDF 全文；
- 自行抓取引用网络；
- 将科研数据存入浏览器 localStorage；
- 省略数据库迁移；
- 用假数据代替 Zotero 适配层长期留存。

---

## 21. MVP 完成定义

以下全部满足，MVP 才算完成：

- [ ] Windows 独立程序可启动；
- [ ] 用户可指定科研数据目录；
- [ ] 所有科研数据保存在指定目录；
- [ ] 可连接本地 Zotero；
- [ ] Zotero 保持只读；
- [ ] 可搜索 Zotero 标题、作者和年份；
- [ ] 可将文献加入项目图谱；
- [ ] 可创建项目和多级模块；
- [ ] 同一文献可属于多个项目；
- [ ] 不同项目重要度独立；
- [ ] 可显示期刊、IF、分区、Collection 和附件；
- [ ] 可打开本地 PDF；
- [ ] 可创建关键结论和参考思想；
- [ ] 可创建多级 Markdown 笔记；
- [ ] 可显示 Zotero 只读笔记；
- [ ] 可人工创建三类关系；
- [ ] 可显示外部关联总览；
- [ ] 可搜索标题、关键条目、笔记和关系说明；
- [ ] 不索引 PDF 全文；
- [ ] 图谱位置持久化；
- [ ] 无持续复杂动画；
- [ ] Zotero 关闭后本地功能可用；
- [ ] 可备份、恢复和导出；
- [ ] 无互联网请求、AI、遥测和账号系统。

---

## 22. 首个开发任务

Codex 的第一项任务应严格限定为 Phase 0：

```text
建立 Tauri 2 + React + TypeScript 项目；
实现一个只读 Zotero Local API 技术探针；
读取并显示文献元数据、children、Collection、PDF 和 Extra；
验证用户 Zotero 插件的 IF 字段；
验证 SQLite FTS5 trigram；
输出脱敏 fixture 和技术报告；
暂不制作正式气泡图谱。
```

Phase 0 完成并确认真实数据结构后，再冻结数据库字段映射并进入 Phase 1。

---

## 23. 技术依据清单

开发过程中优先查阅以下官方资料：

- Zotero Web API Documentation：Local API、Items、Collections、Search；
- Zotero Data Directory；
- Zotero Direct Access to SQLite Database；
- Zotero Collections and Tags；
- Tauri 2 Architecture；
- Tauri 2 Windows Distribution；
- Cytoscape.js Documentation；
- SQLite FTS5 Documentation。

当官方文档与第三方文章冲突时，以官方文档和实际 Zotero Local API 返回结果为准。
