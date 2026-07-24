use std::fs;

use rusqlite::params;
use uuid::Uuid;

use crate::data_root::DataPaths;
use crate::db::initialize_database;
use crate::models::relation::RelationInput;

use super::relation_service::{
    add_related_paper_to_project, create_relation, delete_relation, get_expanded_project_graph,
    list_relations,
};
use super::workspace_service::{create_project, get_project_graph};

#[test]
fn relations_enforce_scope_duplicates_external_nodes_and_safe_delete() {
    let selected =
        std::env::temp_dir().join(format!("literature-mind-relations-{}", Uuid::new_v4()));
    let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
    paths.ensure_layout().expect("layout should create");
    let mut database = initialize_database(&paths).expect("database should initialize");
    let first_project = create_project(
        &mut database.connection,
        &paths,
        "项目一".to_string(),
        String::new(),
    )
    .expect("first project should create");
    let second_project = create_project(
        &mut database.connection,
        &paths,
        "项目二".to_string(),
        String::new(),
    )
    .expect("second project should create");
    let now = "2026-07-15T00:00:00Z";
    for (id, key, title) in [
        ("paper-a", "RELATEA1", "文献甲"),
        ("paper-b", "RELATEB1", "文献乙"),
        ("paper-c", "RELATEC1", "外部文献丙"),
    ] {
        database.connection.execute(
            "INSERT INTO papers(id, zotero_item_key, item_type, title, imported_at, refreshed_at)
             VALUES (?1, ?2, 'journalArticle', ?3, ?4, ?4)",
            params![id, key, title, now],
        ).expect("paper should insert");
    }
    for project_id in [&first_project.id, &second_project.id] {
        for paper_id in ["paper-a", "paper-b"] {
            database.connection.execute(
                "INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
                 VALUES (?1, ?2, 3, 'supporting', ?3, ?3)",
                params![project_id, paper_id, now],
            ).expect("membership should insert");
            database
                .connection
                .execute(
                    "INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
                 VALUES (?1, 'paper', ?2, 0, 0, ?3)",
                    params![project_id, paper_id, now],
                )
                .expect("graph node should insert");
        }
    }

    let external = create_relation(
        &mut database.connection,
        &paths,
        relation_input(None, "intellectual", "supports", "paper-a", "paper-c"),
    )
    .expect("global external relation should create");
    let duplicate = create_relation(
        &mut database.connection,
        &paths,
        relation_input(None, "intellectual", "supports", "paper-a", "paper-c"),
    );
    assert!(duplicate.is_err(), "duplicate relation must be rejected");

    let scoped = create_relation(
        &mut database.connection,
        &paths,
        relation_input(
            Some(first_project.id.clone()),
            "project",
            "provides_validation",
            "paper-a",
            "paper-b",
        ),
    )
    .expect("project relation should create");
    let first_graph = get_project_graph(&database.connection, first_project.id.clone())
        .expect("first graph should load");
    assert!(first_graph
        .edges
        .iter()
        .any(|edge| edge.id == format!("relation:{}", scoped.id)));
    assert!(!first_graph
        .edges
        .iter()
        .any(|edge| edge.id == format!("relation:{}", external.id)));
    let second_graph = get_project_graph(&database.connection, second_project.id.clone())
        .expect("second graph should load");
    assert!(!second_graph
        .edges
        .iter()
        .any(|edge| edge.id == format!("relation:{}", scoped.id)));

    let expanded = get_expanded_project_graph(&database.connection, first_project.id.clone())
        .expect("expanded graph should load");
    assert!(expanded
        .nodes
        .iter()
        .any(|node| node.node_type == "external_paper" && node.ref_id == "paper-c"));
    assert!(expanded
        .edges
        .iter()
        .any(|edge| edge.id == format!("relation:{}", external.id)));
    let external_membership: i64 = database
        .connection
        .query_row(
            "SELECT COUNT(*) FROM project_papers WHERE project_id = ?1 AND paper_id = 'paper-c'",
            params![first_project.id],
            |row| row.get(0),
        )
        .expect("membership count should read");
    assert_eq!(
        external_membership, 0,
        "expansion must not add project membership"
    );

    let joined = add_related_paper_to_project(
        &mut database.connection,
        &paths,
        first_project.id.clone(),
        "paper-c".to_string(),
        Vec::new(),
    )
    .expect("explicit add should succeed");
    assert!(joined
        .nodes
        .iter()
        .any(|node| node.node_type == "paper" && node.ref_id == "paper-c"));

    delete_relation(&mut database.connection, &paths, external.id).expect("relation should delete");
    assert_eq!(
        list_relations(
            &database.connection,
            "paper-a".to_string(),
            Some(first_project.id.clone()),
        )
        .expect("relations should list")
        .len(),
        1
    );
    let paper_count: i64 = database
        .connection
        .query_row("SELECT COUNT(*) FROM papers", [], |row| row.get(0))
        .expect("papers should count");
    assert_eq!(paper_count, 3, "deleting a relation must not delete papers");

    drop(database);
    fs::remove_dir_all(selected).expect("test directory should clean");
}

fn relation_input(
    scope_project_id: Option<String>,
    relation_class: &str,
    relation_type: &str,
    source_paper_id: &str,
    target_paper_id: &str,
) -> RelationInput {
    RelationInput {
        scope_project_id,
        relation_class: relation_class.to_string(),
        relation_type: relation_type.to_string(),
        source_paper_id: source_paper_id.to_string(),
        target_paper_id: target_paper_id.to_string(),
        description_md: "人工创建的关系".to_string(),
        evidence_location: "Figure 2".to_string(),
        custom_label: String::new(),
    }
}
