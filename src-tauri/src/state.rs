use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::config::ensure_config;
use crate::data_root::{read_locator, write_locator, DataPaths};
use crate::db::{initialize_database, DatabaseRuntime};
use crate::error::AppError;
use crate::logging::append_log;
use chrono::{DateTime, Duration, SecondsFormat, Utc};
use serde::Serialize;

pub struct AppRuntime {
    pub paths: DataPaths,
    pub database: DatabaseRuntime,
}

#[derive(Default)]
struct StateInner {
    runtime: Option<AppRuntime>,
    startup_error: Option<String>,
    plugin_pairing_expires_at: Option<DateTime<Utc>>,
    plugin_last_seen_at: Option<DateTime<Utc>>,
}

#[derive(Default)]
pub struct AppState {
    inner: Mutex<StateInner>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStatus {
    pub configured: bool,
    pub data_root: Option<String>,
    pub schema_version: Option<u32>,
    pub instance_uuid: Option<String>,
    pub database_status: String,
    pub startup_error: Option<String>,
}

impl AppState {
    pub fn start_plugin_pairing(&self) -> Result<String, AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        let expires_at = Utc::now() + Duration::minutes(2);
        inner.plugin_pairing_expires_at = Some(expires_at);
        Ok(expires_at.to_rfc3339_opts(SecondsFormat::Secs, true))
    }

    pub fn cancel_plugin_pairing(&self) -> Result<(), AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        inner.plugin_pairing_expires_at = None;
        Ok(())
    }

    pub fn complete_plugin_pairing(&self) -> Result<bool, AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        let now = Utc::now();
        let active = inner
            .plugin_pairing_expires_at
            .as_ref()
            .is_some_and(|expires_at| expires_at > &now);
        if active {
            inner.plugin_pairing_expires_at = None;
            inner.plugin_last_seen_at = Some(now);
        }
        Ok(active)
    }

    pub fn mark_plugin_seen(&self) -> Result<(), AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        inner.plugin_last_seen_at = Some(Utc::now());
        Ok(())
    }

    pub fn plugin_connection_state(
        &self,
    ) -> Result<(bool, Option<String>, bool, Option<String>), AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        let now = Utc::now();
        let pairing_active = inner
            .plugin_pairing_expires_at
            .as_ref()
            .is_some_and(|expires_at| expires_at > &now);
        if !pairing_active {
            inner.plugin_pairing_expires_at = None;
        }
        let connected = inner
            .plugin_last_seen_at
            .as_ref()
            .is_some_and(|last_seen_at| {
                now.signed_duration_since(*last_seen_at) <= Duration::seconds(45)
            });
        Ok((
            pairing_active,
            inner
                .plugin_pairing_expires_at
                .as_ref()
                .map(|value| value.to_rfc3339_opts(SecondsFormat::Secs, true)),
            connected,
            inner
                .plugin_last_seen_at
                .as_ref()
                .map(|value| value.to_rfc3339_opts(SecondsFormat::Secs, true)),
        ))
    }

    pub fn status(&self) -> Result<AppStatus, AppError> {
        let inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        Ok(match &inner.runtime {
            Some(runtime) => AppStatus {
                configured: true,
                data_root: Some(runtime.paths.root.display().to_string()),
                schema_version: Some(runtime.database.schema_version),
                instance_uuid: Some(runtime.database.instance_uuid.clone()),
                database_status: "ready".to_string(),
                startup_error: inner.startup_error.clone(),
            },
            None => AppStatus {
                configured: false,
                data_root: None,
                schema_version: None,
                instance_uuid: None,
                database_status: "not_configured".to_string(),
                startup_error: inner.startup_error.clone(),
            },
        })
    }

    pub fn replace_runtime(&self, runtime: AppRuntime) -> Result<(), AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        inner.runtime = Some(runtime);
        inner.startup_error = None;
        Ok(())
    }

    pub fn set_startup_error(&self, error: String) {
        if let Ok(mut inner) = self.inner.lock() {
            inner.runtime = None;
            inner.startup_error = Some(error);
        }
    }

    pub fn with_runtime<T>(
        &self,
        operation: impl FnOnce(&AppRuntime) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        let runtime = inner
            .runtime
            .as_ref()
            .ok_or(AppError::DataRootNotConfigured)?;
        operation(runtime)
    }

    pub fn with_runtime_mut<T>(
        &self,
        operation: impl FnOnce(&mut AppRuntime) -> Result<T, AppError>,
    ) -> Result<T, AppError> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|error| AppError::State(error.to_string()))?;
        let runtime = inner
            .runtime
            .as_mut()
            .ok_or(AppError::DataRootNotConfigured)?;
        operation(runtime)
    }

    pub fn log_error(&self, message: &str) {
        if let Ok(inner) = self.inner.lock() {
            if let Some(runtime) = &inner.runtime {
                let _ = append_log(&runtime.paths, "ERROR", message);
            }
        }
    }
}

pub fn executable_directory() -> Result<PathBuf, AppError> {
    let executable = std::env::current_exe()
        .map_err(|error| AppError::InvalidDataRoot(format!("无法定位当前可执行文件：{error}")))?;
    executable.parent().map(Path::to_path_buf).ok_or_else(|| {
        AppError::InvalidDataRoot(format!(
            "当前可执行文件没有父目录：{}",
            executable.display()
        ))
    })
}

pub fn initialize_selected_root(
    selected_root: &Path,
    executable_directory: &Path,
) -> Result<AppRuntime, AppError> {
    let paths = DataPaths::from_selected_root(selected_root)?;
    paths.ensure_layout()?;
    ensure_config(&paths.config)?;
    let database = initialize_database(&paths)?;
    write_locator(executable_directory, &paths.root)?;
    let runtime = AppRuntime { paths, database };
    append_log(&runtime.paths, "INFO", "科研数据目录初始化完成")?;
    Ok(runtime)
}

pub fn load_from_locator(executable_directory: &Path) -> Result<Option<AppRuntime>, AppError> {
    let Some(root) = read_locator(executable_directory)? else {
        return Ok(None);
    };
    if !root.is_dir() {
        return Err(AppError::DataRootMissing(root.display().to_string()));
    }
    let paths = DataPaths::from_data_root(root);
    if !paths.database.is_file() {
        return Err(AppError::DataRootMissing(format!(
            "定位目录中找不到主数据库 {}。请重新选择正确目录；软件没有创建空白替代库。",
            paths.database.display()
        )));
    }
    paths.ensure_layout()?;
    ensure_config(&paths.config)?;
    let database = initialize_database(&paths)?;
    let runtime = AppRuntime { paths, database };
    append_log(&runtime.paths, "INFO", "已从便携定位文件恢复科研数据目录")?;
    Ok(Some(runtime))
}

pub fn initialize_on_startup(state: &AppState) {
    let result = executable_directory().and_then(|directory| load_from_locator(&directory));
    match result {
        Ok(Some(runtime)) => {
            if let Err(error) = state.replace_runtime(runtime) {
                state.set_startup_error(error.to_string());
            }
        }
        Ok(None) => {}
        Err(error) => state.set_startup_error(error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use serde_json::Value;
    use uuid::Uuid;

    use crate::data_root::{locator_path, write_locator, DataPaths};
    use crate::error::AppError;

    use super::{executable_directory, initialize_selected_root, load_from_locator, AppState};

    fn test_directory(name: &str) -> std::path::PathBuf {
        std::env::temp_dir().join(format!("literature-mind-state-{name}-{}", Uuid::new_v4()))
    }

    #[test]
    fn executable_directory_is_the_running_binary_parent() {
        let executable = std::env::current_exe().expect("test executable should have a path");
        let expected = executable
            .parent()
            .expect("test executable should have a parent");
        assert_eq!(
            executable_directory().expect("executable directory should resolve"),
            expected
        );
    }

    #[test]
    fn plugin_pairing_is_explicit_single_use_and_marks_a_live_connection() {
        let state = AppState::default();
        assert!(!state
            .complete_plugin_pairing()
            .expect("pairing state should read"));
        state
            .start_plugin_pairing()
            .expect("pairing window should start");
        assert!(
            state
                .plugin_connection_state()
                .expect("pairing state should read")
                .0
        );
        assert!(state
            .complete_plugin_pairing()
            .expect("pairing should complete once"));
        assert!(!state
            .complete_plugin_pairing()
            .expect("pairing should be single use"));
        let (pairing_active, _, connected, last_seen_at) = state
            .plugin_connection_state()
            .expect("connection state should read");
        assert!(!pairing_active);
        assert!(connected);
        assert!(last_seen_at.is_some());
    }

    #[test]
    fn selected_root_creates_database_config_log_and_minimal_locator() {
        let executable_directory = test_directory("initialize-exe");
        let selected_root = test_directory("initialize-data");
        fs::create_dir_all(&executable_directory).expect("executable directory should exist");
        fs::create_dir_all(&selected_root).expect("selected directory should exist");
        let runtime = initialize_selected_root(&selected_root, &executable_directory)
            .expect("selected root should initialize");
        assert!(runtime.paths.database.is_file());
        assert!(runtime.paths.config.is_file());
        assert!(runtime.paths.logs.join("literaturemind.log").is_file());

        let locator_raw =
            fs::read_to_string(locator_path(&executable_directory)).expect("locator should read");
        let locator: Value = serde_json::from_str(&locator_raw).expect("locator should parse");
        assert_eq!(
            locator
                .as_object()
                .expect("locator should be an object")
                .len(),
            1
        );
        assert_eq!(
            locator.get("dataRoot").and_then(Value::as_str),
            Some(runtime.paths.root.to_string_lossy().as_ref())
        );
        drop(runtime);
        fs::remove_dir_all(executable_directory).expect("test executable directory should clean");
        fs::remove_dir_all(selected_root).expect("test data directory should clean");
    }

    #[test]
    fn missing_database_never_creates_silent_replacement() {
        let executable_directory = test_directory("missing-exe");
        let selected_root = test_directory("missing-data");
        fs::create_dir_all(&executable_directory).expect("executable directory should exist");
        let paths = DataPaths::from_selected_root(&selected_root).expect("root should validate");
        paths.ensure_layout().expect("layout should exist");
        write_locator(&executable_directory, &paths.root).expect("locator should write");

        let error = match load_from_locator(&executable_directory) {
            Err(error) => error,
            Ok(_) => panic!("missing database should fail"),
        };
        assert!(matches!(error, AppError::DataRootMissing(_)));
        assert!(!paths.database.exists());
        fs::remove_dir_all(executable_directory).expect("test executable directory should clean");
        fs::remove_dir_all(selected_root).expect("test data directory should clean");
    }
}
