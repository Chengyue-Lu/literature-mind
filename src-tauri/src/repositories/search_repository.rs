use rusqlite::types::Value;
use rusqlite::{params_from_iter, Connection};

use crate::error::AppError;
use crate::models::local_search::{RecentPaper, SearchRequest, SearchResult};

pub fn list_recent_papers(
    connection: &Connection,
    limit: i64,
) -> Result<Vec<RecentPaper>, AppError> {
    let mut statement = connection.prepare(
        "WITH paper_activity AS (
           SELECT paper_id, MAX(updated_at) AS updated_at
           FROM (
             SELECT paper_id, updated_at FROM project_papers
             UNION ALL SELECT paper_id, updated_at FROM knowledge_entries
             UNION ALL SELECT paper_id, updated_at FROM notes
           )
           GROUP BY paper_id
         )
         SELECT p.id, p.title,
                COALESCE((
                  SELECT recent.title || CASE WHEN recent.content_md = '' THEN '' ELSE ' · ' || substr(recent.content_md, 1, 140) END
                  FROM (
                    SELECT title, content_md, updated_at FROM notes WHERE paper_id = p.id
                    UNION ALL
                    SELECT title, content_md, updated_at FROM knowledge_entries WHERE paper_id = p.id
                  ) recent
                  ORDER BY recent.updated_at DESC LIMIT 1
                ), NULLIF(p.creators_display, ''), NULLIF(p.publication_title, ''), '打开论文工作台'),
                GROUP_CONCAT(DISTINCT pp.project_id), activity.updated_at
         FROM paper_activity activity
         JOIN papers p ON p.id = activity.paper_id
         JOIN project_papers pp ON pp.paper_id = p.id
         GROUP BY p.id, p.title, p.creators_display, p.publication_title, activity.updated_at
         ORDER BY activity.updated_at DESC
         LIMIT ?1",
    )?;
    let rows = statement.query_map([limit.clamp(1, 20)], |row| {
        Ok(RecentPaper {
            paper_id: row.get(0)?,
            title: row.get(1)?,
            snippet: row.get(2)?,
            project_ids: row
                .get::<_, String>(3)?
                .split(',')
                .filter(|value| !value.is_empty())
                .map(ToString::to_string)
                .collect(),
            updated_at: row.get(4)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn search(
    connection: &Connection,
    request: &SearchRequest,
) -> Result<Vec<SearchResult>, AppError> {
    let query = request.query.trim();
    let use_fts = query.chars().count() >= 3;
    let mut values = Vec::<Value>::new();
    let mut where_parts = Vec::<String>::new();
    let from = if use_fts {
        let parameter = bind(&mut values, Value::Text(fts_query(query)));
        where_parts.push(format!("search_fts MATCH {parameter}"));
        "search_fts JOIN search_documents sd ON sd.rowid = search_fts.rowid"
    } else {
        let pattern = format!("%{}%", escape_like(query));
        let title = bind(&mut values, Value::Text(pattern.clone()));
        let body = bind(&mut values, Value::Text(pattern.clone()));
        let keywords = bind(&mut values, Value::Text(pattern));
        where_parts.push(format!(
            "(sd.title LIKE {title} ESCAPE '\\' OR sd.body LIKE {body} ESCAPE '\\' OR sd.keywords LIKE {keywords} ESCAPE '\\')"
        ));
        "search_documents sd"
    };

    if !request.entity_types.is_empty() {
        let placeholders = request
            .entity_types
            .iter()
            .map(|value| bind(&mut values, Value::Text(value.clone())))
            .collect::<Vec<_>>()
            .join(",");
        where_parts.push(format!("sd.entity_type IN ({placeholders})"));
    }
    match request.scope.as_str() {
        "current_project" => {
            let project_id = request
                .current_project_id
                .as_deref()
                .ok_or_else(|| AppError::Validation("当前项目搜索缺少项目 ID".to_string()))?;
            add_project_scope(&mut where_parts, &mut values, project_id);
        }
        "current_paper" => {
            let paper_id = request
                .current_paper_id
                .as_deref()
                .ok_or_else(|| AppError::Validation("当前文献搜索缺少文献 ID".to_string()))?;
            let parameter = bind(&mut values, Value::Text(paper_id.to_string()));
            where_parts.push(format!("sd.paper_id = {parameter}"));
        }
        "all_projects" => {}
        _ => return Err(AppError::Validation("未知搜索作用域".to_string())),
    }
    if let Some(project_id) = request.project_id.as_deref() {
        add_project_scope(&mut where_parts, &mut values, project_id);
    }
    if let Some(module_id) = request.module_id.as_deref() {
        let parameter = bind(&mut values, Value::Text(module_id.to_string()));
        let note_parameter = bind(&mut values, Value::Text(module_id.to_string()));
        where_parts.push(format!(
            "(EXISTS(SELECT 1 FROM project_paper_modules ppm
                     WHERE ppm.module_id = {parameter} AND ppm.paper_id = sd.paper_id)
              OR (sd.entity_type = 'standalone_note' AND EXISTS(
                SELECT 1 FROM standalone_notes sn
                WHERE sn.id = sd.entity_id AND sn.module_id = {note_parameter}
              )))"
        ));
    }
    if let Some(level) = request.reading_level {
        let parameter = bind(&mut values, Value::Integer(level));
        where_parts.push(format!("p.reading_level = {parameter}"));
    }
    if let Some(importance) = request.importance {
        let parameter = bind(&mut values, Value::Integer(importance));
        where_parts.push(format!(
            "EXISTS(SELECT 1 FROM project_papers pp WHERE pp.paper_id = sd.paper_id AND pp.importance = {parameter})"
        ));
    }
    if let Some(tag) = request
        .project_tag
        .as_deref()
        .filter(|value| !value.is_empty())
    {
        let parameter = bind(&mut values, Value::Text(tag.to_string()));
        where_parts.push(format!(
            "EXISTS(SELECT 1 FROM project_paper_tags ppt WHERE ppt.paper_id = sd.paper_id AND ppt.tag = {parameter})"
        ));
    }
    if let Some(year) = request.year_from {
        let parameter = bind(&mut values, Value::Integer(year));
        where_parts.push(format!("p.year >= {parameter}"));
    }
    if let Some(year) = request.year_to {
        let parameter = bind(&mut values, Value::Integer(year));
        where_parts.push(format!("p.year <= {parameter}"));
    }
    if let Some(publication) = request
        .publication_title
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        let parameter = bind(
            &mut values,
            Value::Text(format!("%{}%", escape_like(publication.trim()))),
        );
        where_parts.push(format!("p.publication_title LIKE {parameter} ESCAPE '\\'"));
    }
    if let Some(relation_type) = request
        .relation_type
        .as_deref()
        .filter(|value| !value.is_empty())
    {
        let parameter = bind(&mut values, Value::Text(relation_type.to_string()));
        where_parts.push(format!(
            "sd.entity_type = 'relation' AND EXISTS(
               SELECT 1 FROM paper_relations r WHERE r.id = sd.entity_id AND r.relation_type = {parameter}
             )"
        ));
    }

    let snippet_query = bind(&mut values, Value::Text(query.to_string()));
    let matched_title_query = bind(&mut values, Value::Text(query.to_string()));
    let matched_body_query = bind(&mut values, Value::Text(query.to_string()));
    let current_project = request.current_project_id.clone().unwrap_or_default();
    let current_project_empty = bind(&mut values, Value::Text(current_project.clone()));
    let current_project_match = bind(&mut values, Value::Text(current_project));
    let query_lower = query.to_lowercase();
    let exact_query = bind(&mut values, Value::Text(query_lower.clone()));
    let prefix_query = bind(&mut values, Value::Text(format!("{query_lower}%")));
    let limit = bind(&mut values, Value::Integer(request.limit.clamp(1, 100) + 1));
    let offset = bind(&mut values, Value::Integer(request.offset.max(0)));

    let score = if use_fts {
        "bm25(search_fts, 8.0, 2.0, 1.0)"
    } else {
        "0.0"
    };
    let snippet = if use_fts {
        format!(
            "CASE WHEN instr(lower(sd.title), lower({snippet_query})) > 0 THEN sd.title
              ELSE snippet(search_fts, 1, '【', '】', '…', 24) END"
        )
    } else {
        format!("CASE WHEN instr(lower(sd.title), lower({snippet_query})) > 0 THEN sd.title ELSE substr(sd.body, 1, 180) END")
    };

    let sql = format!(
        "SELECT sd.entity_type, sd.entity_id, sd.paper_id,
                COALESCE(p.title, ''),
                COALESCE(NULLIF(sd.title, ''), substr(sd.body, 1, 80)),
                {snippet},
                CASE WHEN instr(lower(sd.title), lower({matched_title_query})) > 0 THEN 'title'
                     WHEN instr(lower(sd.body), lower({matched_body_query})) > 0 THEN 'body'
                     ELSE 'keywords' END,
                COALESCE((SELECT GROUP_CONCAT(pp.project_id) FROM project_papers pp
                          WHERE pp.paper_id = sd.paper_id), sd.project_id, ''),
                CASE WHEN {current_project_empty} = '' THEN 0 ELSE (
                  sd.project_id = {current_project_match} OR EXISTS(
                    SELECT 1 FROM project_papers pp
                    WHERE pp.paper_id = sd.paper_id AND pp.project_id = {current_project_match}
                  )
                ) END,
                CASE WHEN lower(sd.title) = {exact_query} THEN -1000.0
                     WHEN lower(sd.title) LIKE {prefix_query} THEN -500.0
                     ELSE {score} + CASE sd.entity_type
                       WHEN 'paper' THEN 0 WHEN 'knowledge_entry' THEN 10
                       WHEN 'note' THEN 20 WHEN 'standalone_note' THEN 20
                       WHEN 'zotero_note' THEN 25 ELSE 30 END END AS rank_score
         FROM {from}
         LEFT JOIN papers p ON p.id = sd.paper_id
         WHERE {where_clause}
         ORDER BY rank_score, sd.updated_at DESC
         LIMIT {limit} OFFSET {offset}",
        where_clause = where_parts.join(" AND "),
    );

    let mut statement = connection.prepare(&sql)?;
    let rows = statement.query_map(params_from_iter(values.iter()), |row| {
        Ok(SearchResult {
            entity_type: row.get(0)?,
            entity_id: row.get(1)?,
            paper_id: row.get(2)?,
            paper_title: row.get(3)?,
            title: row.get(4)?,
            snippet: row.get(5)?,
            matched_field: row.get(6)?,
            project_ids: row
                .get::<_, String>(7)?
                .split(',')
                .filter(|value| !value.is_empty())
                .map(ToString::to_string)
                .collect(),
            in_current_project: row.get::<_, i64>(8)? != 0,
            score: row.get(9)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn add_project_scope(parts: &mut Vec<String>, values: &mut Vec<Value>, project_id: &str) {
    let direct = bind(values, Value::Text(project_id.to_string()));
    let scoped_note = bind(values, Value::Text(project_id.to_string()));
    let endpoint = bind(values, Value::Text(project_id.to_string()));
    let scope = bind(values, Value::Text(project_id.to_string()));
    parts.push(format!(
        "(EXISTS(SELECT 1 FROM project_papers pp
                  WHERE pp.project_id = {direct} AND pp.paper_id = sd.paper_id)
          OR sd.project_id = {scoped_note}
          OR (sd.entity_type = 'relation' AND EXISTS(
            SELECT 1 FROM paper_relations r
            JOIN project_papers pp ON pp.project_id = {endpoint}
             AND (pp.paper_id = r.source_paper_id OR pp.paper_id = r.target_paper_id)
            WHERE r.id = sd.entity_id AND (r.scope_project_id IS NULL OR r.scope_project_id = {scope})
          )))"
    ));
}

fn bind(values: &mut Vec<Value>, value: Value) -> String {
    values.push(value);
    format!("?{}", values.len())
}

fn fts_query(query: &str) -> String {
    format!("\"{}\"", query.replace('"', "\"\""))
}

fn escape_like(query: &str) -> String {
    query
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

pub fn rebuild(connection: &Connection) -> Result<i64, AppError> {
    connection.execute("DELETE FROM search_documents", [])?;
    connection.execute_batch(
        "INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
         SELECT 'paper', id, id, title, abstract_note,
                creators_display || ' ' || publication_title || ' ' || doi || ' ' || tags_json || ' ' || collections_json,
                refreshed_at FROM papers;
         INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
         SELECT 'knowledge_entry', id, paper_id, title, content_md, entry_type, updated_at FROM knowledge_entries;
         INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
         SELECT 'note', id, paper_id, title, content_md, note_type, updated_at FROM notes;
         INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
         SELECT 'zotero_note', id, paper_id, 'Zotero Note', plain_text, zotero_note_key, refreshed_at FROM zotero_notes;
         INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
         SELECT 'standalone_note', id, NULL, project_id, title, content_md,
                '独立笔记 standalone note', updated_at FROM standalone_notes;
         INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
         SELECT 'relation', r.id, r.source_paper_id, r.scope_project_id,
                source.title || ' ' || r.relation_type || ' ' || target.title,
                r.description_md,
                r.relation_class || ' ' || r.relation_type || ' ' || r.evidence_location || ' ' || r.custom_label,
                r.updated_at
         FROM paper_relations r
         JOIN papers source ON source.id = r.source_paper_id
         JOIN papers target ON target.id = r.target_paper_id;",
    )?;
    connection
        .query_row("SELECT COUNT(*) FROM search_documents", [], |row| {
            row.get(0)
        })
        .map_err(AppError::from)
}
