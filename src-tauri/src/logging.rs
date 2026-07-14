use std::fs::OpenOptions;
use std::io::Write;

use chrono::{SecondsFormat, Utc};

use crate::data_root::DataPaths;
use crate::error::AppError;

pub fn append_log(paths: &DataPaths, level: &str, message: &str) -> Result<(), AppError> {
    let path = paths.logs.join("literaturemind.log");
    let safe_message = message.replace(['\r', '\n'], " ");
    let line = format!(
        "{} [{level}] {safe_message}\n",
        Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
    );
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|error| AppError::Io {
            context: format!("无法打开日志文件 {}", path.display()),
            source: error,
        })?;
    file.write_all(line.as_bytes())
        .map_err(|error| AppError::Io {
            context: format!("无法写入日志文件 {}", path.display()),
            source: error,
        })
}
