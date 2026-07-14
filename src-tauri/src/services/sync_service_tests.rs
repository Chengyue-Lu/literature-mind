use std::fs;

use rusqlite::params;
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::initialize_database;
use crate::models::library::ImportPaperInput;
use crate::models::sync::RefreshTarget;
use crate::zotero::parser::{CreatorData, LibraryPaperData};

use super::library_service::import_paper;
use super::sync_service::{apply_rebind, apply_refreshes, FetchedRefresh};
use super::workspace_service::create_project;

fn paper(key: &str, title: &str) -> LibraryPaperData {
    LibraryPaperData {
        item_key: key.to_string(),
        version: Some(1),
        item_type: "journalArticle".to_string(),
        title: title.to_string(),
        short_title: String::new(),
        date_text: "2026".to_string(),
        year: Some(2026),
        publication_title: "Journal".to_string(),
        volume: String::new(),
        issue: String::new(),
        pages: String::new(),
        doi: "10.1/test".to_string(),
        url: String::new(),
        abstract_note: "abstract".to_string(),
        creators_display: "Researcher".to_string(),
        creators: vec![CreatorData {
            creator_type: "author".to_string(),
            first_name: String::new(),
            last_name: "Researcher".to_string(),
            single_field_name: String::new(),
        }],
        tags: vec![],
        collection_paths: vec![],
        extra_raw: String::new(),
        impact_factor: None,
        quartile: None,
        zotero_date_added: None,
        zotero_date_modified: None,
        attachments: vec![],
        notes: vec![],
    }
}

#[test]
fn missing_refresh_and_manual_rebind_preserve_local_research_data() {
    let selected = std::env::temp_dir().join(format!("literature-mind-sync-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let project = create_project(
        &mut database.connection,
        &paths,
        "Project".to_string(),
        String::new(),
    )
    .expect("project should create");
    let imported = import_paper(
        &mut database.connection,
        &paths,
        ImportPaperInput {
            project_id: project.id.clone(),
            module_ids: vec![],
            item_key: "AB12CD34".to_string(),
            importance: 4,
            project_role: "core".to_string(),
        },
        &paper("AB12CD34", "Original title"),
    )
    .expect("paper should import");
    database
        .connection
        .execute(
            "INSERT INTO knowledge_entries(
           id, paper_id, entry_type, title, content_md, created_at, updated_at
         ) VALUES ('knowledge-1', ?1, 'method', 'Method', 'Keep me', 'now', 'now')",
            params![imported.paper_id],
        )
        .expect("knowledge should insert");
    database
        .connection
        .execute(
            "INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
         VALUES ('note-1', ?1, 'Note', 'Keep this too', 'now', 'now')",
            params![imported.paper_id],
        )
        .expect("note should insert");
    database
        .connection
        .execute(
            "UPDATE graph_nodes SET x = 321, y = 654
         WHERE project_id = ?1 AND node_type = 'paper' AND node_ref_id = ?2",
            params![project.id, imported.paper_id],
        )
        .expect("position should update");

    let target = RefreshTarget {
        paper_id: imported.paper_id.clone(),
        item_key: "AB12CD34".to_string(),
    };
    let report = apply_refreshes(
        &mut database.connection,
        &paths,
        Some(project.id.clone()),
        vec![FetchedRefresh::Missing(target.clone())],
    )
    .expect("missing refresh should succeed");
    assert_eq!(report.missing, 1);
    let state: String = database
        .connection
        .query_row(
            "SELECT source_state FROM papers WHERE id = ?1",
            params![imported.paper_id],
            |row| row.get(0),
        )
        .expect("state should query");
    assert_eq!(state, "missing");

    apply_refreshes(
        &mut database.connection,
        &paths,
        Some(project.id.clone()),
        vec![FetchedRefresh::Available(
            target,
            Box::new(paper("AB12CD34", "Refreshed title")),
        )],
    )
    .expect("available refresh should succeed");
    apply_rebind(
        &mut database.connection,
        &paths,
        imported.paper_id.clone(),
        &paper("ZX98YU76", "Rebound title"),
    )
    .expect("manual rebind should succeed");

    let values: (String, String, i64, String, String, f64, f64) = database
        .connection
        .query_row(
            "SELECT p.zotero_item_key, p.title, pp.importance, k.content_md, n.content_md,
                g.x, g.y
         FROM papers p
         JOIN project_papers pp ON pp.paper_id = p.id AND pp.project_id = ?1
         JOIN knowledge_entries k ON k.paper_id = p.id
         JOIN notes n ON n.paper_id = p.id
         JOIN graph_nodes g ON g.node_ref_id = p.id AND g.project_id = ?1 AND g.node_type = 'paper'
         WHERE p.id = ?2",
            params![project.id, imported.paper_id],
            |row| {
                Ok((
                    row.get(0)?,
                    row.get(1)?,
                    row.get(2)?,
                    row.get(3)?,
                    row.get(4)?,
                    row.get(5)?,
                    row.get(6)?,
                ))
            },
        )
        .expect("preserved values should query");
    assert_eq!(
        values,
        (
            "ZX98YU76".to_string(),
            "Rebound title".to_string(),
            4,
            "Keep me".to_string(),
            "Keep this too".to_string(),
            321.0,
            654.0
        )
    );

    drop(database);
    fs::remove_dir_all(selected).expect("test should clean");
}
