use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::relation::{PaperRelation, RelationPaper};
use crate::models::workspace::{GraphEdge, GraphNode};

pub fn paper_exists(connection: &Connection, paper_id: &str) -> Result<bool, AppError> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM papers WHERE id = ?1)",
            params![paper_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn project_exists(connection: &Connection, project_id: &str) -> Result<bool, AppError> {
    connection
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM projects WHERE id = ?1)",
            params![project_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn paper_in_project(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
) -> Result<bool, AppError> {
    connection
        .query_row(
            "SELECT EXISTS(
                SELECT 1 FROM project_papers WHERE project_id = ?1 AND paper_id = ?2
             )",
            params![project_id, paper_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn search_papers(
    connection: &Connection,
    current_paper_id: &str,
    project_id: Option<&str>,
    query: &str,
) -> Result<Vec<RelationPaper>, AppError> {
    let pattern = format!("%{}%", query.trim().replace('%', "\\%").replace('_', "\\_"));
    let mut statement = connection.prepare(
        "SELECT p.id, p.title, p.creators_display, p.year,
                CASE WHEN ?2 IS NULL THEN 0 ELSE EXISTS(
                  SELECT 1 FROM project_papers pp
                  WHERE pp.project_id = ?2 AND pp.paper_id = p.id
                ) END
         FROM papers p
         WHERE p.id <> ?1 AND (
           ?3 = '%%' OR p.title LIKE ?3 ESCAPE '\\' OR
           p.creators_display LIKE ?3 ESCAPE '\\' OR
           CAST(COALESCE(p.year, '') AS TEXT) LIKE ?3 ESCAPE '\\'
         )
         ORDER BY 5 DESC, p.title
         LIMIT 50",
    )?;
    let rows = statement.query_map(params![current_paper_id, project_id, pattern], |row| {
        Ok(RelationPaper {
            id: row.get(0)?,
            title: row.get(1)?,
            creators_display: row.get(2)?,
            year: row.get(3)?,
            in_current_project: row.get::<_, i64>(4)? != 0,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn list_relations(
    connection: &Connection,
    paper_id: &str,
    project_id: Option<&str>,
) -> Result<Vec<PaperRelation>, AppError> {
    let mut statement = connection.prepare(
        "SELECT r.id, r.scope_project_id, r.relation_class, r.relation_type,
                r.source_paper_id, source.title,
                CASE WHEN ?2 IS NULL THEN 0 ELSE EXISTS(
                  SELECT 1 FROM project_papers pp
                  WHERE pp.project_id = ?2 AND pp.paper_id = r.source_paper_id
                ) END,
                r.target_paper_id, target.title,
                CASE WHEN ?2 IS NULL THEN 0 ELSE EXISTS(
                  SELECT 1 FROM project_papers pp
                  WHERE pp.project_id = ?2 AND pp.paper_id = r.target_paper_id
                ) END,
                r.description_md, r.evidence_location, r.custom_label,
                r.created_at, r.updated_at
         FROM paper_relations r
         JOIN papers source ON source.id = r.source_paper_id
         JOIN papers target ON target.id = r.target_paper_id
         WHERE r.source_paper_id = ?1 OR r.target_paper_id = ?1
         ORDER BY r.relation_class, r.updated_at DESC, r.id",
    )?;
    let rows = statement.query_map(params![paper_id, project_id], relation_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn get_relation(connection: &Connection, id: &str) -> Result<PaperRelation, AppError> {
    connection
        .query_row(
            "SELECT r.id, r.scope_project_id, r.relation_class, r.relation_type,
                    r.source_paper_id, source.title, 0,
                    r.target_paper_id, target.title, 0,
                    r.description_md, r.evidence_location, r.custom_label,
                    r.created_at, r.updated_at
             FROM paper_relations r
             JOIN papers source ON source.id = r.source_paper_id
             JOIN papers target ON target.id = r.target_paper_id
             WHERE r.id = ?1",
            params![id],
            relation_from_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("关系 {id}")))
}

fn relation_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<PaperRelation> {
    Ok(PaperRelation {
        id: row.get(0)?,
        scope_project_id: row.get(1)?,
        relation_class: row.get(2)?,
        relation_type: row.get(3)?,
        source_paper_id: row.get(4)?,
        source_title: row.get(5)?,
        source_in_current_project: row.get::<_, i64>(6)? != 0,
        target_paper_id: row.get(7)?,
        target_title: row.get(8)?,
        target_in_current_project: row.get::<_, i64>(9)? != 0,
        description_md: row.get(10)?,
        evidence_location: row.get(11)?,
        custom_label: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

pub struct NewRelation<'a> {
    pub id: &'a str,
    pub scope_project_id: Option<&'a str>,
    pub relation_class: &'a str,
    pub relation_type: &'a str,
    pub source_paper_id: &'a str,
    pub target_paper_id: &'a str,
    pub description_md: &'a str,
    pub evidence_location: &'a str,
    pub custom_label: &'a str,
    pub now: &'a str,
}

pub fn insert_relation(connection: &Connection, relation: NewRelation<'_>) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO paper_relations(
           id, scope_project_id, relation_class, relation_type,
           source_paper_id, target_paper_id, description_md,
           evidence_location, custom_label, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            relation.id,
            relation.scope_project_id,
            relation.relation_class,
            relation.relation_type,
            relation.source_paper_id,
            relation.target_paper_id,
            relation.description_md,
            relation.evidence_location,
            relation.custom_label,
            relation.now,
        ],
    )?;
    Ok(())
}

pub fn update_relation(connection: &Connection, relation: NewRelation<'_>) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE paper_relations SET
           scope_project_id = ?2, relation_class = ?3, relation_type = ?4,
           source_paper_id = ?5, target_paper_id = ?6, description_md = ?7,
           evidence_location = ?8, custom_label = ?9, updated_at = ?10
         WHERE id = ?1",
        params![
            relation.id,
            relation.scope_project_id,
            relation.relation_class,
            relation.relation_type,
            relation.source_paper_id,
            relation.target_paper_id,
            relation.description_md,
            relation.evidence_location,
            relation.custom_label,
            relation.now,
        ],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("关系 {}", relation.id)));
    }
    Ok(())
}

pub fn delete_relation(connection: &Connection, id: &str) -> Result<(), AppError> {
    if connection.execute("DELETE FROM paper_relations WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::NotFound(format!("关系 {id}")));
    }
    Ok(())
}

pub fn duplicate_exists(
    connection: &Connection,
    exclude_id: Option<&str>,
    scope_project_id: Option<&str>,
    relation_class: &str,
    relation_type: &str,
    source_paper_id: &str,
    target_paper_id: &str,
) -> Result<bool, AppError> {
    connection
        .query_row(
            "SELECT EXISTS(
               SELECT 1 FROM paper_relations
               WHERE id <> COALESCE(?1, '')
                 AND IFNULL(scope_project_id, '') = IFNULL(?2, '')
                 AND relation_class = ?3 AND relation_type = ?4
                 AND source_paper_id = ?5 AND target_paper_id = ?6
             )",
            params![
                exclude_id,
                scope_project_id,
                relation_class,
                relation_type,
                source_paper_id,
                target_paper_id
            ],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn list_relation_edges(
    connection: &Connection,
    project_id: &str,
    include_external: bool,
) -> Result<Vec<GraphEdge>, AppError> {
    let mut statement = connection.prepare(
        "SELECT r.id, r.source_paper_id, r.target_paper_id,
                COALESCE(NULLIF(r.custom_label, ''), r.relation_type),
                r.relation_class, r.relation_type, r.scope_project_id
         FROM paper_relations r
         WHERE (r.scope_project_id IS NULL OR r.scope_project_id = ?1)
           AND EXISTS(SELECT 1 FROM project_papers pp
                      WHERE pp.project_id = ?1 AND pp.paper_id = r.source_paper_id)
           AND (?2 = 1 OR EXISTS(SELECT 1 FROM project_papers pp
                                WHERE pp.project_id = ?1 AND pp.paper_id = r.target_paper_id))
         UNION
         SELECT r.id, r.source_paper_id, r.target_paper_id,
                COALESCE(NULLIF(r.custom_label, ''), r.relation_type),
                r.relation_class, r.relation_type, r.scope_project_id
         FROM paper_relations r
         WHERE ?2 = 1 AND (r.scope_project_id IS NULL OR r.scope_project_id = ?1)
           AND EXISTS(SELECT 1 FROM project_papers pp
                      WHERE pp.project_id = ?1 AND pp.paper_id = r.target_paper_id)
         ORDER BY 1",
    )?;
    let rows = statement.query_map(params![project_id, i64::from(include_external)], |row| {
        Ok(GraphEdge {
            id: format!("relation:{}", row.get::<_, String>(0)?),
            source_ref_id: row.get(1)?,
            target_ref_id: row.get(2)?,
            edge_type: "relation".to_string(),
            label: row.get(3)?,
            relation_class: row.get(4)?,
            relation_type: row.get(5)?,
            scope_project_id: row.get(6)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn list_external_nodes(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<GraphNode>, AppError> {
    let mut statement = connection.prepare(
        "SELECT DISTINCT p.id, p.title, p.short_title, p.creators_display, p.year,
                p.reading_level, p.source_state,
                EXISTS(SELECT 1 FROM attachments a
                       WHERE a.paper_id = p.id AND a.content_type = 'application/pdf'),
                (SELECT COUNT(*) FROM project_papers all_pp WHERE all_pp.paper_id = p.id) > 1
         FROM paper_relations r
         JOIN project_papers member
           ON member.project_id = ?1
          AND (member.paper_id = r.source_paper_id OR member.paper_id = r.target_paper_id)
         JOIN papers p ON p.id = CASE
           WHEN member.paper_id = r.source_paper_id THEN r.target_paper_id
           ELSE r.source_paper_id END
         WHERE (r.scope_project_id IS NULL OR r.scope_project_id = ?1)
           AND NOT EXISTS(SELECT 1 FROM project_papers present
                          WHERE present.project_id = ?1 AND present.paper_id = p.id)
         ORDER BY p.title",
    )?;
    let rows = statement.query_map(params![project_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, String>(3)?,
            row.get::<_, Option<i64>>(4)?,
            row.get::<_, i64>(5)?,
            row.get::<_, String>(6)?,
            row.get::<_, i64>(7)? != 0,
            row.get::<_, i64>(8)? != 0,
        ))
    })?;
    let records = rows.collect::<Result<Vec<_>, _>>()?;
    let count = records.len().max(1) as f64;
    Ok(records
        .into_iter()
        .enumerate()
        .map(
            |(
                index,
                (
                    id,
                    title,
                    short_title,
                    creators,
                    year,
                    reading_level,
                    source_state,
                    has_pdf,
                    multi,
                ),
            )| {
                let angle = std::f64::consts::TAU * index as f64 / count;
                let first_creator = creators.split(',').next().unwrap_or_default().trim();
                let label = format!(
                    "{}{}\n{}",
                    first_creator,
                    year.map(|value| format!(" {value}")).unwrap_or_default(),
                    if short_title.is_empty() {
                        &title
                    } else {
                        &short_title
                    }
                );
                GraphNode {
                    node_type: "external_paper".to_string(),
                    ref_id: id,
                    label,
                    title,
                    translated_title: String::new(),
                    parent_ref_id: None,
                    x: angle.cos() * 460.0,
                    y: angle.sin() * 320.0,
                    pinned: false,
                    collapsed: false,
                    hidden: false,
                    importance: Some(2),
                    reading_level: Some(reading_level),
                    color_keys: Vec::new(),
                    module_ids: Vec::new(),
                    source_state: Some(source_state),
                    has_pdf,
                    in_multiple_projects: multi,
                    project_role: String::new(),
                }
            },
        )
        .collect())
}

pub fn add_paper_to_project(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    tags: &[String],
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT OR IGNORE INTO project_papers(
           project_id, paper_id, importance, project_role, added_at, updated_at
         ) VALUES (?1, ?2, 3, 'supporting', ?3, ?3)",
        params![project_id, paper_id, now],
    )?;
    connection.execute(
        "INSERT OR IGNORE INTO graph_nodes(
           project_id, node_type, node_ref_id, x, y, pinned, collapsed, hidden, updated_at
         ) VALUES (?1, 'paper', ?2, 180, 120, 0, 0, 0, ?3)",
        params![project_id, paper_id, now],
    )?;
    let mut tag_statement = connection.prepare_cached(
        "INSERT OR IGNORE INTO project_paper_tags(project_id, paper_id, tag, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    for (index, tag) in tags.iter().enumerate() {
        tag_statement.execute(params![project_id, paper_id, tag.trim(), index as i64, now])?;
    }
    Ok(())
}
