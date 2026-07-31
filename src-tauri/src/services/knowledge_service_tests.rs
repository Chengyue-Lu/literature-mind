use std::fs;

use rusqlite::params;
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{initialize_database, DatabaseRuntime};
use crate::models::knowledge::{
    KnowledgeEntryInput, KnowledgeEntrySourceInput, NoteInput, PaperModuleAssignmentInput,
    StandaloneNoteInput, StandaloneNoteLinkInput, StandaloneNotePositionInput,
    UpdatePaperProjectInput,
};

use super::knowledge_service::{
    create_knowledge_entry, create_note, create_standalone_note, delete_note,
    delete_standalone_note, get_paper_info, list_knowledge_entries, list_notes,
    list_paper_projects, list_standalone_notes, promote_knowledge_entry, reorder_knowledge_entries,
    save_standalone_note_position, update_note, update_paper_project, update_standalone_note,
};
use super::workspace_service::{create_module, create_project, get_project_graph, ModuleInput};

fn runtime(
    name: &str,
) -> (
    std::path::PathBuf,
    DataPaths,
    DatabaseRuntime,
    String,
    String,
) {
    let selected = std::env::temp_dir().join(format!(
        "literature-mind-knowledge-{name}-{}",
        Uuid::new_v4()
    ));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let project = create_project(
        &mut database.connection,
        &paths,
        "知识项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let paper_id = Uuid::new_v4().to_string();
    let now = "2026-07-15T00:00:00Z";
    database
        .connection
        .execute(
            "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
         VALUES (?1, 'KNOW0001', 'journalArticle', '知识文献', ?2, ?2)",
            params![paper_id, now],
        )
        .expect("paper should insert");
    database.connection.execute(
        "INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES (?1, ?2, 3, 'supporting', ?3, ?3)",
        params![project.id, paper_id, now],
    ).expect("membership should insert");
    database
        .connection
        .execute(
            "INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
         VALUES (?1, 'paper', ?2, 40, 60, ?3)",
            params![project.id, paper_id, now],
        )
        .expect("paper node should insert");
    (selected, paths, database, project.id, paper_id)
}

#[test]
fn paper_note_changes_touch_recent_paper_activity() {
    let (selected, paths, mut database, project_id, paper_id) = runtime("recent-paper-activity");
    let note = create_note(
        &mut database.connection,
        &paths,
        NoteInput {
            paper_id: paper_id.clone(),
            parent_note_id: None,
            title: "活动笔记".to_string(),
            content_md: "新增内容".to_string(),
        },
    )
    .expect("note should create");
    let created_activity: String = database
        .connection
        .query_row(
            "SELECT updated_at FROM project_papers WHERE project_id = ?1 AND paper_id = ?2",
            params![project_id, paper_id],
            |row| row.get(0),
        )
        .expect("activity should read");
    assert_ne!(created_activity, "2026-07-15T00:00:00Z");

    database.connection.execute(
        "UPDATE project_papers SET updated_at = '2026-07-15T00:00:00Z' WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id],
    ).expect("activity should reset");
    delete_note(&mut database.connection, &paths, note.id).expect("note should delete");
    let deleted_activity: String = database
        .connection
        .query_row(
            "SELECT updated_at FROM project_papers WHERE project_id = ?1 AND paper_id = ?2",
            params![project_id, paper_id],
            |row| row.get(0),
        )
        .expect("activity should read");
    assert_ne!(deleted_activity, "2026-07-15T00:00:00Z");

    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn knowledge_entries_reorder_promote_persist_and_unpromote() {
    let (selected, paths, mut database, project_id, paper_id) = runtime("entries");
    let first = create_knowledge_entry(
        &mut database.connection,
        &paths,
        KnowledgeEntryInput {
            paper_id: paper_id.clone(),
            entry_type: "conclusion".to_string(),
            title: "主结论".to_string(),
            content_md: "能量平衡为 **正**。".to_string(),
            source: Some(KnowledgeEntrySourceInput {
                source_kind: "zotero_pdf".to_string(),
                item_key: "ITEM0001".to_string(),
                attachment_key: "PDF00001".to_string(),
                page_index: Some(11),
                page_label: Some("12".to_string()),
                annotation_key: Some("ANN00001".to_string()),
            }),
        },
    )
    .expect("entry should create");
    let second = create_knowledge_entry(
        &mut database.connection,
        &paths,
        KnowledgeEntryInput {
            paper_id: paper_id.clone(),
            entry_type: "method".to_string(),
            title: "方法".to_string(),
            content_md: "使用 $E=mc^2$。".to_string(),
            source: None,
        },
    )
    .expect("second entry should create");
    let reordered = reorder_knowledge_entries(
        &mut database.connection,
        &paths,
        paper_id.clone(),
        vec![second.id.clone(), first.id.clone()],
    )
    .expect("entries should reorder");
    assert_eq!(reordered[0].id, second.id);
    let promoted =
        promote_knowledge_entry(&mut database.connection, &paths, first.id.clone(), true)
            .expect("entry should promote");
    assert!(promoted.is_promoted);
    let source = promoted.source.expect("Zotero source should persist");
    assert_eq!(source.attachment_key, "PDF00001");
    assert_eq!(source.page_index, Some(11));
    let graph =
        get_project_graph(&database.connection, project_id.clone()).expect("graph should load");
    assert!(graph
        .nodes
        .iter()
        .any(|node| node.node_type == "knowledge" && node.ref_id == first.id));
    drop(database);

    let mut reopened = initialize_database(&paths).expect("database should reopen");
    assert_eq!(
        list_knowledge_entries(&reopened.connection, paper_id.clone())
            .expect("entries should persist")
            .len(),
        2
    );
    promote_knowledge_entry(&mut reopened.connection, &paths, first.id.clone(), false)
        .expect("entry should unpromote");
    assert!(get_project_graph(&reopened.connection, project_id)
        .expect("graph should reload")
        .nodes
        .iter()
        .all(|node| node.ref_id != first.id));
    drop(reopened);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn multilevel_notes_autosave_payload_cycles_and_confirmed_tree_delete() {
    let (selected, paths, mut database, _project_id, paper_id) = runtime("notes");
    let root = create_note(
        &mut database.connection,
        &paths,
        NoteInput {
            paper_id: paper_id.clone(),
            parent_note_id: None,
            title: "根笔记".to_string(),
            content_md: "初始内容".to_string(),
        },
    )
    .expect("root note should create");
    let child = create_note(
        &mut database.connection,
        &paths,
        NoteInput {
            paper_id: paper_id.clone(),
            parent_note_id: Some(root.id.clone()),
            title: "子笔记".to_string(),
            content_md: String::new(),
        },
    )
    .expect("child note should create");
    let grandchild = create_note(
        &mut database.connection,
        &paths,
        NoteInput {
            paper_id: paper_id.clone(),
            parent_note_id: Some(child.id.clone()),
            title: "三级笔记".to_string(),
            content_md: String::new(),
        },
    )
    .expect("grandchild should create");
    let saved = update_note(
        &mut database.connection,
        &paths,
        child.id.clone(),
        Some(root.id.clone()),
        "子笔记".to_string(),
        "600ms 自动保存后的 Markdown".to_string(),
    )
    .expect("autosave payload should persist");
    assert!(saved.content_md.contains("自动保存"));
    assert!(update_note(
        &mut database.connection,
        &paths,
        root.id.clone(),
        Some(grandchild.id),
        "根笔记".to_string(),
        String::new(),
    )
    .is_err());
    drop(database);
    let mut reopened = initialize_database(&paths).expect("database should reopen");
    assert_eq!(
        list_notes(&reopened.connection, paper_id.clone())
            .expect("notes should persist")
            .len(),
        3
    );
    delete_note(&mut reopened.connection, &paths, root.id)
        .expect("confirmed root delete should cascade");
    assert!(list_notes(&reopened.connection, paper_id)
        .expect("notes should reload")
        .is_empty());
    drop(reopened);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn zotero_notes_are_exposed_read_only_in_paper_info() {
    let (selected, _paths, database, _project_id, paper_id) = runtime("zotero-note");
    database.connection.execute(
        "INSERT INTO zotero_notes(id, paper_id, zotero_note_key, html_raw, plain_text, refreshed_at)
         VALUES (?1, ?2, 'NOTE0001', '<p>只读</p>', '只读', '2026-07-15T00:00:00Z')",
        params![Uuid::new_v4().to_string(), paper_id],
    ).expect("Zotero note should insert");
    let info = get_paper_info(&database.connection, paper_id).expect("paper info should load");
    assert_eq!(info.zotero_notes.len(), 1);
    assert_eq!(info.zotero_notes[0].plain_text, "只读");
    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn paper_projects_list_all_memberships_and_only_update_selected_membership() {
    let (selected, paths, mut database, project_id, paper_id) = runtime("paper-projects");
    let module = create_module(
        &mut database.connection,
        &paths,
        ModuleInput {
            project_id: project_id.clone(),
            parent_id: None,
            name: "目标模块".to_string(),
            description: String::new(),
            color_key: "sage".to_string(),
        },
    )
    .expect("module should create");
    let other = create_project(
        &mut database.connection,
        &paths,
        "另一项目".to_string(),
        String::new(),
    )
    .expect("other project should create");
    database.connection.execute(
        "INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES (?1, ?2, 2, 'review', 'now', 'now')",
        params![other.id, paper_id],
    ).expect("other membership should insert");

    let updated = update_paper_project(
        &mut database.connection,
        &paths,
        UpdatePaperProjectInput {
            paper_id: paper_id.clone(),
            project_id: project_id.clone(),
            importance: 5,
            tags: vec!["核心".to_string()],
            modules: vec![PaperModuleAssignmentInput {
                module_id: module.id.clone(),
                lane_id: None,
            }],
        },
    )
    .expect("membership should update");
    assert_eq!(updated.len(), 2);
    let current = updated
        .iter()
        .find(|value| value.project_id == project_id)
        .expect("current project should list");
    assert_eq!(current.importance, 5);
    assert_eq!(current.tags, ["核心"]);
    assert_eq!(current.module_ids, [module.id]);
    let untouched = updated
        .iter()
        .find(|value| value.project_id == other.id)
        .expect("other project should list");
    assert_eq!(untouched.importance, 2);
    assert_eq!(untouched.project_role, "review");
    assert_eq!(
        list_paper_projects(&database.connection, paper_id)
            .expect("memberships should reload")
            .len(),
        2
    );

    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn standalone_notes_persist_autosave_and_search_index_updates() {
    let (selected, paths, mut database, project_id, paper_id) = runtime("standalone-notes");
    let note = create_standalone_note(
        &mut database.connection,
        &paths,
        StandaloneNoteInput {
            title: "跨论文研究计划".to_string(),
            content_md: "初始内容".to_string(),
            note_kind: "note".to_string(),
            project_id: Some(project_id.clone()),
            module_id: None,
            evidence_lane_id: None,
            links: vec![StandaloneNoteLinkInput {
                target_type: "paper".to_string(),
                target_ref_id: paper_id.clone(),
                label: "研究入口".to_string(),
            }],
        },
    )
    .expect("standalone note should create");
    let saved = update_standalone_note(
        &mut database.connection,
        &paths,
        note.id.clone(),
        StandaloneNoteInput {
            title: "跨论文研究计划".to_string(),
            content_md: format!("自动保存后的独立内容，引用 [[paper:{paper_id}|目标论文]]。"),
            note_kind: "claim".to_string(),
            project_id: Some(project_id.clone()),
            module_id: None,
            evidence_lane_id: None,
            links: note
                .links
                .iter()
                .map(|link| StandaloneNoteLinkInput {
                    target_type: link.target_type.clone(),
                    target_ref_id: link.target_ref_id.clone(),
                    label: link.label.clone(),
                })
                .collect(),
        },
    )
    .expect("standalone note should update");
    assert!(saved.content_md.contains("自动保存"));
    assert_eq!(saved.note_kind, "claim");
    assert_eq!(saved.references.len(), 1);
    assert_eq!(saved.references[0].target_ref_id, paper_id);
    assert!(saved.references[0].target_exists);
    assert_eq!(saved.project_id.as_deref(), Some(project_id.as_str()));
    assert_eq!(saved.links.len(), 1);
    let positioned = save_standalone_note_position(
        &mut database.connection,
        &paths,
        StandaloneNotePositionInput {
            note_id: note.id.clone(),
            layer_key: format!("project:{project_id}"),
            x: 412.5,
            y: -96.25,
        },
    )
    .expect("standalone note position should save");
    assert_eq!(positioned.positions.len(), 1);
    let indexed: bool = database
        .connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM search_documents
             WHERE entity_type = 'standalone_note' AND entity_id = ?1
               AND body LIKE '自动保存后的独立内容%')",
            params![note.id],
            |row| row.get(0),
        )
        .expect("standalone note index should read");
    assert!(indexed);
    drop(database);
    let mut reopened = initialize_database(&paths).expect("database should reopen");
    let reloaded =
        list_standalone_notes(&reopened.connection).expect("standalone notes should reload");
    assert_eq!(reloaded.len(), 1);
    assert_eq!(
        reloaded[0].positions[0].layer_key,
        format!("project:{project_id}")
    );
    assert_eq!(
        (reloaded[0].positions[0].x, reloaded[0].positions[0].y),
        (412.5, -96.25)
    );
    reopened
        .connection
        .execute("DELETE FROM papers WHERE id = ?1", params![paper_id])
        .expect("linked target should delete");
    let after_target_delete =
        list_standalone_notes(&reopened.connection).expect("standalone links should reload");
    assert!(after_target_delete[0].links.is_empty());
    assert_eq!(after_target_delete[0].references.len(), 1);
    assert!(!after_target_delete[0].references[0].target_exists);
    delete_standalone_note(&mut reopened.connection, &paths, note.id)
        .expect("standalone note should delete");
    assert!(list_standalone_notes(&reopened.connection)
        .expect("standalone notes should reload")
        .is_empty());
    drop(reopened);
    fs::remove_dir_all(selected).expect("test root should clean");
}
