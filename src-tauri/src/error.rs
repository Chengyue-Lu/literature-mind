use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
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

impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        Self::Search(error.to_string())
    }
}
