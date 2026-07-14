use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("尚未配置科研数据目录。请选择一个本地目录后继续。")]
    DataRootNotConfigured,
    #[error("科研数据目录不可用：{0}")]
    InvalidDataRoot(String),
    #[error("科研数据目录已被移动或删除：{0}")]
    DataRootMissing(String),
    #[error("数据库操作失败：{0}")]
    Database(#[from] rusqlite::Error),
    #[error("数据库迁移失败：{0}")]
    Migration(String),
    #[error("数据库备份失败：{0}")]
    Backup(String),
    #[error("导出失败：{0}")]
    Export(String),
    #[error("{context}：{source}")]
    Io {
        context: String,
        #[source]
        source: std::io::Error,
    },
    #[error("{context}：{source}")]
    Config {
        context: String,
        #[source]
        source: serde_json::Error,
    },
    #[error("应用状态暂时不可用：{0}")]
    State(String),
    #[error("输入无效：{0}")]
    Validation(String),
    #[error("未找到：{0}")]
    NotFound(String),
    #[error("未连接到 Zotero。请确认 Zotero 已启动，并允许其他应用与 Zotero 通信。")]
    ZoteroUnavailable,
    #[error("Zotero 拒绝了本地 API 请求。请检查 Zotero 的本地 API 权限。")]
    ZoteroPermissionDisabled,
    #[error("Zotero Local API 返回了 HTTP {0}。")]
    ZoteroApi(u16),
    #[error("Zotero 返回了无法解析的数据：{0}")]
    ZoteroData(String),
    #[error("本机 SQLite FTS5 trigram 探针失败：{0}")]
    Search(String),
}

impl From<reqwest::Error> for AppError {
    fn from(error: reqwest::Error) -> Self {
        if error.is_connect() || error.is_timeout() {
            return Self::ZoteroUnavailable;
        }
        Self::ZoteroData(error.to_string())
    }
}
