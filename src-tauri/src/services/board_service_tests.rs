use std::fs;

use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::{initialize_database, DatabaseRuntime};
use crate::models::board::{
    BoardViewportInput, CreateResearchBoardEdgeInput, CreateResearchBoardInput,
    CreateResearchBoardItemInput, DeliverResearchBoardSourceInput, FreezeResearchBoardSourceInput,
    ImportResearchAssetInput, UpdateResearchBoardInput, UpdateResearchBoardItemInput,
    UpdateResearchBoardSourceInput,
};

use super::board_service::{
    create_board, create_edge, create_item, delete_board, deliver_source, freeze_source,
    get_asset_bytes, get_board, import_asset, list_boards, list_source_options, save_viewport,
    update_board, update_item, update_source_display,
};

fn runtime() -> (std::path::PathBuf, DataPaths, DatabaseRuntime) {
    let selected = std::env::temp_dir().join(format!("literature-mind-board-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("test root should validate");
    paths.ensure_layout().expect("test layout should create");
    let database = initialize_database(&paths).expect("database should initialize");
    database.connection.execute_batch(
        "INSERT INTO projects(id, name, created_at, updated_at)
         VALUES ('project-board', 'Board project', 'now', 'now');
         INSERT INTO modules(id, project_id, name, created_at, updated_at)
         VALUES ('module-board', 'project-board', 'Board module', 'now', 'now');
         INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
         VALUES ('paper-board', 'BOARDPAPER', 'journalArticle', 'Board paper', 'now', 'now');
         INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
         VALUES ('project-board', 'paper-board', 4, 'core', 'now', 'now');",
    ).expect("seed should insert");
    (selected, paths, database)
}

#[test]
fn research_board_templates_layout_edges_assets_and_viewport_persist() {
    let (selected, paths, mut database) = runtime();
    let board = create_board(
        &mut database.connection,
        &paths,
        CreateResearchBoardInput {
            project_id: "project-board".to_string(),
            module_id: Some("module-board".to_string()),
            name: "论证研究板".to_string(),
            description: "初版测试".to_string(),
            template_type: "claim_evidence".to_string(),
        },
    )
    .expect("board should create");
    assert_eq!(board.items.len(), 5);

    let paper = create_item(
        &mut database.connection,
        &paths,
        CreateResearchBoardItemInput {
            board_id: board.id.clone(),
            item_type: "paper".to_string(),
            ref_id: Some("paper-board".to_string()),
            asset_id: None,
            resource_kind: String::new(),
            resource_uri: String::new(),
            title: "Board paper".to_string(),
            body_md: "evidence".to_string(),
            x: 180.0,
            y: 460.0,
            width: 280.0,
            height: 160.0,
            parent_item_id: None,
            layout_mode: "free".to_string(),
            dock_order: 0,
        },
    )
    .expect("paper item should create");
    let text = create_item(
        &mut database.connection,
        &paths,
        CreateResearchBoardItemInput {
            board_id: board.id.clone(),
            item_type: "text".to_string(),
            ref_id: None,
            asset_id: None,
            resource_kind: String::new(),
            resource_uri: String::new(),
            title: "临时推论".to_string(),
            body_md: "需要验证".to_string(),
            x: 840.0,
            y: 460.0,
            width: 260.0,
            height: 140.0,
            parent_item_id: None,
            layout_mode: "free".to_string(),
            dock_order: 0,
        },
    )
    .expect("text item should create");
    create_edge(
        &mut database.connection,
        &paths,
        CreateResearchBoardEdgeInput {
            board_id: board.id.clone(),
            source_item_id: paper.id.clone(),
            target_item_id: text.id.clone(),
            relation_type: "supports".to_string(),
            label: "支持".to_string(),
        },
    )
    .expect("edge should create");
    let moved = update_item(
        &mut database.connection,
        &paths,
        UpdateResearchBoardItemInput {
            id: text.id.clone(),
            title: text.title.clone(),
            body_md: text.body_md.clone(),
            x: 940.0,
            y: 520.0,
            width: text.width,
            height: text.height,
            z_index: 20,
            parent_item_id: text.parent_item_id.clone(),
            layout_mode: text.layout_mode.clone(),
            dock_order: text.dock_order,
        },
    )
    .expect("item should move");
    assert_eq!((moved.x, moved.y), (940.0, 520.0));

    let mut png = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];
    png.extend_from_slice(&[0, 0, 0, 13, b'I', b'H', b'D', b'R']);
    png.extend_from_slice(&32_u32.to_be_bytes());
    png.extend_from_slice(&24_u32.to_be_bytes());
    let asset = import_asset(
        &mut database.connection,
        &paths,
        ImportResearchAssetInput {
            original_name: "figure.png".to_string(),
            mime_type: "image/png".to_string(),
            bytes: png.clone(),
        },
    )
    .expect("asset should import");
    assert_eq!((asset.width, asset.height), (32, 24));
    assert_eq!(
        get_asset_bytes(&database.connection, &paths, asset.id.clone()).expect("asset should read"),
        png
    );
    create_item(
        &mut database.connection,
        &paths,
        CreateResearchBoardItemInput {
            board_id: board.id.clone(),
            item_type: "image".to_string(),
            ref_id: None,
            asset_id: Some(asset.id),
            resource_kind: String::new(),
            resource_uri: String::new(),
            title: "实验图".to_string(),
            body_md: "局部图片".to_string(),
            x: 500.0,
            y: 850.0,
            width: 360.0,
            height: 260.0,
            parent_item_id: None,
            layout_mode: "free".to_string(),
            dock_order: 0,
        },
    )
    .expect("image item should create");
    save_viewport(
        &mut database.connection,
        &paths,
        BoardViewportInput {
            board_id: board.id.clone(),
            pan_x: 125.0,
            pan_y: -70.0,
            zoom: 1.35,
        },
    )
    .expect("viewport should save");
    database
        .connection
        .execute_batch(
            "INSERT INTO projects(id, name, created_at, updated_at)
             VALUES ('project-other', 'Other project', 'now', 'now');
             INSERT INTO modules(id, project_id, name, created_at, updated_at)
             VALUES ('module-other', 'project-other', 'Other module', 'now', 'now');",
        )
        .expect("second project should seed");
    assert!(update_board(
        &mut database.connection,
        &paths,
        UpdateResearchBoardInput {
            id: board.id.clone(),
            module_id: Some("module-other".to_string()),
            name: "错误范围".to_string(),
            description: String::new(),
        },
    )
    .is_err());
    let renamed = update_board(
        &mut database.connection,
        &paths,
        UpdateResearchBoardInput {
            id: board.id.clone(),
            module_id: None,
            name: "重命名后的研究板".to_string(),
            description: "新的研究说明".to_string(),
        },
    )
    .expect("board settings should update");
    assert_eq!(renamed.name, "重命名后的研究板");
    assert_eq!(renamed.description, "新的研究说明");
    assert_eq!(renamed.module_id, None);

    drop(database);
    let mut reopened = initialize_database(&paths).expect("database should reopen");
    let saved = get_board(&reopened.connection, board.id.clone()).expect("board should reload");
    assert_eq!(saved.name, "重命名后的研究板");
    assert_eq!(saved.description, "新的研究说明");
    assert_eq!(saved.module_id, None);
    assert_eq!(saved.edges.len(), 1);
    assert_eq!(saved.items.len(), 8);
    assert_eq!((saved.pan_x, saved.pan_y, saved.zoom), (125.0, -70.0, 1.35));
    assert_eq!(
        list_boards(&reopened.connection, "project-board".to_string()).expect("boards should list")
            [0]
        .item_count,
        8
    );
    delete_board(&mut reopened.connection, &paths, board.id).expect("board should delete");
    assert!(
        list_boards(&reopened.connection, "project-board".to_string())
            .expect("boards should list after deletion")
            .is_empty()
    );
    let remaining_items: i64 = reopened
        .connection
        .query_row("SELECT COUNT(*) FROM research_board_items", [], |row| {
            row.get(0)
        })
        .expect("items should count");
    let remaining_edges: i64 = reopened
        .connection
        .query_row("SELECT COUNT(*) FROM research_board_edges", [], |row| {
            row.get(0)
        })
        .expect("edges should count");
    let remaining_assets: i64 = reopened
        .connection
        .query_row("SELECT COUNT(*) FROM research_assets", [], |row| row.get(0))
        .expect("assets should count");
    let remaining_papers: i64 = reopened
        .connection
        .query_row("SELECT COUNT(*) FROM papers", [], |row| row.get(0))
        .expect("papers should count");
    assert_eq!((remaining_items, remaining_edges), (0, 0));
    assert_eq!((remaining_assets, remaining_papers), (1, 1));
    drop(reopened);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn research_board_sources_follow_freeze_attach_and_survive_missing_origins() {
    let (selected, paths, mut database) = runtime();
    database
        .connection
        .execute_batch(
            "INSERT INTO knowledge_entries(
               id, paper_id, entry_type, title, content_md, sort_order, created_at, updated_at
             ) VALUES (
               'entry-board', 'paper-board', 'conclusion', '初始结论', '初始正文', 0, 'now', 'now'
             );
             INSERT INTO notes(
               id, paper_id, parent_note_id, title, content_md, sort_order, created_at, updated_at
             ) VALUES (
               'paper-note-board', 'paper-board', NULL, '实验笔记', '笔记正文', 0, 'now', 'now'
             );",
        )
        .expect("source content should seed");
    let board = create_board(
        &mut database.connection,
        &paths,
        CreateResearchBoardInput {
            project_id: "project-board".to_string(),
            module_id: None,
            name: "内容研究板".to_string(),
            description: String::new(),
            template_type: "blank".to_string(),
        },
    )
    .expect("board should create");
    let paper_item = create_item(
        &mut database.connection,
        &paths,
        CreateResearchBoardItemInput {
            board_id: board.id.clone(),
            item_type: "paper".to_string(),
            ref_id: Some("paper-board".to_string()),
            asset_id: None,
            resource_kind: String::new(),
            resource_uri: String::new(),
            title: "Board paper".to_string(),
            body_md: String::new(),
            x: 80.0,
            y: 80.0,
            width: 300.0,
            height: 180.0,
            parent_item_id: None,
            layout_mode: "free".to_string(),
            dock_order: 0,
        },
    )
    .expect("paper card should create");
    assert_eq!(
        list_source_options(&database.connection, "paper-board".to_string())
            .expect("options should list")
            .len(),
        2
    );

    let delivered = deliver_source(
        &mut database.connection,
        &paths,
        DeliverResearchBoardSourceInput {
            board_id: board.id.clone(),
            paper_id: "paper-board".to_string(),
            source_type: "knowledge".to_string(),
            source_id: "entry-board".to_string(),
            target_item_id: None,
            x: 520.0,
            y: 120.0,
        },
    )
    .expect("knowledge should deliver");
    let source_card = delivered
        .items
        .iter()
        .find(|item| !item.sources.is_empty())
        .expect("docked source card should exist");
    assert_eq!(
        source_card.parent_item_id.as_deref(),
        Some(paper_item.id.as_str())
    );
    assert_eq!(source_card.layout_mode, "docked");
    assert_eq!(source_card.sources[0].source_kind, "conclusion");
    assert_eq!(source_card.sources[0].title, "初始结论");
    let source_id = source_card.sources[0].id.clone();

    let attached = deliver_source(
        &mut database.connection,
        &paths,
        DeliverResearchBoardSourceInput {
            board_id: board.id.clone(),
            paper_id: "paper-board".to_string(),
            source_type: "paper_note".to_string(),
            source_id: "paper-note-board".to_string(),
            target_item_id: Some(paper_item.id.clone()),
            x: 0.0,
            y: 0.0,
        },
    )
    .expect("paper note should attach");
    let note_card = attached
        .items
        .iter()
        .find(|item| {
            item.sources
                .iter()
                .any(|source| source.source_id == "paper-note-board")
        })
        .expect("paper note should become a child card");
    assert_eq!(
        note_card.parent_item_id.as_deref(),
        Some(paper_item.id.as_str())
    );
    assert_eq!(note_card.layout_mode, "docked");
    assert_eq!(note_card.sources[0].source_kind, "paper_note");
    assert!(deliver_source(
        &mut database.connection,
        &paths,
        DeliverResearchBoardSourceInput {
            board_id: board.id.clone(),
            paper_id: "paper-board".to_string(),
            source_type: "knowledge".to_string(),
            source_id: "entry-board".to_string(),
            target_item_id: Some(paper_item.id),
            x: 0.0,
            y: 0.0,
        },
    )
    .is_err());

    database
        .connection
        .execute(
            "UPDATE knowledge_entries SET title = '跟随后的结论', content_md = '跟随正文'
             WHERE id = 'entry-board'",
            [],
        )
        .expect("live source should update");
    let following = get_board(&database.connection, board.id.clone()).expect("board should load");
    let following_source = following
        .items
        .iter()
        .flat_map(|item| &item.sources)
        .find(|source| source.id == source_id)
        .expect("source should remain");
    assert_eq!(following_source.title, "跟随后的结论");

    freeze_source(
        &mut database.connection,
        &paths,
        FreezeResearchBoardSourceInput {
            id: source_id.clone(),
            is_frozen: true,
        },
    )
    .expect("source should freeze");
    database
        .connection
        .execute(
            "UPDATE knowledge_entries SET title = '冻结后修改' WHERE id = 'entry-board'",
            [],
        )
        .expect("origin should update");
    let frozen = get_board(&database.connection, board.id.clone()).expect("board should reload");
    let frozen_source = frozen
        .items
        .iter()
        .flat_map(|item| &item.sources)
        .find(|source| source.id == source_id)
        .expect("frozen source should remain");
    assert!(frozen_source.is_frozen);
    assert_eq!(frozen_source.title, "跟随后的结论");

    database
        .connection
        .execute("DELETE FROM knowledge_entries WHERE id = 'entry-board'", [])
        .expect("origin should delete");
    let missing =
        get_board(&database.connection, board.id).expect("board should survive source deletion");
    let missing_source = missing
        .items
        .iter()
        .flat_map(|item| &item.sources)
        .find(|source| source.id == source_id)
        .expect("missing source record should remain");
    assert!(missing_source.is_missing);
    assert_eq!(missing_source.title, "跟随后的结论");

    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn project_root_paper_duplicates_are_friendly_and_resources_round_trip() {
    let (selected, paths, mut database) = runtime();
    let board = create_board(
        &mut database.connection,
        &paths,
        CreateResearchBoardInput {
            project_id: "project-board".to_string(),
            module_id: None,
            name: "项目根研究板".to_string(),
            description: String::new(),
            template_type: "blank".to_string(),
        },
    )
    .expect("project-root board should create");
    let paper_input = CreateResearchBoardItemInput {
        board_id: board.id.clone(),
        item_type: "paper".to_string(),
        ref_id: Some("paper-board".to_string()),
        asset_id: None,
        resource_kind: String::new(),
        resource_uri: String::new(),
        title: String::new(),
        body_md: String::new(),
        x: 80.0,
        y: 80.0,
        width: 300.0,
        height: 180.0,
        parent_item_id: None,
        layout_mode: "free".to_string(),
        dock_order: 0,
    };
    create_item(&mut database.connection, &paths, paper_input.clone())
        .expect("project-root paper should create");
    let duplicate = create_item(&mut database.connection, &paths, paper_input)
        .expect_err("duplicate paper should be rejected before SQLite");
    assert!(duplicate.to_string().contains("已在当前研究板中"));

    let link = create_item(
        &mut database.connection,
        &paths,
        CreateResearchBoardItemInput {
            board_id: board.id,
            item_type: "text".to_string(),
            ref_id: None,
            asset_id: None,
            resource_kind: "link".to_string(),
            resource_uri: "https://example.com/paper".to_string(),
            title: "参考网页".to_string(),
            body_md: String::new(),
            x: 420.0,
            y: 80.0,
            width: 300.0,
            height: 140.0,
            parent_item_id: None,
            layout_mode: "free".to_string(),
            dock_order: 0,
        },
    )
    .expect("link resource should create");
    assert_eq!(link.resource_kind, "link");
    assert_eq!(link.resource_uri, "https://example.com/paper");

    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}

#[test]
fn research_board_source_display_can_be_customized_without_mutating_origin() {
    let (selected, paths, mut database) = runtime();
    database.connection.execute_batch(
        "INSERT INTO knowledge_entries(
           id, paper_id, entry_type, title, content_md, sort_order, created_at, updated_at
         ) VALUES ('entry-display', 'paper-board', 'conclusion', '原条目标题', '原条目正文', 0, 'now', 'now');",
    ).expect("source should seed");
    let board = create_board(
        &mut database.connection,
        &paths,
        CreateResearchBoardInput {
            project_id: "project-board".to_string(),
            module_id: None,
            name: "展示片段研究板".to_string(),
            description: String::new(),
            template_type: "blank".to_string(),
        },
    )
    .expect("board should create");
    let delivered = deliver_source(
        &mut database.connection,
        &paths,
        DeliverResearchBoardSourceInput {
            board_id: board.id,
            paper_id: "paper-board".to_string(),
            source_type: "knowledge".to_string(),
            source_id: "entry-display".to_string(),
            target_item_id: None,
            x: 80.0,
            y: 80.0,
        },
    )
    .expect("source should deliver");
    let source = delivered
        .items
        .iter()
        .flat_map(|item| &item.sources)
        .next()
        .expect("source should exist");
    let updated = update_source_display(
        &mut database.connection,
        &paths,
        UpdateResearchBoardSourceInput {
            id: source.id.clone(),
            title: "板内标题".to_string(),
            body_md: "只展示这一点".to_string(),
            sort_order: 3,
            is_frozen: true,
        },
    )
    .expect("display should update");
    assert_eq!(updated.title, "板内标题");
    assert_eq!(updated.body_md, "只展示这一点");
    assert!(updated.is_frozen);
    let origin: (String, String) = database
        .connection
        .query_row(
            "SELECT title, content_md FROM knowledge_entries WHERE id = 'entry-display'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .expect("origin should load");
    assert_eq!(origin, ("原条目标题".to_string(), "原条目正文".to_string()));

    drop(database);
    fs::remove_dir_all(selected).expect("test root should clean");
}
