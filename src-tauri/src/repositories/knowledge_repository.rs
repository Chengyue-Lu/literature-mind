use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::knowledge::{
    KnowledgeEntry, Note, PaperInfo, PaperProjectMembership, StandaloneNote, ZoteroNote,
};
use crate::repositories::library_repository;

pub fn get_paper_info(connection: &Connection, paper_id: &str) -> Result<PaperInfo, AppError> {
    let base = connection
        .query_row(
            "SELECT id, item_type, title, short_title, creators_display, year,
                    publication_title, impact_factor_value, impact_factor_year,
                    journal_quartile, extra_raw, journal_metric_raw,
                    doi, url, abstract_note, zotero_item_key,
                    collections_json, tags_json, zotero_date_modified,
                    refreshed_at, source_state
             FROM papers WHERE id = ?1",
            params![paper_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, Option<i64>>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, String>(8)?,
                    row.get::<_, String>(9)?,
                    row.get::<_, String>(10)?,
                    row.get::<_, String>(11)?,
                    row.get::<_, String>(12)?,
                    row.get::<_, String>(13)?,
                    row.get::<_, String>(14)?,
                    row.get::<_, String>(15)?,
                    row.get::<_, String>(16)?,
                    row.get::<_, String>(17)?,
                    row.get::<_, Option<String>>(18)?,
                    row.get::<_, String>(19)?,
                    row.get::<_, String>(20)?,
                ))
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("文献 {paper_id}")))?;
    let mut note_statement = connection.prepare(
        "SELECT id, zotero_note_key, html_raw, plain_text, refreshed_at
         FROM zotero_notes WHERE paper_id = ?1 ORDER BY refreshed_at, id",
    )?;
    let zotero_notes = note_statement
        .query_map(params![paper_id], |row| {
            Ok(ZoteroNote {
                id: row.get(0)?,
                zotero_note_key: row.get(1)?,
                html_raw: row.get(2)?,
                plain_text: row.get(3)?,
                refreshed_at: row.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(PaperInfo {
        id: base.0,
        item_type: base.1,
        title: base.2,
        short_title: base.3,
        creators_display: base.4,
        year: base.5,
        publication_title: base.6,
        impact_factor_value: base.7,
        impact_factor_year: base.8,
        journal_quartile: base.9,
        extra_raw: base.10,
        journal_metric_raw: base.11,
        doi: base.12,
        url: base.13,
        abstract_note: base.14,
        zotero_item_key: base.15,
        collections_json: base.16,
        tags_json: base.17,
        zotero_date_modified: base.18,
        refreshed_at: base.19,
        source_state: base.20,
        attachments: library_repository::list_attachments(connection, paper_id)?,
        zotero_notes,
    })
}

pub fn list_paper_projects(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<PaperProjectMembership>, AppError> {
    let mut statement = connection.prepare(
        "SELECT p.id, p.name, p.status, pp.importance, pp.project_role
         FROM project_papers pp JOIN projects p ON p.id = pp.project_id
         WHERE pp.paper_id = ?1 ORDER BY p.status, p.sort_order, p.created_at",
    )?;
    let rows = statement.query_map(params![paper_id], |row| {
        Ok((
            row.get::<_, String>(0)?,
            row.get::<_, String>(1)?,
            row.get::<_, String>(2)?,
            row.get::<_, i64>(3)?,
            row.get::<_, String>(4)?,
        ))
    })?;
    let mut output = Vec::new();
    for row in rows {
        let (project_id, project_name, project_status, importance, project_role) = row?;
        let mut modules = connection.prepare(
            "SELECT m.id, m.name FROM project_paper_modules ppm
             JOIN modules m ON m.id = ppm.module_id
             WHERE ppm.project_id = ?1 AND ppm.paper_id = ?2
             ORDER BY m.sort_order, m.created_at",
        )?;
        let module_rows = modules.query_map(params![project_id, paper_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })?;
        let module_pairs = module_rows.collect::<Result<Vec<_>, _>>()?;
        output.push(PaperProjectMembership {
            project_id,
            project_name,
            project_status,
            importance,
            project_role,
            module_ids: module_pairs.iter().map(|value| value.0.clone()).collect(),
            module_names: module_pairs.into_iter().map(|value| value.1).collect(),
        });
    }
    Ok(output)
}

pub fn update_paper_project(
    connection: &Connection,
    paper_id: &str,
    project_id: &str,
    importance: i64,
    project_role: &str,
    module_ids: &[String],
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE project_papers SET importance = ?3, project_role = ?4, updated_at = ?5
         WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id, importance, project_role, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "文献 {paper_id} 在项目 {project_id} 中的成员关系"
        )));
    }
    library_repository::replace_project_modules(connection, project_id, paper_id, module_ids)
}

pub fn list_knowledge_entries(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<KnowledgeEntry>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, paper_id, entry_type, title, content_md, sort_order,
                is_promoted, created_at, updated_at
         FROM knowledge_entries WHERE paper_id = ?1 ORDER BY sort_order, created_at",
    )?;
    let rows = statement.query_map(params![paper_id], knowledge_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn knowledge_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeEntry> {
    Ok(KnowledgeEntry {
        id: row.get(0)?,
        paper_id: row.get(1)?,
        entry_type: row.get(2)?,
        title: row.get(3)?,
        content_md: row.get(4)?,
        sort_order: row.get(5)?,
        is_promoted: row.get::<_, i64>(6)? != 0,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub struct NewKnowledgeEntry<'a> {
    pub id: &'a str,
    pub paper_id: &'a str,
    pub entry_type: &'a str,
    pub title: &'a str,
    pub content_md: &'a str,
    pub sort_order: i64,
    pub now: &'a str,
}

pub fn insert_knowledge_entry(
    connection: &Connection,
    entry: NewKnowledgeEntry<'_>,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO knowledge_entries(
            id, paper_id, entry_type, title, content_md, sort_order,
            is_promoted, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7)",
        params![
            entry.id,
            entry.paper_id,
            entry.entry_type,
            entry.title,
            entry.content_md,
            entry.sort_order,
            entry.now
        ],
    )?;
    Ok(())
}

pub fn next_knowledge_sort_order(connection: &Connection, paper_id: &str) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM knowledge_entries WHERE paper_id = ?1",
            params![paper_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn update_knowledge_entry(
    connection: &Connection,
    id: &str,
    entry_type: &str,
    title: &str,
    content_md: &str,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE knowledge_entries SET entry_type = ?2, title = ?3,
                content_md = ?4, updated_at = ?5 WHERE id = ?1",
        params![id, entry_type, title, content_md, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("关键条目 {id}")));
    }
    Ok(())
}

pub fn delete_knowledge_entry(connection: &Connection, id: &str) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM graph_nodes WHERE node_type = 'knowledge' AND node_ref_id = ?1",
        params![id],
    )?;
    if connection.execute("DELETE FROM knowledge_entries WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::NotFound(format!("关键条目 {id}")));
    }
    Ok(())
}

pub fn reorder_knowledge_entries(
    connection: &Connection,
    paper_id: &str,
    ordered_ids: &[String],
    now: &str,
) -> Result<(), AppError> {
    for (index, id) in ordered_ids.iter().enumerate() {
        let changed = connection.execute(
            "UPDATE knowledge_entries SET sort_order = ?3, updated_at = ?4
             WHERE id = ?1 AND paper_id = ?2",
            params![id, paper_id, index as i64, now],
        )?;
        if changed == 0 {
            return Err(AppError::Validation(format!(
                "关键条目 {id} 不属于文献 {paper_id}"
            )));
        }
    }
    Ok(())
}

pub fn promote_knowledge_entry(
    connection: &Connection,
    id: &str,
    promoted: bool,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE knowledge_entries SET is_promoted = ?2, updated_at = ?3 WHERE id = ?1",
        params![id, i64::from(promoted), now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("关键条目 {id}")));
    }
    if promoted {
        connection.execute(
            "INSERT OR IGNORE INTO graph_nodes(
                project_id, node_type, node_ref_id, x, y,
                pinned, collapsed, hidden, updated_at
             )
             SELECT pp.project_id, 'knowledge', ke.id,
                    COALESCE(g.x, 0) + 115 + (ke.sort_order % 4) * 34,
                    COALESCE(g.y, 0) + 95 + (ke.sort_order / 4) * 34,
                    0, 0, 0, ?2
             FROM knowledge_entries ke
             JOIN project_papers pp ON pp.paper_id = ke.paper_id
             LEFT JOIN graph_nodes g ON g.project_id = pp.project_id
                  AND g.node_type = 'paper' AND g.node_ref_id = ke.paper_id
             WHERE ke.id = ?1",
            params![id, now],
        )?;
    } else {
        connection.execute(
            "DELETE FROM graph_nodes WHERE node_type = 'knowledge' AND node_ref_id = ?1",
            params![id],
        )?;
    }
    Ok(())
}

pub fn list_notes(connection: &Connection, paper_id: &str) -> Result<Vec<Note>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, paper_id, parent_note_id, title, content_md, note_type,
                sort_order, created_at, updated_at
         FROM notes WHERE paper_id = ?1 ORDER BY sort_order, created_at",
    )?;
    let rows = statement.query_map(params![paper_id], note_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn note_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Note> {
    Ok(Note {
        id: row.get(0)?,
        paper_id: row.get(1)?,
        parent_note_id: row.get(2)?,
        title: row.get(3)?,
        content_md: row.get(4)?,
        note_type: row.get(5)?,
        sort_order: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

pub struct NewNote<'a> {
    pub id: &'a str,
    pub paper_id: &'a str,
    pub parent_note_id: Option<&'a str>,
    pub title: &'a str,
    pub content_md: &'a str,
    pub sort_order: i64,
    pub now: &'a str,
}

pub fn insert_note(connection: &Connection, note: NewNote<'_>) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO notes(id, paper_id, parent_note_id, title, content_md,
                           note_type, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'freeform', ?6, ?7, ?7)",
        params![
            note.id,
            note.paper_id,
            note.parent_note_id,
            note.title,
            note.content_md,
            note.sort_order,
            note.now
        ],
    )?;
    Ok(())
}

pub fn next_note_sort_order(
    connection: &Connection,
    paper_id: &str,
    parent_id: Option<&str>,
) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM notes
         WHERE paper_id = ?1 AND ((parent_note_id IS NULL AND ?2 IS NULL) OR parent_note_id = ?2)",
            params![paper_id, parent_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn note_paper_id(connection: &Connection, id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT paper_id FROM notes WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("笔记 {id}")))
}

pub fn update_note(
    connection: &Connection,
    id: &str,
    parent_id: Option<&str>,
    title: &str,
    content_md: &str,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE notes SET parent_note_id = ?2, title = ?3, content_md = ?4, updated_at = ?5 WHERE id = ?1",
        params![id, parent_id, title, content_md, now],
    )? == 0 { return Err(AppError::NotFound(format!("笔记 {id}"))); }
    Ok(())
}

pub fn parent_would_cycle(
    connection: &Connection,
    id: &str,
    parent_id: &str,
) -> Result<bool, AppError> {
    connection
        .query_row(
            "WITH RECURSIVE descendants(id) AS (
           SELECT id FROM notes WHERE parent_note_id = ?1
           UNION ALL SELECT n.id FROM notes n JOIN descendants d ON n.parent_note_id = d.id
         ) SELECT ?1 = ?2 OR EXISTS(SELECT 1 FROM descendants WHERE id = ?2)",
            params![id, parent_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn delete_note_tree(connection: &Connection, id: &str) -> Result<(), AppError> {
    if connection.execute("DELETE FROM notes WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::NotFound(format!("笔记 {id}")));
    }
    Ok(())
}

pub fn list_standalone_notes(connection: &Connection) -> Result<Vec<StandaloneNote>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, title, content_md, project_id, module_id, sort_order, created_at, updated_at
         FROM standalone_notes ORDER BY sort_order, updated_at DESC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(StandaloneNote {
            id: row.get(0)?,
            title: row.get(1)?,
            content_md: row.get(2)?,
            project_id: row.get(3)?,
            module_id: row.get(4)?,
            links: Vec::new(),
            positions: Vec::new(),
            sort_order: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })?;
    let mut notes = rows.collect::<Result<Vec<_>, _>>()?;
    for note in &mut notes {
        note.links = list_standalone_note_links(connection, &note.id)?;
        note.positions = list_standalone_note_positions(connection, &note.id)?;
    }
    Ok(notes)
}

pub fn list_standalone_note_positions(
    connection: &Connection,
    note_id: &str,
) -> Result<Vec<crate::models::knowledge::StandaloneNotePosition>, AppError> {
    let mut statement = connection.prepare(
        "SELECT note_id, layer_key, x, y, updated_at
         FROM standalone_note_positions WHERE note_id = ?1 ORDER BY layer_key",
    )?;
    let rows = statement.query_map(params![note_id], |row| {
        Ok(crate::models::knowledge::StandaloneNotePosition {
            note_id: row.get(0)?,
            layer_key: row.get(1)?,
            x: row.get(2)?,
            y: row.get(3)?,
            updated_at: row.get(4)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn save_standalone_note_position(
    connection: &Connection,
    note_id: &str,
    layer_key: &str,
    x: f64,
    y: f64,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO standalone_note_positions(note_id, layer_key, x, y, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(note_id, layer_key) DO UPDATE SET
           x = excluded.x, y = excluded.y, updated_at = excluded.updated_at",
        params![note_id, layer_key, x, y, now],
    )?;
    Ok(())
}

pub fn list_standalone_note_links(
    connection: &Connection,
    note_id: &str,
) -> Result<Vec<crate::models::knowledge::StandaloneNoteLink>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, note_id, target_type, target_ref_id, label, created_at, updated_at
         FROM standalone_note_links WHERE note_id = ?1 ORDER BY created_at, id",
    )?;
    let rows = statement.query_map(params![note_id], |row| {
        Ok(crate::models::knowledge::StandaloneNoteLink {
            id: row.get(0)?,
            note_id: row.get(1)?,
            target_type: row.get(2)?,
            target_ref_id: row.get(3)?,
            label: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn next_standalone_note_sort_order(connection: &Connection) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM standalone_notes",
            [],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub struct NewStandaloneNote<'a> {
    pub id: &'a str,
    pub title: &'a str,
    pub content_md: &'a str,
    pub project_id: Option<&'a str>,
    pub module_id: Option<&'a str>,
    pub sort_order: i64,
    pub now: &'a str,
}

pub fn insert_standalone_note(
    connection: &Connection,
    note: NewStandaloneNote<'_>,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO standalone_notes(
           id, title, content_md, project_id, module_id, sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![
            note.id,
            note.title,
            note.content_md,
            note.project_id,
            note.module_id,
            note.sort_order,
            note.now,
        ],
    )?;
    Ok(())
}

pub fn update_standalone_note(
    connection: &Connection,
    id: &str,
    title: &str,
    content_md: &str,
    project_id: Option<&str>,
    module_id: Option<&str>,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE standalone_notes
         SET title = ?2, content_md = ?3, project_id = ?4, module_id = ?5, updated_at = ?6
         WHERE id = ?1",
        params![id, title, content_md, project_id, module_id, now],
    )? == 0
    {
        return Err(AppError::NotFound(format!("独立笔记 {id}")));
    }
    Ok(())
}

pub fn replace_standalone_note_links(
    connection: &Connection,
    note_id: &str,
    links: &[crate::models::knowledge::StandaloneNoteLinkInput],
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM standalone_note_links WHERE note_id = ?1",
        params![note_id],
    )?;
    let mut statement = connection.prepare(
        "INSERT INTO standalone_note_links(
           id, note_id, target_type, target_ref_id, label, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
    )?;
    for link in links {
        statement.execute(params![
            uuid::Uuid::new_v4().to_string(),
            note_id,
            link.target_type,
            link.target_ref_id,
            link.label.trim(),
            now,
        ])?;
    }
    Ok(())
}

pub fn delete_standalone_note(connection: &Connection, id: &str) -> Result<(), AppError> {
    if connection.execute("DELETE FROM standalone_notes WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::NotFound(format!("独立笔记 {id}")));
    }
    Ok(())
}
