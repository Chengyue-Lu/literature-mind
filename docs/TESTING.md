# Phase 0 测试记录

日期：2026-07-15

## 已通过

- pnpm lint：TypeScript strict project build 通过。
- pnpm test：2 个前端格式化/确定性测试通过。
- pnpm build：Vite 生产构建通过；33 个模块，JS 200.02 kB / gzip 63.36 kB。
- cargo fmt --all：通过。
- cargo clippy --offline --all-targets --all-features -- -D warnings：通过。
- cargo test --offline --all-features：7 个 Rust 测试通过。
- pnpm tauri build --debug：生成 Windows debug EXE。
- 启动冒烟：隐藏启动后进程持续运行 3 秒，随后由测试命令关闭。

Rust 覆盖：Zotero key 校验与路径注入拒绝、Collection 层级、Extra 冒号/等号映射、PDF 与 note 结构、fixture 脱敏、捆绑 SQLite FTS5 trigram 中文查询。

## 环境处理

没有安装全局工具或系统环境，也没有修改 Zotero。pnpm 独立离线安装因本机 store 缺少 plugin-react tarball 而在下载前停止；本轮构建通过目录联接复用 stickydesk-develop 已有且版本一致的 node_modules。node_modules 被 Git 忽略，pnpm-lock.yaml 已生成。

前端单元测试当前使用 Node 24 内置 test runner，原因是本机离线缓存没有 Vitest/React Testing Library。进入正式 UI 阶段前应在用户允许的依赖准备流程中补齐指南指定的 Vitest + RTL。

## 尚未通过

- 真实 Zotero 连接与三篇样本：本地 API 未响应。
- 真实 PDF、Zotero HTML note、Collection 路径和插件 IF/分区字段位置。
- 脱敏真实 fixture：捕获器已实现，但没有在无真实响应时伪造输出。
- 正式 release 构建、安装包与性能预算：属于后续阶段。
