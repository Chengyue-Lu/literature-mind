use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::knowledge::{
    KnowledgeEntry, KnowledgeEntrySource, KnowledgeEntrySourceInput, Note, PaperInfo,
    PaperModuleAssignmentInput, PaperModuleMembership, PaperProjectMembership, StandaloneNote,
    StandaloneNoteReference, ZoteroNote,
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
            "SELECT m.id, m.name, ppm.evidence_lane_id, lane.title
             FROM project_paper_modules ppm
             JOIN modules m ON m.id = ppm.module_id
             LEFT JOIN module_evidence_lanes lane ON lane.id = ppm.evidence_lane_id
             WHERE ppm.project_id = ?1 AND ppm.paper_id = ?2
             ORDER BY m.sort_order, m.created_at",
        )?;
        let module_rows = modules.query_map(params![project_id, paper_id], |row| {
            Ok(PaperModuleMembership {
                module_id: row.get(0)?,
                module_name: row.get(1)?,
                lane_id: row.get(2)?,
                lane_name: row.get(3)?,
            })
        })?;
        let module_memberships = module_rows.collect::<Result<Vec<_>, _>>()?;
        let mut tag_statement = connection.prepare(
            "SELECT tag FROM project_paper_tags
             WHERE project_id = ?1 AND paper_id = ?2
             ORDER BY sort_order, tag",
        )?;
        let tags = tag_statement
            .query_map(params![project_id, paper_id], |row| row.get(0))?
            .collect::<Result<Vec<String>, _>>()?;
        output.push(PaperProjectMembership {
            project_id,
            project_name,
            project_status,
            importance,
            project_role,
            tags,
            module_ids: module_memberships
                .iter()
                .map(|value| value.module_id.clone())
                .collect(),
            module_names: module_memberships
                .iter()
                .map(|value| value.module_name.clone())
                .collect(),
            modules: module_memberships,
        });
    }
    Ok(output)
}

pub fn update_paper_project(
    connection: &Connection,
    paper_id: &str,
    project_id: &str,
    importance: i64,
    tags: &[String],
    modules: &[PaperModuleAssignmentInput],
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE project_papers SET importance = ?3, updated_at = ?4
         WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id, importance, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "文献 {paper_id} 在项目 {project_id} 中的成员关系"
        )));
    }
    connection.execute(
        "DELETE FROM project_paper_modules WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id],
    )?;
    let mut module_statement = connection.prepare_cached(
        "INSERT INTO project_paper_modules(project_id, paper_id, module_id, evidence_lane_id)
         VALUES (?1, ?2, ?3, ?4)",
    )?;
    for module in modules {
        module_statement.execute(params![
            project_id,
            paper_id,
            module.module_id,
            module.lane_id
        ])?;
    }
    replace_project_paper_tags(connection, project_id, paper_id, tags, now)
}

pub fn replace_project_paper_tags(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    tags: &[String],
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM project_paper_tags WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id],
    )?;
    let mut statement = connection.prepare_cached(
        "INSERT INTO project_paper_tags(project_id, paper_id, tag, sort_order, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
    )?;
    for (index, tag) in tags.iter().enumerate() {
        statement.execute(params![project_id, paper_id, tag, index as i64, now])?;
    }
    Ok(())
}

pub fn list_project_paper_tags(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<String>, AppError> {
    let mut statement = connection.prepare(
        "SELECT tag FROM project_paper_tags
         WHERE project_id = ?1
         GROUP BY tag
         ORDER BY COUNT(*) DESC, tag",
    )?;
    let tags = statement
        .query_map(params![project_id], |row| row.get(0))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(AppError::from)?;
    Ok(tags)
}

pub fn list_knowledge_entries(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<KnowledgeEntry>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, paper_id, entry_type, title, content_md, sort_order,
                is_promoted, created_at, updated_at, source_kind, source_item_key,
                source_attachment_key, source_page_index, source_page_label,
                source_annotation_key
         FROM knowledge_entries WHERE paper_id = ?1 ORDER BY sort_order, created_at",
    )?;
    let rows = statement.query_map(params![paper_id], knowledge_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn touch_paper_activity(
    connection: &Connection,
    paper_id: &str,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "UPDATE project_papers SET updated_at = ?2 WHERE paper_id = ?1",
        params![paper_id, now],
    )?;
    Ok(())
}

fn knowledge_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<KnowledgeEntry> {
    let source_kind = row.get::<_, String>(9)?;
    let source = if source_kind.is_empty() {
        None
    } else {
        let page_label = row.get::<_, String>(13)?;
        let annotation_key = row.get::<_, String>(14)?;
        Some(KnowledgeEntrySource {
            source_kind,
            item_key: row.get(10)?,
            attachment_key: row.get(11)?,
            page_index: row.get(12)?,
            page_label: (!page_label.is_empty()).then_some(page_label),
            annotation_key: (!annotation_key.is_empty()).then_some(annotation_key),
        })
    };
    Ok(KnowledgeEntry {
        id: row.get(0)?,
        paper_id: row.get(1)?,
        entry_type: row.get(2)?,
        title: row.get(3)?,
        content_md: row.get(4)?,
        sort_order: row.get(5)?,
        is_promoted: row.get::<_, i64>(6)? != 0,
        source,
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
    pub source: Option<&'a KnowledgeEntrySourceInput>,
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
            is_promoted, created_at, updated_at, source_kind, source_item_key,
            source_attachment_key, source_page_index, source_page_label,
            source_annotation_key
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            entry.id,
            entry.paper_id,
            entry.entry_type,
            entry.title,
            entry.content_md,
            entry.sort_order,
            entry.now,
            entry
                .source
                .map(|source| source.source_kind.as_str())
                .unwrap_or(""),
            entry
                .source
                .map(|source| source.item_key.as_str())
                .unwrap_or(""),
            entry
                .source
                .map(|source| source.attachment_key.as_str())
                .unwrap_or(""),
            entry.source.and_then(|source| source.page_index),
            entry
                .source
                .and_then(|source| source.page_label.as_deref())
                .unwrap_or(""),
            entry
                .source
                .and_then(|source| source.annotation_key.as_deref())
                .unwrap_or("")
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
        "SELECT id, title, content_md, note_kind, project_id, module_id, evidence_lane_id,
                sort_order, created_at, updated_at
         FROM standalone_notes ORDER BY sort_order, updated_at DESC",
    )?;
    let rows = statement.query_map([], |row| {
        Ok(StandaloneNote {
            id: row.get(0)?,
            title: row.get(1)?,
            content_md: row.get(2)?,
            note_kind: row.get(3)?,
            project_id: row.get(4)?,
            module_id: row.get(5)?,
            evidence_lane_id: row.get(6)?,
            links: Vec::new(),
            references: Vec::new(),
            positions: Vec::new(),
            sort_order: row.get(7)?,
            created_at: row.get(8)?,
            updated_at: row.get(9)?,
        })
    })?;
    let mut notes = rows.collect::<Result<Vec<_>, _>>()?;
    for note in &mut notes {
        note.links = list_standalone_note_links(connection, &note.id)?;
        note.references = list_standalone_note_references(connection, &note.id)?;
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
    pub note_kind: &'a str,
    pub project_id: Option<&'a str>,
    pub module_id: Option<&'a str>,
    pub evidence_lane_id: Option<&'a str>,
    pub sort_order: i64,
    pub now: &'a str,
}

pub fn insert_standalone_note(
    connection: &Connection,
    note: NewStandaloneNote<'_>,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO standalone_notes(
           id, title, content_md, note_kind, project_id, module_id, evidence_lane_id,
           sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
        params![
            note.id,
            note.title,
            note.content_md,
            note.note_kind,
            note.project_id,
            note.module_id,
            note.evidence_lane_id,
            note.sort_order,
            note.now,
        ],
    )?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn update_standalone_note(
    connection: &Connection,
    id: &str,
    title: &str,
    content_md: &str,
    note_kind: &str,
    project_id: Option<&str>,
    module_id: Option<&str>,
    evidence_lane_id: Option<&str>,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE standalone_notes
         SET title = ?2, content_md = ?3, note_kind = ?4, project_id = ?5, module_id = ?6,
             evidence_lane_id = ?7, updated_at = ?8
         WHERE id = ?1",
        params![
            id,
            title,
            content_md,
            note_kind,
            project_id,
            module_id,
            evidence_lane_id,
            now
        ],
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

#[derive(Debug, Clone)]
pub struct ParsedStandaloneNoteReference {
    pub target_type: String,
    pub target_ref_id: String,
    pub label: String,
    pub occurrence_index: i64,
    pub start_offset: i64,
    pub end_offset: i64,
    pub context: String,
}

pub fn replace_standalone_note_references(
    connection: &Connection,
    note_id: &str,
    references: &[ParsedStandaloneNoteReference],
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM standalone_note_references WHERE source_note_id = ?1",
        params![note_id],
    )?;
    let mut statement = connection.prepare(
        "INSERT INTO standalone_note_references(
           id, source_note_id, target_type, target_ref_id, label, occurrence_index,
           start_offset, end_offset, context, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
    )?;
    for reference in references {
        statement.execute(params![
            uuid::Uuid::new_v4().to_string(),
            note_id,
            reference.target_type,
            reference.target_ref_id,
            reference.label,
            reference.occurrence_index,
            reference.start_offset,
            reference.end_offset,
            reference.context,
            now,
        ])?;
    }
    Ok(())
}

pub fn list_standalone_note_references(
    connection: &Connection,
    source_note_id: &str,
) -> Result<Vec<StandaloneNoteReference>, AppError> {
    query_standalone_note_references(
        connection,
        "WHERE reference.source_note_id = ?1 ORDER BY reference.occurrence_index",
        source_note_id,
    )
}

pub fn list_standalone_note_backlinks(
    connection: &Connection,
    target_type: &str,
    target_ref_id: &str,
) -> Result<Vec<StandaloneNoteReference>, AppError> {
    let mut statement = connection.prepare(&format!(
        "{} WHERE reference.target_type = ?1 AND reference.target_ref_id = ?2
         ORDER BY source.updated_at DESC, reference.occurrence_index",
        standalone_note_reference_select()
    ))?;
    let rows = statement.query_map(
        params![target_type, target_ref_id],
        standalone_note_reference_from_row,
    )?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn query_standalone_note_references(
    connection: &Connection,
    clause: &str,
    value: &str,
) -> Result<Vec<StandaloneNoteReference>, AppError> {
    let mut statement =
        connection.prepare(&format!("{} {clause}", standalone_note_reference_select()))?;
    let rows = statement.query_map(params![value], standalone_note_reference_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn standalone_note_reference_select() -> &'static str {
    "SELECT reference.id, reference.source_note_id, source.title,
            reference.target_type, reference.target_ref_id, reference.label,
            reference.occurrence_index, reference.start_offset, reference.end_offset,
            reference.context,
            CASE reference.target_type
              WHEN 'paper' THEN (SELECT title FROM papers WHERE id = reference.target_ref_id)
              WHEN 'note' THEN (SELECT title FROM standalone_notes WHERE id = reference.target_ref_id)
              WHEN 'knowledge' THEN (SELECT title FROM knowledge_entries WHERE id = reference.target_ref_id)
              WHEN 'module' THEN (SELECT name FROM modules WHERE id = reference.target_ref_id)
            END
     FROM standalone_note_references reference
     JOIN standalone_notes source ON source.id = reference.source_note_id"
}

fn standalone_note_reference_from_row(
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<StandaloneNoteReference> {
    let target_title: Option<String> = row.get(10)?;
    Ok(StandaloneNoteReference {
        id: row.get(0)?,
        source_note_id: row.get(1)?,
        source_note_title: row.get(2)?,
        target_type: row.get(3)?,
        target_ref_id: row.get(4)?,
        label: row.get(5)?,
        occurrence_index: row.get(6)?,
        start_offset: row.get(7)?,
        end_offset: row.get(8)?,
        context: row.get(9)?,
        target_exists: target_title.is_some(),
        target_title: target_title.unwrap_or_default(),
    })
}

pub fn delete_standalone_note(connection: &Connection, id: &str) -> Result<(), AppError> {
    if connection.execute("DELETE FROM standalone_notes WHERE id = ?1", params![id])? == 0 {
        return Err(AppError::NotFound(format!("独立笔记 {id}")));
    }
    Ok(())
}
