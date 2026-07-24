use std::fs;
use std::time::{Duration, Instant};

use rusqlite::{params, TransactionBehavior};
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{initialize_database, DatabaseRuntime};
use crate::models::workspace::{
    EvidenceItemInput, GraphView, NodePositionInput, WorkspaceSessionState, WorkspaceViewState,
};

use super::workspace_service::{
    self, archive_project, create_module, create_project, delete_module, list_modules,
    list_projects, list_workspace_views, move_module, reset_workspace_persistence, save_graph_view,
    save_node_positions, save_workspace_session, save_workspace_view_state, ModuleInput,
};

fn test_runtime(name: &str) -> (std::path::PathBuf, DataPaths, DatabaseRuntime) {
    let selected = std::env::temp_dir().join(format!(
        "literature-mind-workspace-{name}-{}",
        Uuid::new_v4()
    ));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let database = initialize_database(&paths).expect("database should initialize");
    (selected, paths, database)
}

fn module_input(project_id: &str, parent_id: Option<String>, name: &str) -> ModuleInput {
    ModuleInput {
        project_id: project_id.to_string(),
        parent_id,
        name: name.to_string(),
        description: String::new(),
        color_key: "sage".to_string(),
    }
}

#[test]
fn project_module_tree_positions_and_view_persist_after_reopen() {
    let (selected, paths, mut database) = test_runtime("persistence");
    let project = create_project(
        &mut database.connection,
        &paths,
        "飞艇能源".to_string(),
        "项目说明".to_string(),
    )
    .expect("project should create");
    let root = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, None, "能源系统"),
    )
    .expect("root module should create");
    let child = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, Some(root.id.clone()), "光伏姿态"),
    )
    .expect("child module should create");
    let grandchild = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, Some(child.id.clone()), "控制参数"),
    )
    .expect("grandchild module should create");
    assert_eq!(
        list_modules(&database.connection, project.id.clone())
            .expect("modules should list")
            .len(),
        3
    );

    save_node_positions(
        &mut database.connection,
        &paths,
        project.id.clone(),
        vec![
            NodePositionInput {
                node_type: "project".to_string(),
                ref_id: project.id.clone(),
                x: 40.0,
                y: 60.0,
            },
            NodePositionInput {
                node_type: "module".to_string(),
                ref_id: grandchild.id.clone(),
                x: 420.0,
                y: -120.0,
            },
        ],
    )
    .expect("positions should save");
    save_graph_view(
        &mut database.connection,
        &paths,
        project.id.clone(),
        GraphView {
            viewport_x: 25.0,
            viewport_y: -30.0,
            zoom: 1.4,
            show_membership_edges: false,
            show_relation_labels: true,
        },
    )
    .expect("view should save");
    drop(database);

    let reopened = initialize_database(&paths).expect("database should reopen");
    let graph = workspace_service::get_project_graph(&reopened.connection, project.id.clone())
        .expect("graph should restore");
    assert_eq!(graph.nodes.len(), 4);
    assert_eq!(graph.view.zoom, 1.4);
    assert!(!graph.view.show_membership_edges);
    let restored = graph
        .nodes
        .iter()
        .find(|node| node.ref_id == grandchild.id)
        .expect("grandchild node should exist");
    assert_eq!((restored.x, restored.y), (420.0, -120.0));
    drop(reopened);
    fs::remove_dir_all(selected).expect("test workspace should clean");
}

#[test]
fn layered_view_and_last_workspace_state_persist_and_reset() {
    let (selected, paths, mut database) = test_runtime("layered-view-state");
    let project = create_project(
        &mut database.connection,
        &paths,
        "界面恢复项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let module = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, None, "恢复模块"),
    )
    .expect("module should create");
    let layer_key = format!("module:{}:{}", project.id, module.id);
    save_workspace_view_state(
        &mut database.connection,
        &paths,
        WorkspaceViewState {
            layer_key: layer_key.clone(),
            viewport_x: 186.0,
            viewport_y: -74.0,
            zoom: 1.72,
            show_membership_edges: false,
            show_relation_labels: true,
        },
    )
    .expect("layer view should save");
    save_workspace_session(
        &mut database.connection,
        &paths,
        WorkspaceSessionState {
            level: "module".to_string(),
            project_id: Some(project.id.clone()),
            module_id: Some(module.id.clone()),
            paper_id: None,
        },
    )
    .expect("session should save");
    drop(database);

    let mut reopened = initialize_database(&paths).expect("database should reopen");
    let views = list_workspace_views(&reopened.connection).expect("views should list");
    let restored_view = views
        .iter()
        .find(|view| view.layer_key == layer_key)
        .expect("module view should restore");
    assert_eq!(restored_view.zoom, 1.72);
    assert_eq!(restored_view.viewport_x, 186.0);
    let session = workspace_service::get_workspace_session(&reopened.connection)
        .expect("session should restore");
    assert_eq!(session.level, "module");
    assert_eq!(session.project_id.as_deref(), Some(project.id.as_str()));
    assert_eq!(session.module_id.as_deref(), Some(module.id.as_str()));

    reset_workspace_persistence(&mut reopened.connection, &paths)
        .expect("workspace state should reset");
    assert!(list_workspace_views(&reopened.connection)
        .expect("views should list after reset")
        .is_empty());
    assert_eq!(
        workspace_service::get_workspace_session(&reopened.connection)
            .expect("session should read after reset")
            .level,
        "universe"
    );
    drop(reopened);
    fs::remove_dir_all(selected).expect("test workspace should clean");
}

#[test]
fn prevents_cycles_and_cross_project_parents() {
    let (selected, paths, mut database) = test_runtime("cycles");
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
    let root = create_module(
        &mut database.connection,
        &paths,
        module_input(&first.id, None, "根模块"),
    )
    .expect("root should create");
    let child = create_module(
        &mut database.connection,
        &paths,
        module_input(&first.id, Some(root.id.clone()), "子模块"),
    )
    .expect("child should create");
    let other = create_module(
        &mut database.connection,
        &paths,
        module_input(&second.id, None, "其他项目模块"),
    )
    .expect("other module should create");

    assert!(move_module(
        &mut database.connection,
        &paths,
        root.id.clone(),
        Some(child.id)
    )
    .is_err());
    assert!(create_module(
        &mut database.connection,
        &paths,
        module_input(&first.id, Some(other.id), "非法跨项目")
    )
    .is_err());
    drop(database);
    fs::remove_dir_all(selected).expect("test cycles should clean");
}

#[test]
fn deleting_module_removes_subtree_and_graph_nodes() {
    let (selected, paths, mut database) = test_runtime("delete-tree");
    let project = create_project(
        &mut database.connection,
        &paths,
        "删除测试".to_string(),
        String::new(),
    )
    .expect("project should create");
    let root = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, None, "根"),
    )
    .expect("root should create");
    create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, Some(root.id.clone()), "子"),
    )
    .expect("child should create");
    delete_module(&mut database.connection, &paths, root.id).expect("module tree should delete");
    assert!(list_modules(&database.connection, project.id.clone())
        .expect("modules should list")
        .is_empty());
    let graph = workspace_service::get_project_graph(&database.connection, project.id)
        .expect("graph should load");
    assert_eq!(graph.nodes.len(), 1);
    drop(database);
    fs::remove_dir_all(selected).expect("test delete should clean");
}

#[test]
fn archives_project_without_deleting_it() {
    let (selected, paths, mut database) = test_runtime("archive");
    let project = create_project(
        &mut database.connection,
        &paths,
        "归档测试".to_string(),
        String::new(),
    )
    .expect("project should create");
    let archived = archive_project(&mut database.connection, &paths, project.id.clone())
        .expect("project should archive");
    assert_eq!(archived.status, "archived");
    assert_eq!(
        list_projects(&database.connection)
            .expect("projects should list")
            .len(),
        1
    );
    drop(database);
    fs::remove_dir_all(selected).expect("test archive should clean");
}

#[test]
fn custom_evidence_lanes_allow_unclassified_drag_and_transactional_batch_edits() {
    let (selected, paths, mut database) = test_runtime("evidence-lanes");
    let project = create_project(
        &mut database.connection,
        &paths,
        "证据板项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let source = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, None, "来源模块"),
    )
    .expect("source module should create");
    let target = create_module(
        &mut database.connection,
        &paths,
        module_input(&project.id, None, "目标模块"),
    )
    .expect("target module should create");
    database
        .connection
        .execute_batch(&format!(
            "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES ('evidence-paper-1', 'EVIDENCE1', 'journalArticle', '甲', 'now', 'now'),
                    ('evidence-paper-2', 'EVIDENCE2', 'journalArticle', '乙', 'now', 'now');
             INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
             VALUES ('{project_id}', 'evidence-paper-1', 3, 'supporting', 'now', 'now'),
                    ('{project_id}', 'evidence-paper-2', 3, 'core', 'now', 'now');
             INSERT INTO project_paper_modules(project_id, paper_id, module_id)
             VALUES ('{project_id}', 'evidence-paper-1', '{source_id}'),
                    ('{project_id}', 'evidence-paper-2', '{source_id}');
             INSERT INTO standalone_notes(id, title, content_md, project_id, module_id, created_at, updated_at)
             VALUES ('evidence-note-1', '独立证据', '', '{project_id}', '{source_id}', 'now', 'now');",
            project_id = project.id,
            source_id = source.id,
        ))
        .expect("fixture should insert");

    let empty =
        workspace_service::get_module_evidence_board(&database.connection, source.id.clone())
            .expect("new module board should load");
    assert!(empty.lanes.is_empty());
    assert!(empty.assignments.iter().all(|item| item.lane_id.is_none()));
    assert_eq!(empty.note_assignments.len(), 1);

    let board = workspace_service::create_evidence_lane(
        &mut database.connection,
        &paths,
        source.id.clone(),
        "直接证据".to_string(),
        "支持当前判断".to_string(),
    )
    .expect("lane should create");
    let lane_id = board.lanes[0].id.clone();
    let board = workspace_service::assign_evidence_items_batch(
        &mut database.connection,
        &paths,
        project.id.clone(),
        source.id.clone(),
        vec![
            EvidenceItemInput {
                item_type: "paper".to_string(),
                id: "evidence-paper-1".to_string(),
            },
            EvidenceItemInput {
                item_type: "note".to_string(),
                id: "evidence-note-1".to_string(),
            },
        ],
        Some(lane_id.clone()),
    )
    .expect("mixed evidence items should share a lane");
    assert_eq!(
        board.note_assignments[0].lane_id.as_deref(),
        Some(lane_id.as_str())
    );
    let board = workspace_service::assign_evidence_lane_batch(
        &mut database.connection,
        &paths,
        project.id.clone(),
        source.id.clone(),
        vec![
            "evidence-paper-1".to_string(),
            "evidence-paper-2".to_string(),
        ],
        Some(lane_id.clone()),
    )
    .expect("batch lane assignment should succeed");
    assert!(board
        .assignments
        .iter()
        .all(|item| item.lane_id.as_deref() == Some(lane_id.as_str())));

    workspace_service::set_paper_importance_batch(
        &mut database.connection,
        &paths,
        project.id.clone(),
        source.id.clone(),
        vec![
            "evidence-paper-1".to_string(),
            "evidence-paper-2".to_string(),
        ],
        5,
    )
    .expect("batch importance should update");
    let importance: i64 = database
        .connection
        .query_row(
            "SELECT MIN(importance) FROM project_papers WHERE project_id = ?1",
            params![project.id],
            |row| row.get(0),
        )
        .expect("importance should read");
    assert_eq!(importance, 5);

    workspace_service::move_papers_between_modules_batch(
        &mut database.connection,
        &paths,
        project.id.clone(),
        source.id.clone(),
        target.id.clone(),
        vec!["evidence-paper-2".to_string()],
    )
    .expect("paper should move between modules");
    let target_board =
        workspace_service::get_module_evidence_board(&database.connection, target.id.clone())
            .expect("target board should load");
    assert_eq!(target_board.assignments.len(), 1);
    assert!(target_board.assignments[0].lane_id.is_none());

    let board = workspace_service::delete_evidence_lane(&mut database.connection, &paths, lane_id)
        .expect("lane should delete");
    assert!(board.lanes.is_empty());
    assert_eq!(board.assignments.len(), 1);
    assert!(board.assignments[0].lane_id.is_none());

    workspace_service::remove_papers_from_module_batch(
        &mut database.connection,
        &paths,
        project.id,
        source.id.clone(),
        vec!["evidence-paper-1".to_string()],
    )
    .expect("paper should leave module but stay in project");
    assert!(
        workspace_service::get_module_evidence_board(&database.connection, source.id)
            .expect("source board should reload")
            .assignments
            .is_empty()
    );

    drop(database);
    fs::remove_dir_all(selected).expect("evidence lane test should clean");
}

#[test]
fn evidence_context_move_and_permanent_delete_are_transactional() {
    let (selected, paths, mut database) = test_runtime("evidence-context-actions");
    let source_project = create_project(
        &mut database.connection,
        &paths,
        "来源项目".to_string(),
        String::new(),
    )
    .expect("source project should create");
    let target_project = create_project(
        &mut database.connection,
        &paths,
        "目标项目".to_string(),
        String::new(),
    )
    .expect("target project should create");
    let source_module = create_module(
        &mut database.connection,
        &paths,
        module_input(&source_project.id, None, "来源模块"),
    )
    .expect("source module should create");
    let target_module = create_module(
        &mut database.connection,
        &paths,
        module_input(&target_project.id, None, "目标模块"),
    )
    .expect("target module should create");
    database.connection.execute_batch(&format!(
        "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
         VALUES ('context-paper', 'CONTEXTPAPER', 'journalArticle', '待移动文献', 'now', 'now');
         INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES ('{source_project}', 'context-paper', 4, 'supporting', 'now', 'now');
         INSERT INTO project_paper_modules(project_id, paper_id, module_id)
         VALUES ('{source_project}', 'context-paper', '{source_module}');
         INSERT INTO project_paper_tags(project_id, paper_id, tag, created_at)
         VALUES ('{source_project}', 'context-paper', '方法', 'now');
         INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
         VALUES ('{source_project}', 'paper', 'context-paper', 1, 2, 'now');
         INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
         VALUES ('context-note', 'context-paper', '论文笔记', '', 'now', 'now');
         INSERT INTO knowledge_entries(id, paper_id, entry_type, title, content_md, created_at, updated_at)
         VALUES ('context-knowledge', 'context-paper', 'conclusion', '结论', '内容', 'now', 'now');
         INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
         VALUES ('{source_project}', 'knowledge', 'context-knowledge', 3, 4, 'now');",
        source_project = source_project.id,
        source_module = source_module.id,
    )).expect("context action fixture should insert");

    workspace_service::move_evidence_paper(
        &mut database.connection,
        &paths,
        source_project.id.clone(),
        source_module.id,
        "context-paper".to_string(),
        target_project.id.clone(),
        target_module.id.clone(),
    )
    .expect("cross-project move should succeed");
    let source_membership: i64 = database.connection.query_row(
        "SELECT COUNT(*) FROM project_papers WHERE project_id = ?1 AND paper_id = 'context-paper'",
        params![source_project.id],
        |row| row.get(0),
    ).expect("source membership should count");
    assert_eq!(source_membership, 0);
    let moved_board =
        workspace_service::get_module_evidence_board(&database.connection, target_module.id)
            .expect("target board should load");
    assert_eq!(moved_board.assignments.len(), 1);
    assert!(moved_board.assignments[0].lane_id.is_none());
    let copied_tag: String = database.connection.query_row(
        "SELECT tag FROM project_paper_tags WHERE project_id = ?1 AND paper_id = 'context-paper'",
        params![target_project.id],
        |row| row.get(0),
    ).expect("project tag should copy");
    assert_eq!(copied_tag, "方法");

    let impact = workspace_service::get_paper_deletion_impact(
        &database.connection,
        "context-paper".to_string(),
    )
    .expect("delete impact should load");
    assert_eq!(impact.project_count, 1);
    assert_eq!(impact.module_count, 1);
    assert_eq!(impact.note_count, 1);
    assert_eq!(impact.knowledge_count, 1);
    workspace_service::delete_paper_permanently(
        &mut database.connection,
        &paths,
        "context-paper".to_string(),
    )
    .expect("paper should delete permanently");
    let paper_exists: bool = database
        .connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM papers WHERE id = 'context-paper')",
            [],
            |row| row.get(0),
        )
        .expect("paper existence should read");
    assert!(!paper_exists);

    drop(database);
    fs::remove_dir_all(selected).expect("context action test should clean");
}

#[test]
fn thousand_node_two_thousand_edge_graph_loads_and_batch_saves_within_budget() {
    let (selected, paths, mut database) = test_runtime("large-graph");
    let project = create_project(
        &mut database.connection,
        &paths,
        "千节点项目".to_string(),
        String::new(),
    )
    .expect("project should create");
    let transaction = database
        .connection
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .expect("fixture transaction should start");
    {
        let mut paper = transaction.prepare_cached(
            "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES (?1, ?2, 'journalArticle', ?3, 'now', 'now')"
        ).expect("paper statement should prepare");
        let mut membership = transaction.prepare_cached(
            "INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
             VALUES (?1, ?2, 3, 'supporting', 'now', 'now')"
        ).expect("membership statement should prepare");
        let mut node = transaction
            .prepare_cached(
                "INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
             VALUES (?1, 'paper', ?2, ?3, ?4, 'now')",
            )
            .expect("node statement should prepare");
        for index in 0..1000 {
            let paper_id = format!("perf-paper-{index:04}");
            paper
                .execute(params![
                    paper_id,
                    format!("P{index:07}"),
                    format!("性能文献 {index}")
                ])
                .expect("paper should insert");
            membership
                .execute(params![project.id, paper_id])
                .expect("membership should insert");
            node.execute(params![
                project.id,
                paper_id,
                (index % 40) as f64 * 80.0,
                (index / 40) as f64 * 80.0
            ])
            .expect("node should insert");
        }
        let mut relation = transaction
            .prepare_cached(
                "INSERT INTO paper_relations(
               id, relation_class, relation_type, source_paper_id, target_paper_id,
               created_at, updated_at
             ) VALUES (?1, 'intellectual', 'supports', ?2, ?3, 'now', 'now')",
            )
            .expect("relation statement should prepare");
        for index in 0..1000 {
            relation
                .execute(params![
                    format!("perf-relation-{index:04}"),
                    format!("perf-paper-{index:04}"),
                    format!("perf-paper-{:04}", (index + 1) % 1000),
                ])
                .expect("relation should insert");
        }
    }
    transaction.commit().expect("fixture should commit");

    let load_started = Instant::now();
    let graph = workspace_service::get_project_graph(&database.connection, project.id.clone())
        .expect("large graph should load");
    let load_elapsed = load_started.elapsed();
    assert_eq!(graph.nodes.len(), 1001);
    assert_eq!(graph.edges.len(), 2000);
    assert!(
        load_elapsed < Duration::from_millis(1500),
        "graph load took {load_elapsed:?}"
    );

    let positions = (0..1000)
        .map(|index| NodePositionInput {
            node_type: "paper".to_string(),
            ref_id: format!("perf-paper-{index:04}"),
            x: index as f64,
            y: index as f64 / 2.0,
        })
        .collect();
    let save_started = Instant::now();
    let saved = save_node_positions(&mut database.connection, &paths, project.id, positions)
        .expect("batch positions should save");
    let save_elapsed = save_started.elapsed();
    assert_eq!(saved.nodes.len(), 1001);
    assert!(
        save_elapsed < Duration::from_millis(1500),
        "batch save and reload took {save_elapsed:?}"
    );
    eprintln!(
        "1000-node/2000-edge graph load={load_elapsed:?}, batch-save-and-reload={save_elapsed:?}"
    );

    drop(database);
    fs::remove_dir_all(selected).expect("large graph test should clean");
}
