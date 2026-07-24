use std::fs;
use std::time::Instant;

use rusqlite::params;
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::initialize_database;
use crate::models::local_search::SearchRequest;

use super::search_service::{list_recent_papers, rebuild_search_index, search_local_knowledge};
use super::workspace_service::create_project;

fn request(query: &str, project_id: Option<String>) -> SearchRequest {
    SearchRequest {
        query: query.to_string(),
        scope: if project_id.is_some() {
            "current_project"
        } else {
            "all_projects"
        }
        .to_string(),
        current_project_id: project_id,
        current_paper_id: None,
        entity_types: Vec::new(),
        project_id: None,
        module_id: None,
        reading_level: None,
        importance: None,
        project_tag: None,
        year_from: None,
        year_to: None,
        publication_title: None,
        relation_type: None,
        offset: 0,
        limit: 100,
    }
}

#[test]
fn searches_all_indexed_entities_short_terms_and_tracks_updates() {
    let selected = std::env::temp_dir().join(format!("literature-mind-search-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let project = create_project(
        &mut database.connection,
        &paths,
        "搜索项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let now = "2026-07-15T00:00:00Z";
    database.connection.execute_batch(&format!(
        "INSERT INTO papers(id, zotero_item_key, item_type, title, creators_display,
           publication_title, doi, tags_json, collections_json, imported_at, refreshed_at)
         VALUES ('paper-a', 'SEARCHA1', 'journalArticle', 'Solar Tracking Control', 'Alice',
                 'Energy Journal', '10.1/solar', '[\"光伏\"]', '[\"控制\"]', '{now}', '{now}'),
                ('paper-b', 'SEARCHB1', 'journalArticle', '验证文献', 'Bob',
                 '测试期刊', '', '[]', '[]', '{now}', '{now}');
         INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES ('{project_id}', 'paper-a', 5, 'core', '{now}', '{now}'),
                ('{project_id}', 'paper-b', 3, 'supporting', '{now}', '{now}');
         INSERT INTO knowledge_entries(id, paper_id, entry_type, title, content_md, created_at, updated_at)
         VALUES ('knowledge-a', 'paper-a', 'conclusion', '关键结论', '姿态误差显著下降', '{now}', '{now}');
         INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
         VALUES ('note-a', 'paper-a', '精读', '中文笔记包含光伏跟踪算法', '{now}', '{now}');
         INSERT INTO zotero_notes(id, paper_id, zotero_note_key, html_raw, plain_text, refreshed_at)
         VALUES ('znote-a', 'paper-a', 'ZNOTE001', '<p>只读材料</p>', '只读材料', '{now}');
         INSERT INTO attachments(id, paper_id, zotero_attachment_key, title, filename,
           content_type, link_mode, local_path_cache, refreshed_at)
         VALUES ('attachment-a', 'paper-a', 'ATTACH01', 'pdfhiddenword', 'paper.pdf',
                 'application/pdf', 'imported_file', 'D:/paper.pdf', '{now}');
         INSERT INTO paper_relations(id, relation_class, relation_type, source_paper_id,
           target_paper_id, description_md, evidence_location, custom_label, created_at, updated_at)
         VALUES ('relation-a', 'intellectual', 'supports', 'paper-a', 'paper-b',
                 '该实验提供交叉验证证据', 'Figure 3', '', '{now}', '{now}');",
        project_id = project.id,
    )).expect("fixtures should insert");

    for (query, entity_type) in [
        ("Solar Tracking", "paper"),
        ("姿态误差", "knowledge_entry"),
        ("光伏跟踪", "note"),
        ("只读材料", "zotero_note"),
        ("交叉验证", "relation"),
    ] {
        let response = search_local_knowledge(
            &database.connection,
            request(query, Some(project.id.clone())),
        )
        .expect("search should succeed");
        assert!(
            response
                .results
                .iter()
                .any(|result| result.entity_type == entity_type),
            "{query} should find {entity_type}"
        );
    }
    let short = search_local_knowledge(&database.connection, request("光伏", None))
        .expect("two-character fallback should work");
    assert!(short
        .results
        .iter()
        .any(|result| result.entity_type == "note"));
    assert!(
        search_local_knowledge(&database.connection, request("pdfhiddenword", None))
            .expect("PDF exclusion search should run")
            .results
            .is_empty()
    );

    database
        .connection
        .execute(
            "UPDATE notes SET content_md = '替换后的独特内容', updated_at = ?1 WHERE id = 'note-a'",
            params!["2026-07-15T00:00:01Z"],
        )
        .expect("note should update");
    assert!(
        search_local_knowledge(&database.connection, request("独特内容", None))
            .expect("updated text should search")
            .results
            .iter()
            .any(|result| result.entity_id == "note-a")
    );
    assert!(
        !search_local_knowledge(&database.connection, request("光伏跟踪", None))
            .expect("old text search should run")
            .results
            .iter()
            .any(|result| result.entity_id == "note-a")
    );

    let rebuilt =
        rebuild_search_index(&mut database.connection, &paths).expect("index should rebuild");
    assert_eq!(rebuilt.document_count, 6);
    drop(database);
    fs::remove_dir_all(selected).expect("search test should clean");
}

#[test]
fn search_budget_handles_5000_papers_and_20000_knowledge_documents() {
    let selected =
        std::env::temp_dir().join(format!("literature-mind-search-budget-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let now = "2026-07-15T00:00:00Z";
    let transaction = database
        .connection
        .transaction()
        .expect("transaction should start");
    {
        let mut paper = transaction
            .prepare(
                "INSERT INTO papers(id, zotero_item_key, item_type, title, creators_display,
               publication_title, imported_at, refreshed_at)
             VALUES (?1, ?2, 'journalArticle', ?3, 'Author', 'Benchmark Journal', ?4, ?4)",
            )
            .expect("paper statement should prepare");
        let mut entry = transaction.prepare(
            "INSERT INTO knowledge_entries(id, paper_id, entry_type, title, content_md, created_at, updated_at)
             VALUES (?1, ?2, 'conclusion', ?3, ?4, ?5, ?5)",
        ).expect("entry statement should prepare");
        for paper_index in 0..5_000 {
            let paper_id = format!("paper-{paper_index}");
            paper
                .execute(params![
                    paper_id,
                    format!("K{paper_index:07}"),
                    format!("Benchmark Paper {paper_index}"),
                    now
                ])
                .expect("paper should insert");
            for entry_index in 0..4 {
                let unique = if paper_index == 4_999 && entry_index == 3 {
                    "targetneedle"
                } else {
                    "ordinarycontent"
                };
                entry
                    .execute(params![
                        format!("entry-{paper_index}-{entry_index}"),
                        paper_id,
                        format!("Conclusion {paper_index}-{entry_index}"),
                        format!("{unique} 中文知识条目 {paper_index}"),
                        now,
                    ])
                    .expect("entry should insert");
            }
        }
    }
    transaction.commit().expect("benchmark data should commit");
    let started = Instant::now();
    let response = search_local_knowledge(&database.connection, request("targetneedle", None))
        .expect("benchmark search should succeed");
    let elapsed = started.elapsed();
    assert!(response
        .results
        .iter()
        .any(|result| result.entity_id == "entry-4999-3"));
    assert!(
        elapsed.as_millis() < 150,
        "search took {:.1} ms",
        elapsed.as_secs_f64() * 1_000.0
    );

    drop(database);
    fs::remove_dir_all(selected).expect("benchmark directory should clean");
}

#[test]
fn recent_papers_are_returned_without_a_search_query() {
    let selected = std::env::temp_dir().join(format!("literature-mind-recent-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let project = create_project(
        &mut database.connection,
        &paths,
        "最近项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    database.connection.execute_batch(&format!(
        "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
         VALUES ('paper-old', 'RECENT01', 'journalArticle', '旧文献', '2026-07-20T00:00:00Z', '2026-07-20T00:00:00Z'),
                ('paper-new', 'RECENT02', 'journalArticle', '新近编辑文献', '2026-07-20T00:00:00Z', '2026-07-20T00:00:00Z');
         INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES ('{project_id}', 'paper-old', 3, 'supporting', '2026-07-20T00:00:00Z', '2026-07-20T00:00:00Z'),
                ('{project_id}', 'paper-new', 3, 'supporting', '2026-07-20T00:00:00Z', '2026-07-22T00:00:00Z');
         INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
         VALUES ('recent-note', 'paper-new', '新笔记', '刚刚记录的内容', '2026-07-22T00:00:00Z', '2026-07-23T00:00:00Z');",
        project_id = project.id,
    )).expect("fixtures should insert");

    let papers = list_recent_papers(&database.connection, 5).expect("recent papers should load");
    assert_eq!(papers.len(), 2);
    assert_eq!(papers[0].paper_id, "paper-new");
    assert!(papers[0].snippet.contains("新笔记"));
    assert_eq!(papers[0].project_ids, vec![project.id]);

    drop(database);
    fs::remove_dir_all(selected).expect("recent paper directory should clean");
}
