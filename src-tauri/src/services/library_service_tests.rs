use std::fs;

use rusqlite::params;
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{initialize_database, DatabaseRuntime};
use crate::models::library::ImportPaperInput;
use crate::zotero::parser::{
    AttachmentData, CreatorData, LibraryPaperData, MetricMatch, ZoteroNoteData,
};

use super::library_service::{
    enrich_search_results, import_paper, move_paper_to_modules, remove_from_project,
    resolve_attachment_path, update_visual_attributes,
};
use super::workspace_service::{
    auto_arrange_graph, create_module, create_project, get_project_graph, set_node_hidden,
    ModuleInput,
};

fn test_runtime(name: &str) -> (std::path::PathBuf, DataPaths, DatabaseRuntime) {
    let selected =
        std::env::temp_dir().join(format!("literature-mind-library-{name}-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let database = initialize_database(&paths).expect("database should initialize");
    (selected, paths, database)
}

fn sample_paper(path: String) -> LibraryPaperData {
    LibraryPaperData {
        item_key: "AB12CD34".to_string(),
        version: Some(7),
        item_type: "journalArticle".to_string(),
        title: "飞艇能源系统".to_string(),
        short_title: "能源系统".to_string(),
        date_text: "2025-01-20".to_string(),
        year: Some(2025),
        publication_title: "示例期刊".to_string(),
        volume: "12".to_string(),
        issue: "3".to_string(),
        pages: "1-12".to_string(),
        doi: "10.0000/example".to_string(),
        url: "https://example.invalid/paper".to_string(),
        abstract_note: "摘要".to_string(),
        creators_display: "A Author, B Researcher".to_string(),
        creators: vec![CreatorData {
            creator_type: "author".to_string(),
            first_name: "A".to_string(),
            last_name: "Author".to_string(),
            single_field_name: String::new(),
        }],
        tags: vec!["飞艇".to_string()],
        collection_paths: vec!["能源 / 光伏".to_string()],
        extra_raw: "影响因子: 8.2\n中科院分区: 1区".to_string(),
        impact_factor: Some(MetricMatch {
            label: "影响因子".to_string(),
            value: "8.2".to_string(),
        }),
        quartile: Some(MetricMatch {
            label: "中科院分区".to_string(),
            value: "1区".to_string(),
        }),
        zotero_date_added: Some("2025-01-21T00:00:00Z".to_string()),
        zotero_date_modified: Some("2025-01-22T00:00:00Z".to_string()),
        attachments: vec![AttachmentData {
            item_key: "PDF00001".to_string(),
            title: "Full Text PDF".to_string(),
            filename: "sample.pdf".to_string(),
            content_type: "application/pdf".to_string(),
            link_mode: "imported_file".to_string(),
            local_path: path,
            is_primary: true,
        }],
        notes: vec![ZoteroNoteData {
            item_key: "NOTE0001".to_string(),
            version: Some(2),
            html_raw: "<p>只读 Zotero 笔记</p>".to_string(),
            plain_text: "只读 Zotero 笔记".to_string(),
        }],
    }
}

fn import_input(project_id: &str, module_ids: Vec<String>, importance: i64) -> ImportPaperInput {
    ImportPaperInput {
        project_id: project_id.to_string(),
        module_ids,
        item_key: "AB12CD34".to_string(),
        importance,
        project_role: "supporting".to_string(),
    }
}

#[test]
fn one_global_paper_can_join_two_projects_with_independent_importance() {
    let (selected, paths, mut database) = test_runtime("multi-project");
    let first = create_project(
        &mut database.connection,
        &paths,
        "项目一".to_string(),
        String::new(),
    )
    .expect("first project should create");
    let second = create_project(
        &mut database.connection,
        &paths,
        "项目二".to_string(),
        String::new(),
    )
    .expect("second project should create");
    let module = create_module(
        &mut database.connection,
        &paths,
        ModuleInput {
            project_id: first.id.clone(),
            parent_id: None,
            name: "能源".to_string(),
            description: String::new(),
            color_key: "sage".to_string(),
        },
    )
    .expect("module should create");
    let pdf_path = selected.join("sample.pdf");
    fs::write(&pdf_path, b"%PDF-1.4 test").expect("test PDF should create");
    let paper = sample_paper(pdf_path.to_string_lossy().into_owned());

    let first_import = import_paper(
        &mut database.connection,
        &paths,
        import_input(&first.id, vec![module.id.clone()], 5),
        &paper,
    )
    .expect("first import should work");
    let second_import = import_paper(
        &mut database.connection,
        &paths,
        import_input(&second.id, Vec::new(), 2),
        &paper,
    )
    .expect("second import should reuse global paper");

    assert!(first_import.created_global);
    assert!(!second_import.created_global);
    assert_eq!(first_import.paper_id, second_import.paper_id);
    let paper_count: i64 = database
        .connection
        .query_row("SELECT COUNT(*) FROM papers", [], |row| row.get(0))
        .expect("paper count should query");
    assert_eq!(paper_count, 1);
    let importance = database
        .connection
        .prepare("SELECT project_id, importance FROM project_papers ORDER BY project_id")
        .and_then(|mut statement| {
            statement
                .query_map([], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
                })?
                .collect::<Result<Vec<_>, _>>()
        })
        .expect("importance should query");
    assert_eq!(importance.len(), 2);
    assert!(importance.contains(&(first.id.clone(), 5)));
    assert!(importance.contains(&(second.id.clone(), 2)));
    for table in ["paper_creators", "attachments", "zotero_notes"] {
        let count: i64 = database
            .connection
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| {
                row.get(0)
            })
            .expect("child count should query");
        assert_eq!(count, 1, "unexpected count in {table}");
    }
    let graph_count: i64 = database
        .connection
        .query_row(
            "SELECT COUNT(*) FROM graph_nodes WHERE node_type = 'paper'",
            [],
            |row| row.get(0),
        )
        .expect("graph count should query");
    assert_eq!(graph_count, 2);

    let first_graph =
        get_project_graph(&database.connection, first.id.clone()).expect("first graph should load");
    let paper_node = first_graph
        .nodes
        .iter()
        .find(|node| node.node_type == "paper")
        .expect("paper bubble should exist");
    assert_eq!(paper_node.importance, Some(5));
    assert_eq!(paper_node.reading_level, Some(0));
    assert!(paper_node.has_pdf);
    assert!(paper_node.in_multiple_projects);
    assert_eq!(paper_node.color_keys, ["sage"]);
    assert_eq!(paper_node.module_ids.len(), 1);
    assert_eq!(paper_node.module_ids.first(), Some(&module.id));
    assert_eq!(first_graph.edges.len(), 2);

    let arranged = auto_arrange_graph(&mut database.connection, &paths, first.id.clone())
        .expect("explicit layout should run once");
    let arranged_paper = arranged
        .nodes
        .iter()
        .find(|node| node.node_type == "paper")
        .expect("arranged paper should exist");
    assert_ne!((arranged_paper.x, arranged_paper.y), (0.0, 0.0));
    let updated = update_visual_attributes(
        &mut database.connection,
        &paths,
        first.id.clone(),
        first_import.paper_id.clone(),
        4,
        3,
    )
    .expect("visual attributes should update");
    let updated_paper = updated
        .nodes
        .iter()
        .find(|node| node.node_type == "paper")
        .expect("updated paper should exist");
    assert_eq!(updated_paper.importance, Some(4));
    assert_eq!(updated_paper.reading_level, Some(3));

    let hidden = set_node_hidden(
        &mut database.connection,
        &paths,
        first.id.clone(),
        "paper".to_string(),
        first_import.paper_id.clone(),
        true,
    )
    .expect("paper should hide");
    assert!(
        hidden
            .nodes
            .iter()
            .find(|node| node.ref_id == first_import.paper_id)
            .expect("hidden paper should remain persisted")
            .hidden
    );
    let moved = move_paper_to_modules(
        &mut database.connection,
        &paths,
        first.id.clone(),
        first_import.paper_id.clone(),
        Vec::new(),
    )
    .expect("paper should move to project root");
    assert!(moved
        .nodes
        .iter()
        .find(|node| node.ref_id == first_import.paper_id)
        .expect("moved paper should remain")
        .module_ids
        .is_empty());

    let search = enrich_search_results(&database.connection, &first.id, vec![paper])
        .expect("search should enrich");
    assert!(search[0].in_current_project);
    assert_eq!(search[0].other_project_count, 1);

    remove_from_project(
        &mut database.connection,
        &paths,
        first.id.clone(),
        first_import.paper_id.clone(),
    )
    .expect("paper should leave only first project");
    let counts: (i64, i64) = database
        .connection
        .query_row(
            "SELECT (SELECT COUNT(*) FROM papers),
                    (SELECT COUNT(*) FROM project_papers)",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .expect("global and membership counts should query");
    assert_eq!(counts, (1, 1));
    assert!(get_project_graph(&database.connection, first.id)
        .expect("first graph should remain")
        .nodes
        .iter()
        .all(|node| node.node_type != "paper"));

    drop(database);
    fs::remove_dir_all(selected).expect("test library should clean");
}

#[test]
fn reimport_refreshes_global_metadata_without_duplicate_children() {
    let (selected, paths, mut database) = test_runtime("refresh");
    let project = create_project(
        &mut database.connection,
        &paths,
        "刷新项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let mut paper = sample_paper(String::new());
    let first = import_paper(
        &mut database.connection,
        &paths,
        import_input(&project.id, Vec::new(), 3),
        &paper,
    )
    .expect("first import should work");
    paper.title = "更新后的标题".to_string();
    paper.attachments.clear();
    paper.notes.clear();
    let refreshed = import_paper(
        &mut database.connection,
        &paths,
        import_input(&project.id, Vec::new(), 4),
        &paper,
    )
    .expect("refresh import should work");
    assert_eq!(first.paper_id, refreshed.paper_id);
    assert!(!refreshed.created_global);
    assert!(!refreshed.created_project_membership);
    let row: (String, i64) = database
        .connection
        .query_row(
            "SELECT p.title, pp.importance FROM papers p
             JOIN project_papers pp ON pp.paper_id = p.id",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .expect("refreshed paper should query");
    assert_eq!(row, ("更新后的标题".to_string(), 4));
    let child_count: i64 = database
        .connection
        .query_row(
            "SELECT (SELECT COUNT(*) FROM attachments) +
                    (SELECT COUNT(*) FROM zotero_notes)",
            [],
            |row| row.get(0),
        )
        .expect("children should query");
    assert_eq!(child_count, 0);
    drop(database);
    fs::remove_dir_all(selected).expect("test refresh should clean");
}

#[test]
fn invalid_cross_project_module_rolls_back_entire_import() {
    let (selected, paths, mut database) = test_runtime("rollback");
    let first = create_project(
        &mut database.connection,
        &paths,
        "项目一".to_string(),
        String::new(),
    )
    .expect("first project should create");
    let second = create_project(
        &mut database.connection,
        &paths,
        "项目二".to_string(),
        String::new(),
    )
    .expect("second project should create");
    let module = create_module(
        &mut database.connection,
        &paths,
        ModuleInput {
            project_id: second.id,
            parent_id: None,
            name: "错误目标".to_string(),
            description: String::new(),
            color_key: "sage".to_string(),
        },
    )
    .expect("module should create");
    let error = import_paper(
        &mut database.connection,
        &paths,
        import_input(&first.id, vec![module.id], 3),
        &sample_paper(String::new()),
    )
    .expect_err("cross-project module should fail");
    assert!(error.to_string().contains("不属于当前项目"));
    let count: i64 = database
        .connection
        .query_row("SELECT COUNT(*) FROM papers", [], |row| row.get(0))
        .expect("paper count should query");
    assert_eq!(count, 0);
    drop(database);
    fs::remove_dir_all(selected).expect("test rollback should clean");
}

#[test]
fn attachment_path_is_rechecked_before_opening() {
    let (selected, paths, mut database) = test_runtime("attachment");
    let project = create_project(
        &mut database.connection,
        &paths,
        "附件项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let file_path = selected.join("paper.pdf");
    fs::write(&file_path, b"%PDF-1.4 test").expect("test attachment should create");
    let imported = import_paper(
        &mut database.connection,
        &paths,
        import_input(&project.id, Vec::new(), 3),
        &sample_paper(file_path.to_string_lossy().into_owned()),
    )
    .expect("paper should import");
    let attachment_id: String = database
        .connection
        .query_row(
            "SELECT id FROM attachments WHERE paper_id = ?1",
            params![imported.paper_id],
            |row| row.get(0),
        )
        .expect("attachment should query");
    assert_eq!(
        resolve_attachment_path(&database.connection, &attachment_id)
            .expect("existing path should resolve"),
        file_path
            .canonicalize()
            .expect("test path should canonicalize")
    );
    fs::remove_file(&file_path).expect("test attachment should remove");
    assert!(resolve_attachment_path(&database.connection, &attachment_id).is_err());
    drop(database);
    fs::remove_dir_all(selected).expect("test attachment root should clean");
}
