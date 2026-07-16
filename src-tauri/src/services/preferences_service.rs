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
    Ok(AppPreferences { title_language })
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
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    transaction.execute(
        "INSERT INTO app_meta(key, value) VALUES ('title_language', ?1)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![input.title_language],
    )?;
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
    fn title_language_preference_persists_in_portable_database() {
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
        update_preferences(
            &mut database.connection,
            &paths,
            UpdateAppPreferencesInput {
                title_language: "chinese".to_string(),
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
        drop(reopened);
        fs::remove_dir_all(selected).expect("test root should clean");
    }
}
