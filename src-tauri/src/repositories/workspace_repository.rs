use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::workspace::{
    EvidenceAssignment, EvidenceLane, GraphEdge, GraphNode, GraphView, Module, ModuleEvidenceBoard,
    NodePositionInput, NoteEvidenceAssignment, PaperDeletionImpact, Project, ProjectGraph,
};
use crate::repositories::relation_repository;
use crate::zotero::parser::translated_title_from_extra;

pub fn list_projects(connection: &Connection) -> Result<Vec<Project>, AppError> {
    let mut statement = connection.prepare(
        "SELECT
            p.id, p.name, p.description, p.status, p.sort_order,
            p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM modules m WHERE m.project_id = p.id),
            (SELECT COUNT(*) FROM project_papers pp WHERE pp.project_id = p.id)
         FROM projects p
         ORDER BY CASE p.status WHEN 'active' THEN 0 ELSE 1 END,
                  p.sort_order, p.created_at",
    )?;
    let rows = statement.query_map([], project_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn get_project(connection: &Connection, id: &str) -> Result<Project, AppError> {
    connection
        .query_row(
            "SELECT
                p.id, p.name, p.description, p.status, p.sort_order,
                p.created_at, p.updated_at,
                (SELECT COUNT(*) FROM modules m WHERE m.project_id = p.id),
                (SELECT COUNT(*) FROM project_papers pp WHERE pp.project_id = p.id)
             FROM projects p WHERE p.id = ?1",
            params![id],
            project_from_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("项目 {id}")))
}

fn project_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
    Ok(Project {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        status: row.get(3)?,
        sort_order: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
        module_count: row.get(7)?,
        paper_count: row.get(8)?,
    })
}

pub fn list_modules(connection: &Connection, project_id: &str) -> Result<Vec<Module>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, project_id, parent_id, name, description, color_key,
                sort_order, created_at, updated_at
         FROM modules
         WHERE project_id = ?1
         ORDER BY sort_order, created_at",
    )?;
    let rows = statement.query_map(params![project_id], |row| {
        Ok(Module {
            id: row.get(0)?,
            project_id: row.get(1)?,
            parent_id: row.get(2)?,
            name: row.get(3)?,
            description: row.get(4)?,
            color_key: row.get(5)?,
            sort_order: row.get(6)?,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn module_project_id(connection: &Connection, module_id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT project_id FROM modules WHERE id = ?1",
            params![module_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("模块 {module_id}")))
}

pub fn parent_would_create_cycle(
    connection: &Connection,
    module_id: &str,
    parent_id: &str,
) -> Result<bool, AppError> {
    connection
        .query_row(
            "WITH RECURSIVE descendants(id) AS (
                SELECT id FROM modules WHERE parent_id = ?1
                UNION ALL
                SELECT m.id FROM modules m
                JOIN descendants d ON m.parent_id = d.id
             )
             SELECT EXISTS(SELECT 1 FROM descendants WHERE id = ?2)",
            params![module_id, parent_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn get_project_graph(
    connection: &Connection,
    project_id: &str,
) -> Result<ProjectGraph, AppError> {
    get_project(connection, project_id)?;
    let mut statement = connection.prepare(
        "SELECT
            'project', p.id, p.name, NULL,
            COALESCE(g.x, 0), COALESCE(g.y, 0),
            COALESCE(g.pinned, 1), COALESCE(g.collapsed, 0), COALESCE(g.hidden, 0),
            NULL, NULL, '', '', NULL, 0, 0, '', '', ''
         FROM projects p
         LEFT JOIN graph_nodes g
           ON g.project_id = p.id AND g.node_type = 'project' AND g.node_ref_id = p.id
         WHERE p.id = ?1
         UNION ALL
         SELECT
            'module', m.id, m.name, COALESCE(m.parent_id, m.project_id),
            COALESCE(g.x, 0), COALESCE(g.y, 0),
            COALESCE(g.pinned, 0), COALESCE(g.collapsed, 0), COALESCE(g.hidden, 0),
            NULL, NULL, m.color_key, '', NULL, 0, 0, '', '', ''
         FROM modules m
         LEFT JOIN graph_nodes g
           ON g.project_id = m.project_id AND g.node_type = 'module'
          AND g.node_ref_id = m.id
         WHERE m.project_id = ?1
         UNION ALL
         SELECT
            'paper', p.id,
            TRIM(
              CASE WHEN p.creators_display = '' THEN ''
                   ELSE SUBSTR(p.creators_display, 1, INSTR(p.creators_display || ',', ',') - 1)
              END || CASE WHEN p.year IS NULL THEN '' ELSE ' ' || p.year END
            ) || CHAR(10) || COALESCE(NULLIF(p.short_title, ''), p.title),
            pp.project_id,
            COALESCE(g.x, 0), COALESCE(g.y, 0),
            COALESCE(g.pinned, 0), COALESCE(g.collapsed, 0), COALESCE(g.hidden, 0),
            pp.importance, p.reading_level,
            COALESCE((
              SELECT GROUP_CONCAT(DISTINCT m.color_key)
              FROM project_paper_modules ppm
              JOIN modules m ON m.id = ppm.module_id
              WHERE ppm.project_id = pp.project_id AND ppm.paper_id = pp.paper_id
            ), ''),
            COALESCE((
              SELECT GROUP_CONCAT(ppm.module_id)
              FROM project_paper_modules ppm
              WHERE ppm.project_id = pp.project_id AND ppm.paper_id = pp.paper_id
            ), ''),
            p.source_state,
            EXISTS(SELECT 1 FROM attachments a
                   WHERE a.paper_id = p.id AND a.content_type = 'application/pdf'),
            (SELECT COUNT(*) FROM project_papers all_pp WHERE all_pp.paper_id = p.id) > 1,
            pp.project_role, p.title, p.extra_raw
         FROM project_papers pp
         JOIN papers p ON p.id = pp.paper_id
         LEFT JOIN graph_nodes g
           ON g.project_id = pp.project_id AND g.node_type = 'paper'
          AND g.node_ref_id = pp.paper_id
         WHERE pp.project_id = ?1
         UNION ALL
         SELECT
            'knowledge', ke.id,
            UPPER(REPLACE(ke.entry_type, '_', ' ')) || CHAR(10) ||
              COALESCE(NULLIF(ke.title, ''), SUBSTR(ke.content_md, 1, 48)),
            ke.paper_id,
            COALESCE(g.x, 0), COALESCE(g.y, 0),
            COALESCE(g.pinned, 0), COALESCE(g.collapsed, 0), COALESCE(g.hidden, 0),
            NULL, NULL, '', '', NULL, 0, 0, '', '', ''
         FROM knowledge_entries ke
         JOIN project_papers pp ON pp.paper_id = ke.paper_id
         LEFT JOIN graph_nodes g
           ON g.project_id = pp.project_id AND g.node_type = 'knowledge'
          AND g.node_ref_id = ke.id
         WHERE pp.project_id = ?1 AND ke.is_promoted = 1
         ORDER BY 1 DESC, 2",
    )?;
    let nodes = statement
        .query_map(params![project_id], |row| {
            let title: String = row.get(17)?;
            let extra_raw: String = row.get(18)?;
            Ok(GraphNode {
                node_type: row.get(0)?,
                ref_id: row.get(1)?,
                label: row.get(2)?,
                title,
                translated_title: translated_title_from_extra(&extra_raw),
                parent_ref_id: row.get(3)?,
                x: row.get(4)?,
                y: row.get(5)?,
                pinned: row.get::<_, i64>(6)? != 0,
                collapsed: row.get::<_, i64>(7)? != 0,
                hidden: row.get::<_, i64>(8)? != 0,
                importance: row.get(9)?,
                reading_level: row.get(10)?,
                color_keys: row
                    .get::<_, String>(11)?
                    .split(',')
                    .filter(|value| !value.is_empty())
                    .map(ToString::to_string)
                    .collect(),
                module_ids: row
                    .get::<_, String>(12)?
                    .split(',')
                    .filter(|value| !value.is_empty())
                    .map(ToString::to_string)
                    .collect(),
                source_state: row.get(13)?,
                has_pdf: row.get::<_, i64>(14)? != 0,
                in_multiple_projects: row.get::<_, i64>(15)? != 0,
                project_role: row.get(16)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut edge_statement = connection.prepare(
        "SELECT 'member:module:' || m.id,
                COALESCE(m.parent_id, m.project_id), m.id, 'membership'
         FROM modules m WHERE m.project_id = ?1
         UNION ALL
         SELECT 'member:paper-module:' || ppm.module_id || ':' || ppm.paper_id,
                ppm.module_id, ppm.paper_id, 'membership'
         FROM project_paper_modules ppm WHERE ppm.project_id = ?1
         UNION ALL
         SELECT 'member:paper-project:' || pp.paper_id,
                pp.project_id, pp.paper_id, 'membership'
         FROM project_papers pp
         WHERE pp.project_id = ?1 AND NOT EXISTS(
            SELECT 1 FROM project_paper_modules ppm
            WHERE ppm.project_id = pp.project_id AND ppm.paper_id = pp.paper_id
         )
         UNION ALL
         SELECT 'member:knowledge:' || ke.id,
                ke.paper_id, ke.id, 'membership'
         FROM knowledge_entries ke
         JOIN project_papers pp ON pp.paper_id = ke.paper_id
         WHERE pp.project_id = ?1 AND ke.is_promoted = 1",
    )?;
    let mut edges = edge_statement
        .query_map(params![project_id], |row| {
            Ok(GraphEdge {
                id: row.get(0)?,
                source_ref_id: row.get(1)?,
                target_ref_id: row.get(2)?,
                edge_type: row.get(3)?,
                label: String::new(),
                relation_class: String::new(),
                relation_type: String::new(),
                scope_project_id: None,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    edges.extend(relation_repository::list_relation_edges(
        connection, project_id, false,
    )?);
    let view = connection
        .query_row(
            "SELECT viewport_x, viewport_y, zoom,
                    show_membership_edges, show_relation_labels
             FROM graph_views WHERE project_id = ?1",
            params![project_id],
            |row| {
                Ok(GraphView {
                    viewport_x: row.get(0)?,
                    viewport_y: row.get(1)?,
                    zoom: row.get(2)?,
                    show_membership_edges: row.get::<_, i64>(3)? != 0,
                    show_relation_labels: row.get::<_, i64>(4)? != 0,
                })
            },
        )
        .optional()?
        .unwrap_or(GraphView {
            viewport_x: 0.0,
            viewport_y: 0.0,
            zoom: 1.0,
            show_membership_edges: true,
            show_relation_labels: false,
        });
    Ok(ProjectGraph {
        project_id: project_id.to_string(),
        nodes,
        edges,
        view,
    })
}

pub struct NewProject<'a> {
    pub id: &'a str,
    pub name: &'a str,
    pub description: &'a str,
    pub sort_order: i64,
    pub now: &'a str,
}

pub fn insert_project(connection: &Connection, project: NewProject<'_>) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO projects(
            id, name, description, status, sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, 'active', ?4, ?5, ?5)",
        params![
            project.id,
            project.name,
            project.description,
            project.sort_order,
            project.now
        ],
    )?;
    connection.execute(
        "INSERT INTO graph_nodes(
            project_id, node_type, node_ref_id, x, y,
            pinned, collapsed, hidden, updated_at
         ) VALUES (?1, 'project', ?1, 0, 0, 1, 0, 0, ?2)",
        params![project.id, project.now],
    )?;
    connection.execute(
        "INSERT INTO graph_views(
            project_id, viewport_x, viewport_y, zoom,
            show_membership_edges, show_relation_labels, updated_at
         ) VALUES (?1, 0, 0, 1, 1, 0, ?2)",
        params![project.id, project.now],
    )?;
    Ok(())
}

pub fn next_project_sort_order(connection: &Connection) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM projects",
            [],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn update_project(
    connection: &Connection,
    id: &str,
    name: &str,
    description: &str,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE projects SET name = ?2, description = ?3, updated_at = ?4 WHERE id = ?1",
        params![id, name, description, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("项目 {id}")));
    }
    Ok(())
}

pub fn archive_project(connection: &Connection, id: &str, now: &str) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE projects SET status = 'archived', updated_at = ?2 WHERE id = ?1",
        params![id, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("项目 {id}")));
    }
    Ok(())
}

pub fn delete_project(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute("DELETE FROM projects WHERE id = ?1", params![id])?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("项目 {id}")));
    }
    Ok(())
}

pub struct NewModule<'a> {
    pub id: &'a str,
    pub project_id: &'a str,
    pub parent_id: Option<&'a str>,
    pub name: &'a str,
    pub description: &'a str,
    pub color_key: &'a str,
    pub sort_order: i64,
    pub x: f64,
    pub y: f64,
    pub now: &'a str,
}

pub fn insert_module(connection: &Connection, module: NewModule<'_>) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO modules(
            id, project_id, parent_id, name, description, color_key,
            sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![
            module.id,
            module.project_id,
            module.parent_id,
            module.name,
            module.description,
            module.color_key,
            module.sort_order,
            module.now
        ],
    )?;
    connection.execute(
        "INSERT INTO graph_nodes(
            project_id, node_type, node_ref_id, x, y,
            pinned, collapsed, hidden, updated_at
         ) VALUES (?1, 'module', ?2, ?3, ?4, 0, 0, 0, ?5)",
        params![module.project_id, module.id, module.x, module.y, module.now],
    )?;
    Ok(())
}

pub fn next_module_sort_order(
    connection: &Connection,
    project_id: &str,
    parent_id: Option<&str>,
) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1
             FROM modules
             WHERE project_id = ?1
               AND ((parent_id IS NULL AND ?2 IS NULL) OR parent_id = ?2)",
            params![project_id, parent_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn module_count(connection: &Connection, project_id: &str) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COUNT(*) FROM modules WHERE project_id = ?1",
            params![project_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn update_module(
    connection: &Connection,
    id: &str,
    name: &str,
    description: &str,
    color_key: &str,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE modules
         SET name = ?2, description = ?3, color_key = ?4, updated_at = ?5
         WHERE id = ?1",
        params![id, name, description, color_key, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("模块 {id}")));
    }
    Ok(())
}

pub fn move_module(
    connection: &Connection,
    id: &str,
    parent_id: Option<&str>,
    sort_order: i64,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE modules
         SET parent_id = ?2, sort_order = ?3, updated_at = ?4
         WHERE id = ?1",
        params![id, parent_id, sort_order, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("模块 {id}")));
    }
    Ok(())
}

pub fn delete_module_tree(connection: &Connection, id: &str) -> Result<(), AppError> {
    let project_id = module_project_id(connection, id)?;
    connection.execute(
        "WITH RECURSIVE subtree(id) AS (
            SELECT id FROM modules WHERE id = ?1
            UNION ALL
            SELECT m.id FROM modules m JOIN subtree s ON m.parent_id = s.id
         )
         DELETE FROM graph_nodes
         WHERE project_id = ?2 AND node_type = 'module'
           AND node_ref_id IN (SELECT id FROM subtree)",
        params![id, project_id],
    )?;
    connection.execute("DELETE FROM modules WHERE id = ?1", params![id])?;
    Ok(())
}

pub fn update_node_positions(
    connection: &Connection,
    project_id: &str,
    positions: &[NodePositionInput],
    now: &str,
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "UPDATE graph_nodes
         SET x = ?4, y = ?5, updated_at = ?6
         WHERE project_id = ?1 AND node_type = ?2 AND node_ref_id = ?3",
    )?;
    for position in positions {
        let changed = statement.execute(params![
            project_id,
            position.node_type,
            position.ref_id,
            position.x,
            position.y,
            now
        ])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!(
                "图谱节点 {}:{}",
                position.node_type, position.ref_id
            )));
        }
    }
    Ok(())
}

pub fn update_node_hidden(
    connection: &Connection,
    project_id: &str,
    node_type: &str,
    ref_id: &str,
    hidden: bool,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE graph_nodes SET hidden = ?4, updated_at = ?5
         WHERE project_id = ?1 AND node_type = ?2 AND node_ref_id = ?3",
        params![project_id, node_type, ref_id, i64::from(hidden), now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("图谱节点 {node_type}:{ref_id}")));
    }
    Ok(())
}

pub fn update_graph_view(
    connection: &Connection,
    project_id: &str,
    view: &GraphView,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE graph_views
         SET viewport_x = ?2, viewport_y = ?3, zoom = ?4,
             show_membership_edges = ?5, show_relation_labels = ?6,
             updated_at = ?7
         WHERE project_id = ?1",
        params![
            project_id,
            view.viewport_x,
            view.viewport_y,
            view.zoom,
            i64::from(view.show_membership_edges),
            i64::from(view.show_relation_labels),
            now
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("项目图谱视口 {project_id}")));
    }
    Ok(())
}

pub fn list_module_evidence_board(
    connection: &Connection,
    module_id: &str,
) -> Result<ModuleEvidenceBoard, AppError> {
    module_project_id(connection, module_id)?;
    let mut lane_statement = connection.prepare(
        "SELECT id, module_id, title, description, sort_order, created_at, updated_at
         FROM module_evidence_lanes
         WHERE module_id = ?1
         ORDER BY sort_order, created_at, id",
    )?;
    let lanes = lane_statement
        .query_map(params![module_id], |row| {
            Ok(EvidenceLane {
                id: row.get(0)?,
                module_id: row.get(1)?,
                title: row.get(2)?,
                description: row.get(3)?,
                sort_order: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut assignment_statement = connection.prepare(
        "SELECT paper_id, evidence_lane_id
         FROM project_paper_modules
         WHERE module_id = ?1
         ORDER BY paper_id",
    )?;
    let assignments = assignment_statement
        .query_map(params![module_id], |row| {
            Ok(EvidenceAssignment {
                paper_id: row.get(0)?,
                lane_id: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let mut note_assignment_statement = connection.prepare(
        "SELECT id, evidence_lane_id
         FROM standalone_notes
         WHERE module_id = ?1
         ORDER BY id",
    )?;
    let note_assignments = note_assignment_statement
        .query_map(params![module_id], |row| {
            Ok(NoteEvidenceAssignment {
                note_id: row.get(0)?,
                lane_id: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(ModuleEvidenceBoard {
        module_id: module_id.to_string(),
        lanes,
        assignments,
        note_assignments,
    })
}

pub fn next_evidence_lane_sort_order(
    connection: &Connection,
    module_id: &str,
) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1
             FROM module_evidence_lanes WHERE module_id = ?1",
            params![module_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn insert_evidence_lane(connection: &Connection, lane: &EvidenceLane) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO module_evidence_lanes(
            id, module_id, title, description, sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            lane.id,
            lane.module_id,
            lane.title,
            lane.description,
            lane.sort_order,
            lane.created_at,
            lane.updated_at
        ],
    )?;
    Ok(())
}

pub fn update_evidence_lane(
    connection: &Connection,
    id: &str,
    title: &str,
    description: &str,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE module_evidence_lanes
         SET title = ?2, description = ?3, updated_at = ?4
         WHERE id = ?1",
        params![id, title, description, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("证据分栏 {id}")));
    }
    Ok(())
}

pub fn delete_evidence_lane(connection: &Connection, id: &str) -> Result<(), AppError> {
    let changed = connection.execute(
        "DELETE FROM module_evidence_lanes WHERE id = ?1",
        params![id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("证据分栏 {id}")));
    }
    Ok(())
}

pub fn evidence_lane_module_id(connection: &Connection, id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT module_id FROM module_evidence_lanes WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("证据分栏 {id}")))
}

pub fn list_evidence_lane_ids(
    connection: &Connection,
    module_id: &str,
) -> Result<Vec<String>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id FROM module_evidence_lanes
         WHERE module_id = ?1 ORDER BY sort_order, created_at, id",
    )?;
    let ids = statement
        .query_map(params![module_id], |row| row.get(0))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(AppError::from)?;
    Ok(ids)
}

pub fn reorder_evidence_lanes(
    connection: &Connection,
    lane_ids: &[String],
    now: &str,
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "UPDATE module_evidence_lanes
         SET sort_order = ?2, updated_at = ?3 WHERE id = ?1",
    )?;
    for (index, id) in lane_ids.iter().enumerate() {
        statement.execute(params![id, index as i64, now])?;
    }
    Ok(())
}

pub fn set_paper_evidence_lanes(
    connection: &Connection,
    project_id: &str,
    module_id: &str,
    paper_ids: &[String],
    lane_id: Option<&str>,
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "UPDATE project_paper_modules
         SET evidence_lane_id = ?4
         WHERE project_id = ?1 AND paper_id = ?2 AND module_id = ?3",
    )?;
    for paper_id in paper_ids {
        let changed = statement.execute(params![project_id, paper_id, module_id, lane_id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!(
                "模块文献归属 {module_id}:{paper_id}"
            )));
        }
    }
    Ok(())
}

pub fn set_note_evidence_lanes(
    connection: &Connection,
    project_id: &str,
    module_id: &str,
    note_ids: &[String],
    lane_id: Option<&str>,
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "UPDATE standalone_notes
         SET evidence_lane_id = ?4
         WHERE project_id = ?1 AND id = ?2 AND module_id = ?3",
    )?;
    for note_id in note_ids {
        let changed = statement.execute(params![project_id, note_id, module_id, lane_id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!(
                "模块独立笔记归属 {module_id}:{note_id}"
            )));
        }
    }
    Ok(())
}

pub fn set_project_paper_importance_batch(
    connection: &Connection,
    project_id: &str,
    paper_ids: &[String],
    importance: i64,
    now: &str,
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "UPDATE project_papers SET importance = ?3, updated_at = ?4
         WHERE project_id = ?1 AND paper_id = ?2",
    )?;
    for paper_id in paper_ids {
        let changed = statement.execute(params![project_id, paper_id, importance, now])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!("项目文献 {paper_id}")));
        }
    }
    Ok(())
}

pub fn move_project_papers_between_modules(
    connection: &Connection,
    project_id: &str,
    source_module_id: &str,
    target_module_id: &str,
    paper_ids: &[String],
) -> Result<(), AppError> {
    let mut insert = connection.prepare_cached(
        "INSERT OR IGNORE INTO project_paper_modules(
            project_id, paper_id, module_id, evidence_lane_id
         ) VALUES (?1, ?2, ?3, NULL)",
    )?;
    let mut delete = connection.prepare_cached(
        "DELETE FROM project_paper_modules
         WHERE project_id = ?1 AND paper_id = ?2 AND module_id = ?3",
    )?;
    for paper_id in paper_ids {
        insert.execute(params![project_id, paper_id, target_module_id])?;
        let changed = delete.execute(params![project_id, paper_id, source_module_id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!(
                "模块文献归属 {source_module_id}:{paper_id}"
            )));
        }
    }
    Ok(())
}

pub fn remove_project_papers_from_module(
    connection: &Connection,
    project_id: &str,
    module_id: &str,
    paper_ids: &[String],
) -> Result<(), AppError> {
    let mut statement = connection.prepare_cached(
        "DELETE FROM project_paper_modules
         WHERE project_id = ?1 AND paper_id = ?2 AND module_id = ?3",
    )?;
    for paper_id in paper_ids {
        let changed = statement.execute(params![project_id, paper_id, module_id])?;
        if changed == 0 {
            return Err(AppError::NotFound(format!(
                "模块文献归属 {module_id}:{paper_id}"
            )));
        }
    }
    Ok(())
}

pub fn move_evidence_paper(
    connection: &Connection,
    source_project_id: &str,
    source_module_id: &str,
    paper_id: &str,
    target_project_id: &str,
    target_module_id: &str,
    now: &str,
) -> Result<(), AppError> {
    let (importance, project_role): (i64, String) = connection
        .query_row(
            "SELECT importance, project_role FROM project_papers
             WHERE project_id = ?1 AND paper_id = ?2",
            params![source_project_id, paper_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("项目文献 {paper_id}")))?;
    let source_exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM project_paper_modules
         WHERE project_id = ?1 AND paper_id = ?2 AND module_id = ?3)",
        params![source_project_id, paper_id, source_module_id],
        |row| row.get(0),
    )?;
    if !source_exists {
        return Err(AppError::NotFound(format!(
            "模块文献归属 {source_module_id}:{paper_id}"
        )));
    }
    connection.execute(
        "INSERT OR IGNORE INTO project_papers(
           project_id, paper_id, importance, project_role, added_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
        params![target_project_id, paper_id, importance, project_role, now],
    )?;
    if source_project_id != target_project_id {
        connection.execute(
            "INSERT OR IGNORE INTO project_paper_tags(project_id, paper_id, tag, sort_order, created_at)
             SELECT ?3, paper_id, tag, sort_order, ?4
             FROM project_paper_tags WHERE project_id = ?1 AND paper_id = ?2",
            params![source_project_id, paper_id, target_project_id, now],
        )?;
    }
    connection.execute(
        "INSERT OR IGNORE INTO project_paper_modules(
           project_id, paper_id, module_id, evidence_lane_id
         ) VALUES (?1, ?2, ?3, NULL)",
        params![target_project_id, paper_id, target_module_id],
    )?;
    connection.execute(
        "DELETE FROM project_paper_modules
         WHERE project_id = ?1 AND paper_id = ?2 AND module_id = ?3",
        params![source_project_id, paper_id, source_module_id],
    )?;
    if source_project_id != target_project_id {
        let remaining: bool = connection.query_row(
            "SELECT EXISTS(SELECT 1 FROM project_paper_modules
             WHERE project_id = ?1 AND paper_id = ?2)",
            params![source_project_id, paper_id],
            |row| row.get(0),
        )?;
        if !remaining {
            connection.execute(
                "DELETE FROM project_papers WHERE project_id = ?1 AND paper_id = ?2",
                params![source_project_id, paper_id],
            )?;
            connection.execute(
                "DELETE FROM graph_nodes
                 WHERE project_id = ?1 AND node_type = 'paper' AND node_ref_id = ?2",
                params![source_project_id, paper_id],
            )?;
        }
    }
    Ok(())
}

pub fn delete_paper_permanently(connection: &Connection, paper_id: &str) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM graph_nodes
         WHERE node_type = 'knowledge'
           AND node_ref_id IN (SELECT id FROM knowledge_entries WHERE paper_id = ?1)",
        params![paper_id],
    )?;
    connection.execute(
        "DELETE FROM graph_nodes WHERE node_type = 'paper' AND node_ref_id = ?1",
        params![paper_id],
    )?;
    if connection.execute("DELETE FROM papers WHERE id = ?1", params![paper_id])? == 0 {
        return Err(AppError::NotFound(format!("文献 {paper_id}")));
    }
    Ok(())
}

pub fn paper_deletion_impact(
    connection: &Connection,
    paper_id: &str,
) -> Result<PaperDeletionImpact, AppError> {
    let exists: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM papers WHERE id = ?1)",
        params![paper_id],
        |row| row.get(0),
    )?;
    if !exists {
        return Err(AppError::NotFound(format!("文献 {paper_id}")));
    }
    connection
        .query_row(
            "SELECT
              (SELECT COUNT(*) FROM project_papers WHERE paper_id = ?1),
              (SELECT COUNT(*) FROM project_paper_modules WHERE paper_id = ?1),
              (SELECT COUNT(*) FROM notes WHERE paper_id = ?1),
              (SELECT COUNT(*) FROM knowledge_entries WHERE paper_id = ?1),
              (SELECT COUNT(*) FROM paper_relations WHERE source_paper_id = ?1 OR target_paper_id = ?1),
              (SELECT COUNT(*) FROM research_board_items WHERE item_type = 'paper' AND ref_id = ?1)",
            params![paper_id],
            |row| Ok(PaperDeletionImpact {
                project_count: row.get(0)?,
                module_count: row.get(1)?,
                note_count: row.get(2)?,
                knowledge_count: row.get(3)?,
                relation_count: row.get(4)?,
                board_item_count: row.get(5)?,
            }),
        )
        .map_err(AppError::from)
}
