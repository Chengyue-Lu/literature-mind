use std::path::PathBuf;

use rusqlite::{params, Connection, OptionalExtension};
use uuid::Uuid;

use crate::error::AppError;
use crate::models::library::PaperAttachment;
use crate::models::sync::RefreshTarget;
use crate::zotero::parser::LibraryPaperData;

pub struct LocalPaperStatus {
    pub paper_id: Option<String>,
    pub in_current_project: bool,
    pub other_project_count: i64,
}

pub fn refresh_target(connection: &Connection, paper_id: &str) -> Result<RefreshTarget, AppError> {
    connection
        .query_row(
            "SELECT id, zotero_item_key FROM papers WHERE id = ?1",
            params![paper_id],
            |row| {
                Ok(RefreshTarget {
                    paper_id: row.get(0)?,
                    item_key: row.get(1)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("文献 {paper_id}")))
}

pub fn project_refresh_targets(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<RefreshTarget>, AppError> {
    let mut statement = connection.prepare(
        "SELECT p.id, p.zotero_item_key
         FROM project_papers pp JOIN papers p ON p.id = pp.paper_id
         WHERE pp.project_id = ?1 ORDER BY p.title",
    )?;
    let rows = statement.query_map(params![project_id], |row| {
        Ok(RefreshTarget {
            paper_id: row.get(0)?,
            item_key: row.get(1)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn paper_rebind_metadata(
    connection: &Connection,
    paper_id: &str,
) -> Result<(String, String, Option<i64>), AppError> {
    connection
        .query_row(
            "SELECT title, doi, year FROM papers WHERE id = ?1",
            params![paper_id],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("文献 {paper_id}")))
}

pub fn mark_paper_missing(
    connection: &Connection,
    paper_id: &str,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE papers SET source_state = 'missing', refreshed_at = ?2 WHERE id = ?1",
        params![paper_id, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("文献 {paper_id}")));
    }
    Ok(())
}

pub fn rebind_item_key(
    connection: &Connection,
    paper_id: &str,
    new_item_key: &str,
) -> Result<(), AppError> {
    let conflict: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM papers WHERE id <> ?1 AND zotero_item_key = ?2)",
        params![paper_id, new_item_key],
        |row| row.get(0),
    )?;
    if conflict {
        return Err(AppError::Validation(
            "该 Zotero 条目已绑定到另一条本地文献".to_string(),
        ));
    }
    let changed = connection.execute(
        "UPDATE papers SET zotero_item_key = ?2 WHERE id = ?1",
        params![paper_id, new_item_key],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("文献 {paper_id}")));
    }
    Ok(())
}

pub fn local_paper_status(
    connection: &Connection,
    item_key: &str,
    project_id: &str,
) -> Result<LocalPaperStatus, AppError> {
    let paper_id: Option<String> = connection
        .query_row(
            "SELECT id FROM papers
             WHERE zotero_library_type = 'user'
               AND zotero_library_id = '0'
               AND zotero_item_key = ?1",
            params![item_key],
            |row| row.get(0),
        )
        .optional()?;
    let Some(id) = paper_id else {
        return Ok(LocalPaperStatus {
            paper_id: None,
            in_current_project: false,
            other_project_count: 0,
        });
    };
    let (in_current_project, other_project_count): (bool, i64) = connection.query_row(
        "SELECT
            EXISTS(SELECT 1 FROM project_papers WHERE project_id = ?1 AND paper_id = ?2),
            (SELECT COUNT(*) FROM project_papers WHERE project_id <> ?1 AND paper_id = ?2)",
        params![project_id, id],
        |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    Ok(LocalPaperStatus {
        paper_id: Some(id),
        in_current_project,
        other_project_count,
    })
}

pub fn upsert_paper(
    connection: &Connection,
    paper: &LibraryPaperData,
    now: &str,
) -> Result<(String, bool), AppError> {
    let existing: Option<String> = connection
        .query_row(
            "SELECT id FROM papers
             WHERE zotero_library_type = 'user' AND zotero_library_id = '0'
               AND zotero_item_key = ?1",
            params![paper.item_key],
            |row| row.get(0),
        )
        .optional()?;
    let created = existing.is_none();
    let id = existing.unwrap_or_else(|| Uuid::new_v4().to_string());
    let tags_json = serde_json::to_string(&paper.tags)
        .map_err(|error| AppError::ZoteroData(error.to_string()))?;
    let collections_json = serde_json::to_string(&paper.collection_paths)
        .map_err(|error| AppError::ZoteroData(error.to_string()))?;
    let impact_factor_value = paper
        .impact_factor
        .as_ref()
        .map(|metric| metric.value.as_str())
        .unwrap_or_default();
    let journal_quartile = paper
        .quartile
        .as_ref()
        .map(|metric| metric.value.as_str())
        .unwrap_or_default();
    let journal_metric_raw = [
        paper
            .impact_factor
            .as_ref()
            .map(|metric| format!("{}: {}", metric.label, metric.value)),
        paper
            .quartile
            .as_ref()
            .map(|metric| format!("{}: {}", metric.label, metric.value)),
    ]
    .into_iter()
    .flatten()
    .collect::<Vec<_>>()
    .join("\n");
    let version = paper.version.and_then(|value| i64::try_from(value).ok());

    connection.execute(
        "INSERT INTO papers(
            id, zotero_library_type, zotero_library_id, zotero_item_key,
            zotero_version, item_type, title, short_title, date_text, year,
            publication_title, volume, issue, pages, doi, url, abstract_note,
            creators_display, tags_json, collections_json, extra_raw,
            impact_factor_value, impact_factor_year, journal_quartile,
            journal_metric_raw, reading_level, source_state,
            zotero_date_added, zotero_date_modified, imported_at, refreshed_at
         ) VALUES (
            ?1, 'user', '0', ?2, ?3, ?4, ?5, ?6, ?7, ?8,
            ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19,
            ?20, '', ?21, ?22, 0, 'available', ?23, ?24, ?25, ?25
         )
         ON CONFLICT(zotero_library_type, zotero_library_id, zotero_item_key)
         DO UPDATE SET
            zotero_version = excluded.zotero_version,
            item_type = excluded.item_type,
            title = excluded.title,
            short_title = excluded.short_title,
            date_text = excluded.date_text,
            year = excluded.year,
            publication_title = excluded.publication_title,
            volume = excluded.volume,
            issue = excluded.issue,
            pages = excluded.pages,
            doi = excluded.doi,
            url = excluded.url,
            abstract_note = excluded.abstract_note,
            creators_display = excluded.creators_display,
            tags_json = excluded.tags_json,
            collections_json = excluded.collections_json,
            extra_raw = excluded.extra_raw,
            impact_factor_value = excluded.impact_factor_value,
            journal_quartile = excluded.journal_quartile,
            journal_metric_raw = excluded.journal_metric_raw,
            source_state = 'available',
            zotero_date_added = excluded.zotero_date_added,
            zotero_date_modified = excluded.zotero_date_modified,
            refreshed_at = excluded.refreshed_at",
        params![
            id,
            paper.item_key,
            version,
            paper.item_type,
            paper.title,
            paper.short_title,
            paper.date_text,
            paper.year,
            paper.publication_title,
            paper.volume,
            paper.issue,
            paper.pages,
            paper.doi,
            paper.url,
            paper.abstract_note,
            paper.creators_display,
            tags_json,
            collections_json,
            paper.extra_raw,
            impact_factor_value,
            journal_quartile,
            journal_metric_raw,
            paper.zotero_date_added,
            paper.zotero_date_modified,
            now,
        ],
    )?;
    Ok((id, created))
}

pub fn replace_creators(
    connection: &Connection,
    paper_id: &str,
    paper: &LibraryPaperData,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM paper_creators WHERE paper_id = ?1",
        params![paper_id],
    )?;
    for (sort_order, creator) in paper.creators.iter().enumerate() {
        connection.execute(
            "INSERT INTO paper_creators(
                id, paper_id, creator_type, first_name, last_name,
                single_field_name, sort_order
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                Uuid::new_v4().to_string(),
                paper_id,
                creator.creator_type,
                creator.first_name,
                creator.last_name,
                creator.single_field_name,
                sort_order as i64,
            ],
        )?;
    }
    Ok(())
}

pub fn replace_attachments(
    connection: &Connection,
    paper_id: &str,
    paper: &LibraryPaperData,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM attachments WHERE paper_id = ?1",
        params![paper_id],
    )?;
    for attachment in &paper.attachments {
        connection.execute(
            "INSERT INTO attachments(
                id, paper_id, zotero_attachment_key, title, filename,
                content_type, link_mode, local_path_cache, is_primary,
                source_state, refreshed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'available', ?10)",
            params![
                Uuid::new_v4().to_string(),
                paper_id,
                attachment.item_key,
                attachment.title,
                attachment.filename,
                attachment.content_type,
                attachment.link_mode,
                attachment.local_path,
                i64::from(attachment.is_primary),
                now,
            ],
        )?;
    }
    Ok(())
}

pub fn replace_zotero_notes(
    connection: &Connection,
    paper_id: &str,
    paper: &LibraryPaperData,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM zotero_notes WHERE paper_id = ?1",
        params![paper_id],
    )?;
    for note in &paper.notes {
        connection.execute(
            "INSERT INTO zotero_notes(
                id, paper_id, zotero_note_key, zotero_version,
                html_raw, plain_text, refreshed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                Uuid::new_v4().to_string(),
                paper_id,
                note.item_key,
                note.version.and_then(|value| i64::try_from(value).ok()),
                note.html_raw,
                note.plain_text,
                now,
            ],
        )?;
    }
    Ok(())
}

pub fn upsert_project_membership(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    importance: i64,
    project_role: &str,
    now: &str,
) -> Result<bool, AppError> {
    let existed: bool = connection.query_row(
        "SELECT EXISTS(
            SELECT 1 FROM project_papers WHERE project_id = ?1 AND paper_id = ?2
         )",
        params![project_id, paper_id],
        |row| row.get(0),
    )?;
    connection.execute(
        "INSERT INTO project_papers(
            project_id, paper_id, importance, project_role, added_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT(project_id, paper_id) DO UPDATE SET
            importance = excluded.importance,
            project_role = excluded.project_role,
            updated_at = excluded.updated_at",
        params![project_id, paper_id, importance, project_role, now],
    )?;
    Ok(!existed)
}

pub fn replace_project_modules(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    module_ids: &[String],
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM project_paper_modules WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id],
    )?;
    for module_id in module_ids {
        connection.execute(
            "INSERT INTO project_paper_modules(project_id, paper_id, module_id)
             VALUES (?1, ?2, ?3)",
            params![project_id, paper_id, module_id],
        )?;
    }
    Ok(())
}

pub fn replace_project_tags(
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
        statement.execute(params![project_id, paper_id, tag.trim(), index as i64, now])?;
    }
    Ok(())
}

pub fn ensure_paper_graph_node(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    module_ids: &[String],
    now: &str,
) -> Result<(), AppError> {
    let count: i64 = connection.query_row(
        "SELECT COUNT(*) FROM project_papers WHERE project_id = ?1",
        params![project_id],
        |row| row.get(0),
    )?;
    let index = count.saturating_sub(1);
    let (x, y) = if let Some(module_id) = module_ids.first() {
        let center: (f64, f64) = connection
            .query_row(
                "SELECT x, y FROM graph_nodes
                 WHERE project_id = ?1 AND node_type = 'module' AND node_ref_id = ?2",
                params![project_id, module_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap_or((0.0, 0.0));
        let sibling_count: i64 = connection.query_row(
            "SELECT COUNT(*) FROM project_paper_modules WHERE module_id = ?1",
            params![module_id],
            |row| row.get(0),
        )?;
        let sibling_index = sibling_count.saturating_sub(1);
        let ring = sibling_index / 8;
        let slot = sibling_index % 8;
        let radius = 115.0 + ring as f64 * 70.0;
        let angle = std::f64::consts::TAU * slot as f64 / 8.0 + ring as f64 * 0.2;
        (
            center.0 + angle.cos() * radius,
            center.1 + angle.sin() * radius,
        )
    } else {
        (
            -300.0 + (index % 5) as f64 * 150.0,
            190.0 + (index / 5) as f64 * 120.0,
        )
    };
    connection.execute(
        "INSERT OR IGNORE INTO graph_nodes(
            project_id, node_type, node_ref_id, x, y,
            pinned, collapsed, hidden, updated_at
         ) VALUES (?1, 'paper', ?2, ?3, ?4, 0, 0, 0, ?5)",
        params![project_id, paper_id, x, y, now],
    )?;
    Ok(())
}

pub fn list_attachments(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<PaperAttachment>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, paper_id, title, filename, content_type,
                local_path_cache <> '', is_primary
         FROM attachments WHERE paper_id = ?1
         ORDER BY is_primary DESC, filename, id",
    )?;
    let rows = statement.query_map(params![paper_id], |row| {
        Ok(PaperAttachment {
            id: row.get(0)?,
            paper_id: row.get(1)?,
            title: row.get(2)?,
            filename: row.get(3)?,
            content_type: row.get(4)?,
            local_path_available: row.get(5)?,
            is_primary: row.get(6)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn attachment_path(connection: &Connection, attachment_id: &str) -> Result<PathBuf, AppError> {
    let path: Option<String> = connection
        .query_row(
            "SELECT local_path_cache FROM attachments WHERE id = ?1",
            params![attachment_id],
            |row| row.get(0),
        )
        .optional()?;
    let path = path.ok_or_else(|| AppError::NotFound(format!("附件 {attachment_id}")))?;
    if path.trim().is_empty() {
        return Err(AppError::NotFound("Zotero 未返回附件本地路径".to_string()));
    }
    Ok(PathBuf::from(path))
}

pub fn remove_from_project(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
) -> Result<(), AppError> {
    connection.execute(
        "DELETE FROM graph_nodes
         WHERE project_id = ?1 AND node_type = 'paper' AND node_ref_id = ?2",
        params![project_id, paper_id],
    )?;
    let changed = connection.execute(
        "DELETE FROM project_papers WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "项目 {project_id} 中的文献 {paper_id}"
        )));
    }
    Ok(())
}

pub fn update_project_importance(
    connection: &Connection,
    project_id: &str,
    paper_id: &str,
    importance: i64,
    now: &str,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE project_papers SET importance = ?3, updated_at = ?4
         WHERE project_id = ?1 AND paper_id = ?2",
        params![project_id, paper_id, importance, now],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!(
            "项目 {project_id} 中的文献 {paper_id}"
        )));
    }
    Ok(())
}

pub fn update_reading_level(
    connection: &Connection,
    paper_id: &str,
    reading_level: i64,
) -> Result<(), AppError> {
    let changed = connection.execute(
        "UPDATE papers SET reading_level = ?2 WHERE id = ?1",
        params![paper_id, reading_level],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound(format!("文献 {paper_id}")));
    }
    Ok(())
}
