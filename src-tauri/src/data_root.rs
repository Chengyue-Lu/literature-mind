use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppError;

pub const DATA_DIRECTORY_NAME: &str = "LiteratureMind";
pub const LOCATOR_FILE_NAME: &str = "literaturemind.root.json";

#[derive(Debug, Clone)]
pub struct DataPaths {
    pub root: PathBuf,
    pub database: PathBuf,
    pub config: PathBuf,
    pub backups_auto: PathBuf,
    pub backups_manual: PathBuf,
    pub exports: PathBuf,
    pub logs: PathBuf,
    pub cache: PathBuf,
    pub assets: PathBuf,
}

impl DataPaths {
    pub fn from_selected_root(selected_root: &Path) -> Result<Self, AppError> {
        if !selected_root.is_absolute() {
            return Err(AppError::InvalidDataRoot(
                "请选择绝对路径作为科研数据目录。".to_string(),
            ));
        }
        let use_selected_directly = selected_root
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case(DATA_DIRECTORY_NAME));
        let root = if use_selected_directly {
            selected_root.to_path_buf()
        } else {
            selected_root.join(DATA_DIRECTORY_NAME)
        };
        Ok(Self::from_data_root(root))
    }

    pub fn from_data_root(root: PathBuf) -> Self {
        Self {
            database: root.join("literature_mind.sqlite"),
            config: root.join("config.json"),
            backups_auto: root.join("backups").join("auto"),
            backups_manual: root.join("backups").join("manual"),
            exports: root.join("exports"),
            logs: root.join("logs"),
            cache: root.join("cache"),
            assets: root.join("assets"),
            root,
        }
    }

    pub fn ensure_layout(&self) -> Result<(), AppError> {
        for directory in [
            &self.root,
            &self.backups_auto,
            &self.backups_manual,
            &self.exports,
            &self.logs,
            &self.cache,
            &self.assets,
        ] {
            fs::create_dir_all(directory).map_err(|error| AppError::Io {
                context: format!("无法创建目录 {}", directory.display()),
                source: error,
            })?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DataRootLocator {
    data_root: PathBuf,
}

pub fn locator_path(executable_directory: &Path) -> PathBuf {
    executable_directory.join(LOCATOR_FILE_NAME)
}

pub fn read_locator(executable_directory: &Path) -> Result<Option<PathBuf>, AppError> {
    let path = locator_path(executable_directory);
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|error| AppError::Io {
        context: format!("无法读取数据目录定位文件 {}", path.display()),
        source: error,
    })?;
    let locator: DataRootLocator =
        serde_json::from_str(&raw).map_err(|error| AppError::Config {
            context: format!("数据目录定位文件 {} 已损坏", path.display()),
            source: error,
        })?;
    if !locator.data_root.is_absolute() {
        return Err(AppError::InvalidDataRoot(
            "数据目录定位文件包含非绝对路径。".to_string(),
        ));
    }
    Ok(Some(locator.data_root))
}

pub fn write_locator(executable_directory: &Path, data_root: &Path) -> Result<PathBuf, AppError> {
    let path = locator_path(executable_directory);
    let temporary = executable_directory.join(format!("{LOCATOR_FILE_NAME}.tmp"));
    let raw = serde_json::to_vec_pretty(&DataRootLocator {
        data_root: data_root.to_path_buf(),
    })
    .map_err(|error| AppError::Config {
        context: "无法序列化数据目录定位文件".to_string(),
        source: error,
    })?;
    fs::write(&temporary, raw).map_err(|error| AppError::Io {
        context: format!("无法写入临时定位文件 {}", temporary.display()),
        source: error,
    })?;
    if path.exists() {
        fs::remove_file(&path).map_err(|error| AppError::Io {
            context: format!("无法替换数据目录定位文件 {}", path.display()),
            source: error,
        })?;
    }
    fs::rename(&temporary, &path).map_err(|error| AppError::Io {
        context: format!("无法完成数据目录定位文件 {}", path.display()),
        source: error,
    })?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use uuid::Uuid;

    use super::{read_locator, write_locator, DataPaths};

    fn test_directory(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("literature-mind-{name}-{}", Uuid::new_v4()))
    }

    #[test]
    fn creates_required_portable_layout() {
        let selected = test_directory("layout");
        let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
        paths.ensure_layout().expect("layout should be created");
        for directory in [
            &paths.root,
            &paths.backups_auto,
            &paths.backups_manual,
            &paths.exports,
            &paths.logs,
            &paths.cache,
        ] {
            assert!(directory.is_dir(), "{} should exist", directory.display());
        }
        assert!(paths.root.ends_with("LiteratureMind"));
        fs::remove_dir_all(selected).expect("test layout should clean");
    }

    #[test]
    fn locator_round_trips_absolute_data_root() {
        let executable_directory = test_directory("locator");
        fs::create_dir_all(&executable_directory).expect("test directory should exist");
        let data_root = executable_directory.join("research").join("LiteratureMind");
        write_locator(&executable_directory, &data_root).expect("locator should write");
        assert_eq!(
            read_locator(&executable_directory).expect("locator should read"),
            Some(data_root)
        );
        fs::remove_dir_all(executable_directory).expect("test locator should clean");
    }

    #[test]
    fn rejects_relative_data_root() {
        assert!(DataPaths::from_selected_root(std::path::Path::new("relative")).is_err());
    }
}
