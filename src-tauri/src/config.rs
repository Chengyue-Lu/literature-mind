use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::Path;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FieldRule {
    pub source: String,
    pub patterns: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FieldMapping {
    pub impact_factor: FieldRule,
    pub quartile: FieldRule,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    pub config_version: u32,
    pub theme: String,
    pub field_mapping: FieldMapping,
    #[serde(default)]
    pub plugin_bridge: PluginBridgeConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginBridgeConfig {
    pub token: String,
}

impl Default for PluginBridgeConfig {
    fn default() -> Self {
        Self {
            token: format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple()),
        }
    }
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            config_version: 1,
            theme: "dark".to_string(),
            field_mapping: FieldMapping {
                impact_factor: FieldRule {
                    source: "extra".to_string(),
                    patterns: ["IF", "Impact Factor", "影响因子", "SCIIF"]
                        .map(ToString::to_string)
                        .to_vec(),
                },
                quartile: FieldRule {
                    source: "extra".to_string(),
                    patterns: ["JCR", "JCR Quartile", "中科院分区", "CAS"]
                        .map(ToString::to_string)
                        .to_vec(),
                },
            },
            plugin_bridge: PluginBridgeConfig::default(),
        }
    }
}

pub fn ensure_config(path: &Path) -> Result<AppConfig, AppError> {
    if path.exists() {
        let raw = fs::read_to_string(path).map_err(|error| AppError::Io {
            context: format!("无法读取配置文件 {}", path.display()),
            source: error,
        })?;
        let config: AppConfig = serde_json::from_str(&raw).map_err(|error| AppError::Config {
            context: format!("配置文件 {} 已损坏", path.display()),
            source: error,
        })?;
        let had_plugin_bridge = serde_json::from_str::<serde_json::Value>(&raw)
            .ok()
            .and_then(|value| value.get("plugin_bridge").cloned())
            .is_some();
        if !had_plugin_bridge {
            write_config(path, &config)?;
        }
        return Ok(config);
    }

    let config = AppConfig::default();
    let raw = serde_json::to_vec_pretty(&config).map_err(|error| AppError::Config {
        context: "无法序列化默认配置".to_string(),
        source: error,
    })?;
    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(path)
        .map_err(|error| AppError::Io {
            context: format!("无法创建配置文件 {}", path.display()),
            source: error,
        })?;
    file.write_all(&raw).map_err(|error| AppError::Io {
        context: format!("无法写入配置文件 {}", path.display()),
        source: error,
    })?;
    file.sync_all().map_err(|error| AppError::Io {
        context: format!("无法同步配置文件 {}", path.display()),
        source: error,
    })?;
    Ok(config)
}

pub fn regenerate_plugin_bridge_token(path: &Path) -> Result<AppConfig, AppError> {
    let mut config = ensure_config(path)?;
    config.plugin_bridge = PluginBridgeConfig::default();
    write_config(path, &config)?;
    Ok(config)
}

fn write_config(path: &Path, config: &AppConfig) -> Result<(), AppError> {
    let raw = serde_json::to_vec_pretty(config).map_err(|error| AppError::Config {
        context: "无法序列化配置".to_string(),
        source: error,
    })?;
    let temporary = path.with_extension(format!("json.{}.tmp", Uuid::new_v4().simple()));
    fs::write(&temporary, raw).map_err(|source| AppError::Io {
        context: format!("无法写入临时配置文件 {}", temporary.display()),
        source,
    })?;
    if path.exists() {
        fs::remove_file(path).map_err(|source| AppError::Io {
            context: format!("无法替换配置文件 {}", path.display()),
            source,
        })?;
    }
    fs::rename(&temporary, path).map_err(|source| AppError::Io {
        context: format!("无法完成配置文件 {}", path.display()),
        source,
    })
}

#[cfg(test)]
mod tests {
    use std::fs;

    use uuid::Uuid;

    use super::ensure_config;

    #[test]
    fn creates_and_reloads_default_field_mapping() {
        let directory =
            std::env::temp_dir().join(format!("literature-mind-config-{}", Uuid::new_v4()));
        fs::create_dir_all(&directory).expect("test directory should exist");
        let path = directory.join("config.json");
        let created = ensure_config(&path).expect("config should create");
        let loaded = ensure_config(&path).expect("config should reload");
        assert_eq!(created.config_version, 1);
        assert_eq!(loaded.field_mapping.impact_factor.source, "extra");
        assert!(loaded
            .field_mapping
            .impact_factor
            .patterns
            .contains(&"影响因子".to_string()));
        fs::remove_dir_all(directory).expect("test config should clean");
    }
}
