# LiteratureMind 0.1.1 修复说明

日期：2026-07-15

## 修复内容

- 修复 Windows 首次选择科研数据目录后显示“无法定位可执行文件目录：unknown path”的问题。
- 原因是误用了 Tauri 的用户可执行目录 API；该目录在 Windows 上不受支持，并不代表当前 EXE 所在目录。
- 现在通过 `std::env::current_exe()` 获取正在运行的 EXE，再使用其父目录保存或读取 `literaturemind.root.json`。
- 初始化顺序保持不变：先建立用户选择的数据目录、SQLite、配置和日志，成功后才写入最小定位文件。

## 验证

- 新增当前 EXE 父目录解析回归测试。
- Rust 51 项测试通过，严格 Clippy 零警告。
- 前端 14 项测试、TypeScript 检查和 Windows NSIS 发布构建通过。

## 发布产物

- `src-tauri/target/release/literature-mind.exe`：14,974,464 bytes。
- `src-tauri/target/release/bundle/nsis/LiteratureMind_0.1.1_x64-setup.exe`：5,104,976 bytes。
