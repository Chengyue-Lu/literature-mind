pub mod backup;

use std::fs;

use chrono::{DateTime, Duration, SecondsFormat, Utc};
use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::error::AppError;

pub const LATEST_SCHEMA_VERSION: u32 = 15;
const MIGRATIONS: &[(u32, &str, &str)] = &[
    (
        1,
        "initial_schema",
        include_str!("../../migrations/0001_initial.sql"),
    ),
    (
        2,
        "relation_details",
        include_str!("../../migrations/0002_relation_details.sql"),
    ),
    (
        3,
        "search_index_sync",
        include_str!("../../migrations/0003_search_index_sync.sql"),
    ),
    (
        4,
        "standalone_notes",
        include_str!("../../migrations/0004_standalone_notes.sql"),
    ),
    (
        5,
        "scoped_standalone_notes",
        include_str!("../../migrations/0005_scoped_standalone_notes.sql"),
    ),
    (
        6,
        "standalone_note_positions",
        include_str!("../../migrations/0006_standalone_note_positions.sql"),
    ),
    (
        7,
        "workspace_persistence",
        include_str!("../../migrations/0007_workspace_persistence.sql"),
    ),
    (
        8,
        "module_evidence_lanes",
        include_str!("../../migrations/0008_module_evidence_lanes.sql"),
    ),
    (
        9,
        "local_note_references",
        include_str!("../../migrations/0009_local_note_references.sql"),
    ),
    (
        10,
        "research_boards",
        include_str!("../../migrations/0010_research_boards.sql"),
    ),
    (
        11,
        "evidence_items_and_project_tags",
        include_str!("../../migrations/0011_evidence_items_and_project_tags.sql"),
    ),
    (
        12,
        "research_board_sources",
        include_str!("../../migrations/0012_research_board_sources.sql"),
    ),
    (
        13,
        "knowledge_entry_sources",
        include_str!("../../migrations/0013_knowledge_entry_sources.sql"),
    ),
    (
        14,
        "research_board_resources",
        include_str!("../../migrations/0014_research_board_resources.sql"),
    ),
    (
        15,
        "research_board_content_cards",
        include_str!("../../migrations/0015_research_board_content_cards.sql"),
    ),
];

pub struct DatabaseRuntime {
    pub connection: Connection,
    pub schema_version: u32,
    pub instance_uuid: String,
}

pub fn initialize_database(paths: &DataPaths) -> Result<DatabaseRuntime, AppError> {
    let existed_with_content = paths.database.exists()
        && fs::metadata(&paths.database)
            .map(|metadata| metadata.len() > 0)
            .unwrap_or(false);
    let mut connection = Connection::open(&paths.database)?;
    configure_connection(&connection)?;
    let current_version = read_schema_version(&connection)?;
    if current_version > LATEST_SCHEMA_VERSION {
        return Err(AppError::Migration(format!(
            "数据库版本 {current_version} 高于当前软件支持的 {LATEST_SCHEMA_VERSION}"
        )));
    }
    if existed_with_content && current_version < LATEST_SCHEMA_VERSION {
        backup::create_migration_backup(&connection, paths, current_version)?;
    }
    apply_migrations(&mut connection, current_version)?;
    let instance_uuid = ensure_metadata(&mut connection)?;
    ensure_daily_backup(&mut connection, paths)?;

    Ok(DatabaseRuntime {
        connection,
        schema_version: LATEST_SCHEMA_VERSION,
        instance_uuid,
    })
}

pub fn configure_connection(connection: &Connection) -> Result<(), AppError> {
    connection.pragma_update(None, "foreign_keys", "ON")?;
    connection.pragma_update(None, "journal_mode", "WAL")?;
    connection.pragma_update(None, "synchronous", "NORMAL")?;
    connection.pragma_update(None, "busy_timeout", 5000_u32)?;
    Ok(())
}

fn read_schema_version(connection: &Connection) -> Result<u32, AppError> {
    let has_meta: bool = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM sqlite_master
            WHERE type = 'table' AND name = 'app_meta'
        )",
        [],
        |row| row.get(0),
    )?;
    if !has_meta {
        return Ok(0);
    }
    let raw: Option<String> = connection
        .query_row(
            "SELECT value FROM app_meta WHERE key = 'schema_version'",
            [],
            |row| row.get(0),
        )
        .optional()?;
    match raw {
        Some(value) => value
            .parse::<u32>()
            .map_err(|_| AppError::Migration(format!("schema_version 不是有效整数：{value}"))),
        None => Ok(0),
    }
}

fn apply_migrations(connection: &mut Connection, current_version: u32) -> Result<(), AppError> {
    for (version, name, sql) in MIGRATIONS
        .iter()
        .filter(|(version, _, _)| *version > current_version)
    {
        let applied_at = now_utc();
        let transaction = connection
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(|error| AppError::Migration(error.to_string()))?;
        transaction
            .execute_batch(sql)
            .map_err(|error| AppError::Migration(format!("迁移 {version} {name}：{error}")))?;
        transaction
            .execute(
                "INSERT INTO migration_history(version, name, applied_at)
                 VALUES (?1, ?2, ?3)",
                params![version, name, applied_at],
            )
            .map_err(|error| AppError::Migration(format!("记录迁移 {version}：{error}")))?;
        transaction
            .execute(
                "INSERT INTO app_meta(key, value) VALUES ('schema_version', ?1)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                params![version.to_string()],
            )
            .map_err(|error| AppError::Migration(format!("更新 schema_version：{error}")))?;
        transaction
            .commit()
            .map_err(|error| AppError::Migration(format!("提交迁移 {version}：{error}")))?;
    }
    Ok(())
}

fn ensure_metadata(connection: &mut Connection) -> Result<String, AppError> {
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let created_at = now_utc();
    let generated_uuid = Uuid::new_v4().to_string();
    transaction.execute(
        "INSERT OR IGNORE INTO app_meta(key, value) VALUES ('instance_uuid', ?1)",
        params![generated_uuid],
    )?;
    transaction.execute(
        "INSERT OR IGNORE INTO app_meta(key, value) VALUES ('created_at', ?1)",
        params![created_at],
    )?;
    transaction.execute(
        "INSERT OR IGNORE INTO app_meta(key, value) VALUES ('last_backup_at', '')",
        [],
    )?;
    let instance_uuid: String = transaction.query_row(
        "SELECT value FROM app_meta WHERE key = 'instance_uuid'",
        [],
        |row| row.get(0),
    )?;
    transaction.commit()?;
    Ok(instance_uuid)
}

fn ensure_daily_backup(connection: &mut Connection, paths: &DataPaths) -> Result<(), AppError> {
    let last_backup: String = connection.query_row(
        "SELECT value FROM app_meta WHERE key = 'last_backup_at'",
        [],
        |row| row.get(0),
    )?;
    let needs_backup = DateTime::parse_from_rfc3339(&last_backup)
        .map(|timestamp| {
            Utc::now().signed_duration_since(timestamp.with_timezone(&Utc)) >= Duration::hours(24)
        })
        .unwrap_or(true);
    if !needs_backup {
        return Ok(());
    }
    backup::create_daily_backup(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    transaction.execute(
        "UPDATE app_meta SET value = ?1 WHERE key = 'last_backup_at'",
        params![now_utc()],
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn prepare_write(connection: &mut Connection, paths: &DataPaths) -> Result<(), AppError> {
    ensure_daily_backup(connection, paths)
}

pub fn now_utc() -> String {
    Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use rusqlite::{params, Connection};
    use uuid::Uuid;

    use crate::data_root::DataPaths;

    use super::{initialize_database, LATEST_SCHEMA_VERSION};

    fn test_paths(name: &str) -> (std::path::PathBuf, DataPaths) {
        let selected =
            std::env::temp_dir().join(format!("literature-mind-db-{name}-{}", Uuid::new_v4()));
        let paths = DataPaths::from_selected_root(&selected).expect("test root should validate");
        paths.ensure_layout().expect("test layout should create");
        (selected, paths)
    }

    #[test]
    fn initializes_full_schema_pragmas_and_daily_backup() {
        let (selected, paths) = test_paths("schema");
        let runtime = initialize_database(&paths).expect("database should initialize");
        assert_eq!(runtime.schema_version, LATEST_SCHEMA_VERSION);
        assert!(!runtime.instance_uuid.is_empty());
        let journal: String = runtime
            .connection
            .query_row("PRAGMA journal_mode", [], |row| row.get(0))
            .expect("journal mode should read");
        let foreign_keys: i64 = runtime
            .connection
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .expect("foreign keys should read");
        assert_eq!(journal.to_lowercase(), "wal");
        assert_eq!(foreign_keys, 1);
        for table in [
            "projects",
            "modules",
            "papers",
            "paper_creators",
            "attachments",
            "zotero_notes",
            "project_papers",
            "project_paper_modules",
            "project_paper_tags",
            "module_evidence_lanes",
            "knowledge_entries",
            "notes",
            "standalone_notes",
            "standalone_note_links",
            "standalone_note_positions",
            "standalone_note_references",
            "research_assets",
            "research_boards",
            "research_board_items",
            "research_board_item_sources",
            "research_board_edges",
            "paper_relations",
            "graph_nodes",
            "graph_views",
            "workspace_view_states",
            "workspace_session_state",
            "search_documents",
            "search_fts",
        ] {
            let exists: bool = runtime
                .connection
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE name = ?1)",
                    params![table],
                    |row| row.get(0),
                )
                .expect("schema query should work");
            assert!(exists, "{table} should exist");
        }
        assert!(fs::read_dir(&paths.backups_auto)
            .expect("auto backups should list")
            .any(|entry| entry.expect("backup entry should read").path().is_file()));
        drop(runtime);
        fs::remove_dir_all(selected).expect("test database should clean");
    }

    #[test]
    fn persists_instance_uuid_and_project_data_across_reopen() {
        let (selected, paths) = test_paths("persistence");
        let runtime = initialize_database(&paths).expect("database should initialize");
        let instance_uuid = runtime.instance_uuid.clone();
        runtime
            .connection
            .execute(
                "INSERT INTO projects(
                    id, name, description, status, sort_order, created_at, updated_at
                 ) VALUES ('project-1', 'Persistent', '', 'active', 0, 'now', 'now')",
                [],
            )
            .expect("project should insert");
        drop(runtime);
        let reopened = initialize_database(&paths).expect("database should reopen");
        let project_name: String = reopened
            .connection
            .query_row(
                "SELECT name FROM projects WHERE id = 'project-1'",
                [],
                |row| row.get(0),
            )
            .expect("project should persist");
        assert_eq!(project_name, "Persistent");
        assert_eq!(reopened.instance_uuid, instance_uuid);
        drop(reopened);
        fs::remove_dir_all(selected).expect("test persistence should clean");
    }

    #[test]
    fn creates_verified_backup_before_migrating_existing_database() {
        let (selected, paths) = test_paths("migration-backup");
        let legacy = Connection::open(&paths.database).expect("legacy database should open");
        legacy
            .execute_batch(
                "CREATE TABLE legacy_marker(value TEXT NOT NULL);
                 INSERT INTO legacy_marker(value) VALUES ('preserve-me');",
            )
            .expect("legacy marker should create");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("migration should succeed");
        drop(runtime);
        let migration_backup = fs::read_dir(&paths.backups_auto)
            .expect("backup directory should list")
            .filter_map(Result::ok)
            .map(|entry| entry.path())
            .find(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .is_some_and(|name| name.starts_with("migration-pre-v0-"))
            })
            .expect("migration backup should exist");
        let backup = Connection::open(migration_backup).expect("migration backup should open");
        let marker: String = backup
            .query_row("SELECT value FROM legacy_marker", [], |row| row.get(0))
            .expect("legacy marker should survive backup");
        assert_eq!(marker, "preserve-me");
        drop(backup);
        fs::remove_dir_all(selected).expect("test migration should clean");
    }

    #[test]
    fn migrates_v1_relations_with_verified_backup_and_default_details() {
        let (selected, paths) = test_paths("migration-v2");
        let legacy = Connection::open(&paths.database).expect("v1 database should open");
        legacy
            .execute_batch(include_str!("../../migrations/0001_initial.sql"))
            .expect("v1 schema should create");
        legacy
            .execute_batch(
                "INSERT INTO app_meta(key, value) VALUES ('schema_version', '1');
             INSERT INTO migration_history(version, name, applied_at)
             VALUES (1, 'initial_schema', '2026-07-15T00:00:00Z');
             INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES ('paper-1', 'MIGRATE1', 'journalArticle', '甲', 'now', 'now'),
                    ('paper-2', 'MIGRATE2', 'journalArticle', '乙', 'now', 'now');
             INSERT INTO paper_relations(
               id, relation_class, relation_type, source_paper_id, target_paper_id,
               description_md, created_at, updated_at
             ) VALUES ('relation-1', 'citation', 'cites', 'paper-1', 'paper-2', '', 'now', 'now');",
            )
            .expect("v1 data should insert");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("v2 migration should succeed");
        assert_eq!(runtime.schema_version, LATEST_SCHEMA_VERSION);
        let details: (String, String) = runtime.connection.query_row(
            "SELECT evidence_location, custom_label FROM paper_relations WHERE id = 'relation-1'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        ).expect("new relation columns should read");
        assert_eq!(details, (String::new(), String::new()));
        assert!(fs::read_dir(&paths.backups_auto)
            .expect("backup directory should list")
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("migration-pre-v1-")));
        drop(runtime);
        fs::remove_dir_all(selected).expect("migration test should clean");
    }

    #[test]
    fn migrates_v2_with_search_backfill_and_verified_backup() {
        let (selected, paths) = test_paths("migration-v3");
        let legacy = Connection::open(&paths.database).expect("v2 database should open");
        legacy
            .execute_batch(include_str!("../../migrations/0001_initial.sql"))
            .expect("v1 schema should create");
        legacy
            .execute_batch(include_str!("../../migrations/0002_relation_details.sql"))
            .expect("v2 schema should create");
        legacy
            .execute_batch(
                "INSERT INTO app_meta(key, value) VALUES ('schema_version', '2');
             INSERT INTO migration_history(version, name, applied_at)
             VALUES (1, 'initial_schema', 'now'), (2, 'relation_details', 'now');
             INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES ('paper-search', 'SEARCHV2', 'journalArticle', '迁移搜索文献', 'now', 'now');
             INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
             VALUES ('note-search', 'paper-search', '旧笔记', '迁移前中文内容', 'now', 'now');",
            )
            .expect("v2 data should insert");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("v3 migration should succeed");
        assert_eq!(runtime.schema_version, LATEST_SCHEMA_VERSION);
        let indexed: bool = runtime
            .connection
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM search_documents
             WHERE entity_type = 'note' AND entity_id = 'note-search' AND body = '迁移前中文内容')",
                [],
                |row| row.get(0),
            )
            .expect("backfilled search document should read");
        assert!(indexed);
        assert!(fs::read_dir(&paths.backups_auto)
            .expect("backup directory should list")
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("migration-pre-v2-")));
        drop(runtime);
        fs::remove_dir_all(selected).expect("migration test should clean");
    }

    #[test]
    fn migrates_v7_with_legacy_roles_mapped_to_default_evidence_lanes() {
        let (selected, paths) = test_paths("migration-v8");
        let legacy = Connection::open(&paths.database).expect("v7 database should open");
        for migration in [
            include_str!("../../migrations/0001_initial.sql"),
            include_str!("../../migrations/0002_relation_details.sql"),
            include_str!("../../migrations/0003_search_index_sync.sql"),
            include_str!("../../migrations/0004_standalone_notes.sql"),
            include_str!("../../migrations/0005_scoped_standalone_notes.sql"),
            include_str!("../../migrations/0006_standalone_note_positions.sql"),
            include_str!("../../migrations/0007_workspace_persistence.sql"),
        ] {
            legacy
                .execute_batch(migration)
                .expect("legacy migration should apply");
        }
        legacy
            .execute_batch(
                "INSERT INTO app_meta(key, value) VALUES ('schema_version', '7');
                 INSERT INTO projects(id, name, created_at, updated_at)
                 VALUES ('project-v7', 'Legacy project', 'now', 'now');
                 INSERT INTO modules(id, project_id, name, created_at, updated_at)
                 VALUES ('module-v7', 'project-v7', 'Legacy module', 'now', 'now');
                 INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
                 VALUES ('paper-v7', 'MIGRATEV7', 'journalArticle', 'Legacy evidence', 'now', 'now');
                 INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
                 VALUES ('project-v7', 'paper-v7', 4, 'core', 'now', 'now');
                 INSERT INTO project_paper_modules(project_id, paper_id, module_id)
                 VALUES ('project-v7', 'paper-v7', 'module-v7');",
            )
            .expect("v7 data should insert");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("v8 migration should succeed");
        assert_eq!(runtime.schema_version, LATEST_SCHEMA_VERSION);
        let lane: (String, String) = runtime
            .connection
            .query_row(
                "SELECT lane.id, lane.title
                 FROM project_paper_modules ppm
                 JOIN module_evidence_lanes lane ON lane.id = ppm.evidence_lane_id
                 WHERE ppm.project_id = 'project-v7'
                   AND ppm.paper_id = 'paper-v7'
                   AND ppm.module_id = 'module-v7'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .expect("migrated evidence lane should read");
        assert_eq!(
            lane,
            ("module-v7:evidence".to_owned(), "关键证据".to_owned())
        );
        assert!(fs::read_dir(&paths.backups_auto)
            .expect("backup directory should list")
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("migration-pre-v7-")));
        drop(runtime);
        fs::remove_dir_all(selected).expect("migration test should clean");
    }

    #[test]
    fn migrates_v11_research_boards_to_stable_multi_source_references() {
        let (selected, paths) = test_paths("migration-v12");
        let legacy = Connection::open(&paths.database).expect("v11 database should open");
        for migration in [
            include_str!("../../migrations/0001_initial.sql"),
            include_str!("../../migrations/0002_relation_details.sql"),
            include_str!("../../migrations/0003_search_index_sync.sql"),
            include_str!("../../migrations/0004_standalone_notes.sql"),
            include_str!("../../migrations/0005_scoped_standalone_notes.sql"),
            include_str!("../../migrations/0006_standalone_note_positions.sql"),
            include_str!("../../migrations/0007_workspace_persistence.sql"),
            include_str!("../../migrations/0008_module_evidence_lanes.sql"),
            include_str!("../../migrations/0009_local_note_references.sql"),
            include_str!("../../migrations/0010_research_boards.sql"),
            include_str!("../../migrations/0011_evidence_items_and_project_tags.sql"),
        ] {
            legacy
                .execute_batch(migration)
                .expect("legacy migration should apply");
        }
        legacy
            .execute_batch(
                "INSERT INTO app_meta(key, value) VALUES ('schema_version', '11');
                 INSERT INTO projects(id, name, created_at, updated_at)
                 VALUES ('project-v11', 'Legacy board project', 'now', 'now');
                 INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
                 VALUES ('paper-v11', 'MIGRATEV11', 'journalArticle', 'Legacy paper', 'now', 'now');
                 INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
                 VALUES ('project-v11', 'paper-v11', 3, 'supporting', 'now', 'now');
                 INSERT INTO knowledge_entries(
                   id, paper_id, entry_type, title, content_md, created_at, updated_at
                 ) VALUES ('entry-v11', 'paper-v11', 'conclusion', 'Legacy conclusion', 'Body', 'now', 'now');
                 INSERT INTO research_boards(
                   id, project_id, name, template_type, created_at, updated_at
                 ) VALUES ('board-v11', 'project-v11', 'Legacy board', 'blank', 'now', 'now');
                 INSERT INTO research_board_items(
                   id, board_id, item_type, ref_id, title, x, y, width, height, created_at, updated_at
                 ) VALUES (
                   'board-item-v11', 'board-v11', 'knowledge', 'entry-v11',
                   'Legacy conclusion', 80, 80, 280, 160, 'now', 'now'
                 );",
            )
            .expect("v11 data should seed");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("v12 migration should succeed");
        assert_eq!(runtime.schema_version, LATEST_SCHEMA_VERSION);
        let source_table: bool = runtime
            .connection
            .query_row(
                "SELECT EXISTS(
                   SELECT 1 FROM sqlite_master
                   WHERE type = 'table' AND name = 'research_board_item_sources'
                 )",
                [],
                |row| row.get(0),
            )
            .expect("source table should exist");
        let legacy_delete_trigger: bool = runtime
            .connection
            .query_row(
                "SELECT EXISTS(
                   SELECT 1 FROM sqlite_master
                   WHERE type = 'trigger' AND name = 'research_board_knowledge_item_ad'
                 )",
                [],
                |row| row.get(0),
            )
            .expect("legacy trigger state should read");
        assert!(source_table);
        assert!(!legacy_delete_trigger);
        runtime
            .connection
            .execute("DELETE FROM knowledge_entries WHERE id = 'entry-v11'", [])
            .expect("legacy source should delete");
        let board_item_survives: bool = runtime
            .connection
            .query_row(
                "SELECT EXISTS(
                   SELECT 1 FROM research_board_items WHERE id = 'board-item-v11'
                 )",
                [],
                |row| row.get(0),
            )
            .expect("board item should remain diagnosable");
        assert!(board_item_survives);
        assert!(fs::read_dir(&paths.backups_auto)
            .expect("backup directory should list")
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("migration-pre-v11-")));
        drop(runtime);
        fs::remove_dir_all(selected).expect("migration test should clean");
    }

    #[test]
    fn migrates_v14_attached_sources_to_docked_child_cards() {
        let (selected, paths) = test_paths("migration-v15-content-cards");
        let legacy = Connection::open(&paths.database).expect("v14 database should open");
        for migration in [
            include_str!("../../migrations/0001_initial.sql"),
            include_str!("../../migrations/0002_relation_details.sql"),
            include_str!("../../migrations/0003_search_index_sync.sql"),
            include_str!("../../migrations/0004_standalone_notes.sql"),
            include_str!("../../migrations/0005_scoped_standalone_notes.sql"),
            include_str!("../../migrations/0006_standalone_note_positions.sql"),
            include_str!("../../migrations/0007_workspace_persistence.sql"),
            include_str!("../../migrations/0008_module_evidence_lanes.sql"),
            include_str!("../../migrations/0009_local_note_references.sql"),
            include_str!("../../migrations/0010_research_boards.sql"),
            include_str!("../../migrations/0011_evidence_items_and_project_tags.sql"),
            include_str!("../../migrations/0012_research_board_sources.sql"),
            include_str!("../../migrations/0013_knowledge_entry_sources.sql"),
            include_str!("../../migrations/0014_research_board_resources.sql"),
        ] {
            legacy
                .execute_batch(migration)
                .expect("legacy migration should apply");
        }
        legacy.execute_batch(
            "INSERT INTO app_meta(key, value) VALUES ('schema_version', '14');
             INSERT INTO projects(id, name, created_at, updated_at)
             VALUES ('project-v14', 'Legacy board project', 'now', 'now');
             INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES ('paper-v14', 'MIGRATEV14', 'journalArticle', 'Legacy paper', 'now', 'now');
             INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
             VALUES ('project-v14', 'paper-v14', 3, 'supporting', 'now', 'now');
             INSERT INTO knowledge_entries(id, paper_id, entry_type, title, content_md, created_at, updated_at)
             VALUES ('entry-v14', 'paper-v14', 'conclusion', 'Legacy conclusion', 'Body', 'now', 'now');
             INSERT INTO research_boards(id, project_id, name, template_type, created_at, updated_at)
             VALUES ('board-v14', 'project-v14', 'Legacy board', 'blank', 'now', 'now');
             INSERT INTO research_board_items(
               id, board_id, item_type, ref_id, title, x, y, width, height, created_at, updated_at
             ) VALUES ('paper-card-v14', 'board-v14', 'paper', 'paper-v14', '', 80, 80, 300, 160, 'now', 'now');
             INSERT INTO research_board_item_sources(
               id, board_id, board_item_id, source_type, source_id,
               snapshot_title, snapshot_body_md, sort_order, created_at, updated_at
             ) VALUES (
               'source-v14', 'board-v14', 'paper-card-v14', 'knowledge', 'entry-v14',
               'Legacy conclusion', 'Body', 0, 'now', 'now'
             );"
        ).expect("v14 data should seed");
        drop(legacy);

        let runtime = initialize_database(&paths).expect("v15 migration should succeed");
        let migrated: (String, String, i64, String, String) = runtime
            .connection
            .query_row(
                "SELECT item.parent_item_id, item.layout_mode, item.dock_order,
                    source.board_item_id, source.source_kind
             FROM research_board_item_sources source
             JOIN research_board_items item ON item.id = source.board_item_id
             WHERE source.id = 'source-v14'",
                [],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )
            .expect("migrated source card should load");
        assert_eq!(migrated.0, "paper-card-v14");
        assert_eq!(migrated.1, "docked");
        assert_eq!(migrated.2, 0);
        assert_eq!(migrated.3, "source-card-source-v14");
        assert_eq!(migrated.4, "conclusion");
        drop(runtime);
        fs::remove_dir_all(selected).expect("migration test should clean");
    }

    #[test]
    fn creates_and_lists_verified_manual_backup() {
        let (selected, paths) = test_paths("manual-backup");
        let runtime = initialize_database(&paths).expect("database should initialize");
        let created = super::backup::create_manual_backup(&runtime.connection, &paths)
            .expect("manual backup should create");
        assert_eq!(created.kind, "manual");
        assert!(std::path::Path::new(&created.path).is_file());
        let backups = super::backup::list_backups(&paths).expect("backups should list");
        assert!(backups
            .iter()
            .any(|backup| backup.name == created.name && backup.kind == "manual"));
        drop(runtime);
        fs::remove_dir_all(selected).expect("test manual backup should clean");
    }

    #[test]
    fn restores_verified_backup_and_keeps_pre_restore_safety_copy() {
        let (selected, paths) = test_paths("restore-backup");
        let mut runtime = initialize_database(&paths).expect("database should initialize");
        runtime
            .connection
            .execute(
                "INSERT INTO projects(id, name, created_at, updated_at)
             VALUES ('restore-project', 'Before backup', 'now', 'now')",
                [],
            )
            .expect("project should insert");
        let backup = super::backup::create_manual_backup(&runtime.connection, &paths)
            .expect("manual backup should create");
        runtime
            .connection
            .execute(
                "UPDATE projects SET name = 'After backup' WHERE id = 'restore-project'",
                [],
            )
            .expect("project should change");

        let safety = super::backup::restore_backup(
            &mut runtime.connection,
            &paths,
            &backup.name,
            super::LATEST_SCHEMA_VERSION,
        )
        .expect("backup should restore");
        assert!(safety.is_file());
        assert!(safety
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.starts_with("pre-restore-")));
        let restored: String = runtime
            .connection
            .query_row(
                "SELECT name FROM projects WHERE id = 'restore-project'",
                [],
                |row| row.get(0),
            )
            .expect("restored project should query");
        assert_eq!(restored, "Before backup");

        drop(runtime);
        fs::remove_dir_all(selected).expect("test restore should clean");
    }
}
