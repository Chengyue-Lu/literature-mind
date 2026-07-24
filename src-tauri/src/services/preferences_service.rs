use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};

use crate::data_root::DataPaths;
use crate::db::prepare_write;
use crate::error::AppError;
use crate::models::app::{AppPreferences, UpdateAppPreferencesInput};

pub fn get_preferences(connection: &Connection) -> Result<AppPreferences, AppError> {
    let title_language = connection
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'title_language'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_else(|| "english".to_string());
    let motion_level = connection
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'motion_level'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_else(|| "subtle".to_string());
    let remember_workspace = connection
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'remember_workspace'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .map(|value| value != "0")
        .unwrap_or(true);
    let font_scale = read_preference(connection, "font_scale", "100")?;
    let ui_density = read_preference(connection, "ui_density", "balanced")?;
    let sidebar_collapsed = read_preference(connection, "sidebar_collapsed", "0")? != "0";
    let inspector_collapsed = read_preference(connection, "inspector_collapsed", "0")? != "0";
    let inspector_width = read_preference(connection, "inspector_width", "292")?
        .parse::<i64>()
        .unwrap_or(292)
        .clamp(240, 520);
    let workspace_mode = read_preference(connection, "workspace_mode", "home")?;
    Ok(AppPreferences {
        title_language,
        motion_level,
        remember_workspace,
        font_scale,
        ui_density,
        sidebar_collapsed,
        inspector_collapsed,
        inspector_width,
        workspace_mode,
    })
}

fn read_preference(connection: &Connection, key: &str, fallback: &str) -> Result<String, AppError> {
    Ok(connection
        .query_row(
            "SELECT value FROM app_meta WHERE key = ?1",
            params![key],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or_else(|| fallback.to_string()))
}

pub fn update_preferences(
    connection: &mut Connection,
    paths: &DataPaths,
    input: UpdateAppPreferencesInput,
) -> Result<AppPreferences, AppError> {
    if !matches!(input.title_language.as_str(), "english" | "chinese") {
        return Err(AppError::Validation(
            "标题语言必须为 english 或 chinese".to_string(),
        ));
    }
    if !matches!(input.motion_level.as_str(), "off" | "subtle" | "full") {
        return Err(AppError::Validation(
            "动效级别必须为 off、subtle 或 full".to_string(),
        ));
    }
    if !matches!(input.font_scale.as_str(), "90" | "100" | "110" | "120") {
        return Err(AppError::Validation(
            "全局字号必须为 90、100、110 或 120".to_string(),
        ));
    }
    if !(240..=520).contains(&input.inspector_width) {
        return Err(AppError::Validation(
            "右侧栏宽度必须在 240–520 像素之间".to_string(),
        ));
    }
    if !matches!(
        input.ui_density.as_str(),
        "compact" | "balanced" | "comfortable"
    ) {
        return Err(AppError::Validation(
            "信息密度必须为 compact、balanced 或 comfortable".to_string(),
        ));
    }
    if !matches!(
        input.workspace_mode.as_str(),
        "home" | "structure" | "evidence" | "graph" | "notes" | "paper" | "board"
    ) {
        return Err(AppError::Validation("工作区显示模式无效".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    transaction.execute(
        "INSERT INTO app_meta(key, value) VALUES ('title_language', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![input.title_language],
    )?;
    transaction.execute(
        "INSERT INTO app_meta(key, value) VALUES ('motion_level', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![input.motion_level],
    )?;
    transaction.execute(
        "INSERT INTO app_meta(key, value) VALUES ('remember_workspace', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![if input.remember_workspace { "1" } else { "0" }],
    )?;
    let inspector_width = input.inspector_width.to_string();
    for (key, value) in [
        ("font_scale", input.font_scale.as_str()),
        ("ui_density", input.ui_density.as_str()),
        (
            "sidebar_collapsed",
            if input.sidebar_collapsed { "1" } else { "0" },
        ),
        (
            "inspector_collapsed",
            if input.inspector_collapsed { "1" } else { "0" },
        ),
        ("inspector_width", inspector_width.as_str()),
        ("workspace_mode", input.workspace_mode.as_str()),
    ] {
        transaction.execute(
            "INSERT INTO app_meta(key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
    }
    transaction.commit()?;
    get_preferences(connection)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use uuid::Uuid;

    use crate::data_root::DataPaths;
    use crate::db::initialize_database;
    use crate::models::app::UpdateAppPreferencesInput;

    use super::{get_preferences, update_preferences};

    #[test]
    fn display_preferences_persist_in_portable_database() {
        let selected =
            std::env::temp_dir().join(format!("literature-mind-preferences-{}", Uuid::new_v4()));
        let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
        paths.ensure_layout().expect("layout should create");
        let mut database = initialize_database(&paths).expect("database should initialize");
        assert_eq!(
            get_preferences(&database.connection)
                .expect("default preference should read")
                .title_language,
            "english"
        );
        assert_eq!(
            get_preferences(&database.connection)
                .expect("default motion should read")
                .motion_level,
            "subtle"
        );
        assert!(
            get_preferences(&database.connection)
                .expect("default workspace preference should read")
                .remember_workspace
        );
        update_preferences(
            &mut database.connection,
            &paths,
            UpdateAppPreferencesInput {
                title_language: "chinese".to_string(),
                motion_level: "full".to_string(),
                remember_workspace: false,
                font_scale: "120".to_string(),
                ui_density: "comfortable".to_string(),
                sidebar_collapsed: true,
                inspector_collapsed: true,
                inspector_width: 420,
                workspace_mode: "graph".to_string(),
            },
        )
        .expect("preference should update");
        drop(database);
        let reopened = initialize_database(&paths).expect("database should reopen");
        assert_eq!(
            get_preferences(&reopened.connection)
                .expect("preference should reload")
                .title_language,
            "chinese"
        );
        assert_eq!(
            get_preferences(&reopened.connection)
                .expect("motion preference should reload")
                .motion_level,
            "full"
        );
        assert!(
            !get_preferences(&reopened.connection)
                .expect("workspace preference should reload")
                .remember_workspace
        );
        let display =
            get_preferences(&reopened.connection).expect("display preferences should reload");
        assert_eq!(display.font_scale, "120");
        assert_eq!(display.ui_density, "comfortable");
        assert!(display.sidebar_collapsed);
        assert!(display.inspector_collapsed);
        assert_eq!(display.inspector_width, 420);
        assert_eq!(display.workspace_mode, "graph");
        drop(reopened);
        fs::remove_dir_all(selected).expect("test root should clean");
    }
}
