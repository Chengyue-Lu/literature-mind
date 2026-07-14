use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{DateTime, SecondsFormat, Utc};
use rusqlite::{backup::Backup, Connection, OpenFlags, MAIN_DB};
use serde::Serialize;

use crate::data_root::DataPaths;
use crate::error::AppError;

const AUTO_BACKUP_LIMIT: usize = 10;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub name: String,
    pub kind: String,
    pub path: String,
    pub size_bytes: u64,
    pub modified_at: String,
}

pub fn create_migration_backup(
    connection: &Connection,
    paths: &DataPaths,
    current_version: u32,
) -> Result<PathBuf, AppError> {
    let name = format!(
        "migration-pre-v{current_version}-{}.sqlite",
        timestamp_for_file()
    );
    let path = paths.backups_auto.join(name);
    create_verified_backup(connection, &path)?;
    prune_auto_backups(&paths.backups_auto)?;
    Ok(path)
}

pub fn create_daily_backup(
    connection: &Connection,
    paths: &DataPaths,
) -> Result<PathBuf, AppError> {
    let path = paths
        .backups_auto
        .join(format!("auto-{}.sqlite", timestamp_for_file()));
    create_verified_backup(connection, &path)?;
    prune_auto_backups(&paths.backups_auto)?;
    Ok(path)
}

pub fn create_manual_backup(
    connection: &Connection,
    paths: &DataPaths,
) -> Result<BackupInfo, AppError> {
    let path = paths
        .backups_manual
        .join(format!("manual-{}.sqlite", timestamp_for_file()));
    create_verified_backup(connection, &path)?;
    backup_info(&path, "manual")
}

pub fn list_backups(paths: &DataPaths) -> Result<Vec<BackupInfo>, AppError> {
    let mut backups = Vec::new();
    collect_backups(&paths.backups_auto, "auto", &mut backups)?;
    collect_backups(&paths.backups_manual, "manual", &mut backups)?;
    backups.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(backups)
}

pub fn restore_backup(
    connection: &mut Connection,
    paths: &DataPaths,
    backup_name: &str,
    latest_schema_version: u32,
) -> Result<PathBuf, AppError> {
    let selected = list_backups(paths)?
        .into_iter()
        .find(|backup| backup.name == backup_name)
        .ok_or_else(|| AppError::Backup(format!("未找到备份 {backup_name}")))?;
    let selected_path = PathBuf::from(selected.path);
    let source = Connection::open_with_flags(&selected_path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|error| AppError::Backup(format!("无法只读打开备份：{error}")))?;
    verify_connection(&source, &selected_path)?;
    let schema_version: u32 = source
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'schema_version'",
            [],
            |row| row.get::<_, String>(0),
        )
        .map_err(|error| AppError::Backup(format!("备份缺少 schema version：{error}")))?
        .parse()
        .map_err(|_| AppError::Backup("备份 schema version 无效".to_string()))?;
    if schema_version == 0 || schema_version > latest_schema_version {
        return Err(AppError::Backup(format!(
            "备份 schema v{schema_version} 不受当前软件支持"
        )));
    }
    let safety_path = paths
        .backups_auto
        .join(format!("pre-restore-{}.sqlite", timestamp_for_file()));
    create_verified_backup(connection, &safety_path)?;
    {
        let restore = Backup::new(&source, connection)
            .map_err(|error| AppError::Backup(format!("无法开始恢复：{error}")))?;
        restore
            .run_to_completion(16, Duration::from_millis(5), None)
            .map_err(|error| AppError::Backup(format!("恢复数据库失败：{error}")))?;
    }
    verify_connection(connection, &paths.database)?;
    Ok(safety_path)
}

fn create_verified_backup(connection: &Connection, path: &Path) -> Result<(), AppError> {
    connection
        .backup(MAIN_DB, path, None)
        .map_err(|error| AppError::Backup(format!("无法创建 {}：{error}", path.display())))?;
    let backup = Connection::open(path)
        .map_err(|error| AppError::Backup(format!("无法打开备份 {}：{error}", path.display())))?;
    verify_connection(&backup, path)?;
    Ok(())
}

fn verify_connection(connection: &Connection, path: &Path) -> Result<(), AppError> {
    let integrity: String = connection
        .query_row("PRAGMA integrity_check", [], |row| row.get(0))
        .map_err(|error| AppError::Backup(format!("无法校验数据库 {}：{error}", path.display())))?;
    if integrity != "ok" {
        return Err(AppError::Backup(format!(
            "备份 {} 完整性校验失败：{integrity}",
            path.display()
        )));
    }
    Ok(())
}

fn collect_backups(
    directory: &Path,
    kind: &str,
    output: &mut Vec<BackupInfo>,
) -> Result<(), AppError> {
    let entries = fs::read_dir(directory).map_err(|error| AppError::Io {
        context: format!("无法读取备份目录 {}", directory.display()),
        source: error,
    })?;
    for entry in entries {
        let entry = entry.map_err(|error| AppError::Io {
            context: format!("无法读取备份目录项 {}", directory.display()),
            source: error,
        })?;
        let path = entry.path();
        if path.extension().and_then(|extension| extension.to_str()) == Some("sqlite") {
            output.push(backup_info(&path, kind)?);
        }
    }
    Ok(())
}

fn backup_info(path: &Path, kind: &str) -> Result<BackupInfo, AppError> {
    let metadata = fs::metadata(path).map_err(|error| AppError::Io {
        context: format!("无法读取备份信息 {}", path.display()),
        source: error,
    })?;
    let modified = metadata.modified().map_err(|error| AppError::Io {
        context: format!("无法读取备份时间 {}", path.display()),
        source: error,
    })?;
    let modified_at: DateTime<Utc> = modified.into();
    Ok(BackupInfo {
        name: path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("backup.sqlite")
            .to_string(),
        kind: kind.to_string(),
        path: path.display().to_string(),
        size_bytes: metadata.len(),
        modified_at: modified_at.to_rfc3339_opts(SecondsFormat::Millis, true),
    })
}

fn prune_auto_backups(directory: &Path) -> Result<(), AppError> {
    let mut files = fs::read_dir(directory)
        .map_err(|error| AppError::Io {
            context: format!("无法读取自动备份目录 {}", directory.display()),
            source: error,
        })?
        .filter_map(Result::ok)
        .filter(|entry| {
            entry
                .path()
                .extension()
                .and_then(|extension| extension.to_str())
                == Some("sqlite")
        })
        .collect::<Vec<_>>();
    files.sort_by_key(|entry| {
        entry
            .metadata()
            .and_then(|metadata| metadata.modified())
            .ok()
    });
    let remove_count = files.len().saturating_sub(AUTO_BACKUP_LIMIT);
    for entry in files.into_iter().take(remove_count) {
        let path = entry.path();
        fs::remove_file(&path).map_err(|error| AppError::Io {
            context: format!("无法清理旧自动备份 {}", path.display()),
            source: error,
        })?;
    }
    Ok(())
}

fn timestamp_for_file() -> String {
    Utc::now().format("%Y%m%dT%H%M%S%.3fZ").to_string()
}
