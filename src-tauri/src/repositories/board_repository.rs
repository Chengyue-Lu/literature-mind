use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppError;
use crate::models::board::{
    ResearchAsset, ResearchBoard, ResearchBoardEdge, ResearchBoardItem, ResearchBoardItemSource,
    ResearchBoardSourceOption, ResearchBoardSummary, UpdateResearchBoardInput,
    UpdateResearchBoardItemInput, UpdateResearchBoardSourceInput,
};

pub fn list_boards(
    connection: &Connection,
    project_id: &str,
) -> Result<Vec<ResearchBoardSummary>, AppError> {
    let mut statement = connection.prepare(
        "SELECT board.id, board.project_id, board.module_id, board.name, board.description,
                board.template_type, COUNT(item.id), board.updated_at
         FROM research_boards board
         LEFT JOIN research_board_items item ON item.board_id = board.id
         WHERE board.project_id = ?1
         GROUP BY board.id
         ORDER BY board.sort_order, board.updated_at DESC",
    )?;
    let rows = statement.query_map(params![project_id], |row| {
        Ok(ResearchBoardSummary {
            id: row.get(0)?,
            project_id: row.get(1)?,
            module_id: row.get(2)?,
            name: row.get(3)?,
            description: row.get(4)?,
            template_type: row.get(5)?,
            item_count: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

pub fn get_board(connection: &Connection, board_id: &str) -> Result<ResearchBoard, AppError> {
    let mut board = connection
        .query_row(
            "SELECT id, project_id, module_id, name, description, template_type,
                    pan_x, pan_y, zoom, updated_at
             FROM research_boards WHERE id = ?1",
            params![board_id],
            |row| {
                Ok(ResearchBoard {
                    id: row.get(0)?,
                    project_id: row.get(1)?,
                    module_id: row.get(2)?,
                    name: row.get(3)?,
                    description: row.get(4)?,
                    template_type: row.get(5)?,
                    pan_x: row.get(6)?,
                    pan_y: row.get(7)?,
                    zoom: row.get(8)?,
                    items: Vec::new(),
                    edges: Vec::new(),
                    updated_at: row.get(9)?,
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("空间研究板 {board_id}")))?;
    board.items = list_items(connection, board_id)?;
    board.edges = list_edges(connection, board_id)?;
    Ok(board)
}

#[allow(clippy::too_many_arguments)]
pub fn insert_board(
    connection: &Connection,
    id: &str,
    project_id: &str,
    module_id: Option<&str>,
    name: &str,
    description: &str,
    template_type: &str,
    sort_order: i64,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO research_boards(
           id, project_id, module_id, name, description, template_type, sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![id, project_id, module_id, name, description, template_type, sort_order, now],
    )?;
    Ok(())
}

pub fn next_board_sort_order(connection: &Connection, project_id: &str) -> Result<i64, AppError> {
    connection
        .query_row(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM research_boards WHERE project_id = ?1",
            params![project_id],
            |row| row.get(0),
        )
        .map_err(AppError::from)
}

pub fn update_board(
    connection: &Connection,
    input: &UpdateResearchBoardInput,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE research_boards
         SET module_id = ?2, name = ?3, description = ?4, updated_at = ?5
         WHERE id = ?1",
        params![
            input.id,
            input.module_id,
            input.name,
            input.description,
            now
        ],
    )? == 0
    {
        return Err(AppError::NotFound(format!("空间研究板 {}", input.id)));
    }
    Ok(())
}

pub fn delete_board(connection: &Connection, board_id: &str) -> Result<(), AppError> {
    if connection.execute(
        "DELETE FROM research_boards WHERE id = ?1",
        params![board_id],
    )? == 0
    {
        return Err(AppError::NotFound(format!("空间研究板 {board_id}")));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn insert_item(
    connection: &Connection,
    id: &str,
    board_id: &str,
    item_type: &str,
    ref_id: Option<&str>,
    asset_id: Option<&str>,
    resource_kind: &str,
    resource_uri: &str,
    title: &str,
    body_md: &str,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    z_index: i64,
    parent_item_id: Option<&str>,
    layout_mode: &str,
    dock_order: i64,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO research_board_items(
           id, board_id, item_type, ref_id, asset_id, resource_kind, resource_uri, title, body_md,
           x, y, width, height, z_index, parent_item_id, layout_mode, dock_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?18)",
        params![
            id,
            board_id,
            item_type,
            ref_id,
            asset_id,
            resource_kind,
            resource_uri,
            title,
            body_md,
            x,
            y,
            width,
            height,
            z_index,
            parent_item_id,
            layout_mode,
            dock_order,
            now
        ],
    )?;
    Ok(())
}

pub fn find_reference_item(
    connection: &Connection,
    board_id: &str,
    item_type: &str,
    ref_id: &str,
) -> Result<Option<String>, AppError> {
    connection
        .query_row(
            "SELECT id FROM research_board_items
             WHERE board_id = ?1 AND item_type = ?2 AND ref_id = ?3",
            params![board_id, item_type, ref_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(AppError::from)
}

pub fn update_item(
    connection: &Connection,
    input: &UpdateResearchBoardItemInput,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE research_board_items
         SET title = ?2, body_md = ?3, x = ?4, y = ?5, width = ?6, height = ?7,
             z_index = ?8, parent_item_id = ?9, layout_mode = ?10, dock_order = ?11,
             updated_at = ?12
         WHERE id = ?1",
        params![
            input.id,
            input.title,
            input.body_md,
            input.x,
            input.y,
            input.width,
            input.height,
            input.z_index,
            input.parent_item_id,
            input.layout_mode,
            input.dock_order,
            now
        ],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板条目 {}", input.id)));
    }
    connection.execute(
        "UPDATE research_boards SET updated_at = ?2
         WHERE id = (SELECT board_id FROM research_board_items WHERE id = ?1)",
        params![input.id, now],
    )?;
    Ok(())
}

pub fn delete_item(connection: &Connection, item_id: &str) -> Result<(), AppError> {
    if connection.execute(
        "DELETE FROM research_board_items WHERE id = ?1",
        params![item_id],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板条目 {item_id}")));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn insert_item_source(
    connection: &Connection,
    id: &str,
    board_id: &str,
    board_item_id: &str,
    source_type: &str,
    source_id: &str,
    source_kind: &str,
    snapshot_title: &str,
    snapshot_body_md: &str,
    sort_order: i64,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO research_board_item_sources(
           id, board_id, board_item_id, source_type, source_id, source_kind,
           snapshot_title, snapshot_body_md, sort_order, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
        params![
            id,
            board_id,
            board_item_id,
            source_type,
            source_id,
            source_kind,
            snapshot_title,
            snapshot_body_md,
            sort_order,
            now
        ],
    )?;
    Ok(())
}

pub fn find_item_source(
    connection: &Connection,
    board_id: &str,
    source_type: &str,
    source_id: &str,
) -> Result<Option<ResearchBoardItemSource>, AppError> {
    connection
        .query_row(
            &format!(
                "{} WHERE source.board_id = ?1 AND source.source_type = ?2 AND source.source_id = ?3",
                source_select()
            ),
            params![board_id, source_type, source_id],
            item_source_from_row,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn get_item_source(
    connection: &Connection,
    source_id: &str,
) -> Result<ResearchBoardItemSource, AppError> {
    connection
        .query_row(
            &format!("{} WHERE source.id = ?1", source_select()),
            params![source_id],
            item_source_from_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("研究板内容引用 {source_id}")))
}

pub fn update_item_source_frozen(
    connection: &Connection,
    id: &str,
    is_frozen: bool,
    snapshot_title: &str,
    snapshot_body_md: &str,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE research_board_item_sources
         SET is_frozen = ?2, snapshot_title = ?3, snapshot_body_md = ?4, updated_at = ?5
         WHERE id = ?1",
        params![
            id,
            i64::from(is_frozen),
            snapshot_title,
            snapshot_body_md,
            now
        ],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板内容引用 {id}")));
    }
    Ok(())
}

pub fn update_item_source_display(
    connection: &Connection,
    input: &UpdateResearchBoardSourceInput,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE research_board_item_sources
         SET snapshot_title = ?2, snapshot_body_md = ?3, sort_order = ?4,
             is_frozen = ?5, updated_at = ?6
         WHERE id = ?1",
        params![
            input.id,
            input.title,
            input.body_md,
            input.sort_order,
            i64::from(input.is_frozen),
            now
        ],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板内容引用 {}", input.id)));
    }
    connection.execute(
        "UPDATE research_boards SET updated_at = ?2
         WHERE id = (SELECT board_id FROM research_board_item_sources WHERE id = ?1)",
        params![input.id, now],
    )?;
    Ok(())
}

pub fn delete_item_source(connection: &Connection, id: &str) -> Result<(), AppError> {
    if connection.execute(
        "DELETE FROM research_board_item_sources WHERE id = ?1",
        params![id],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板内容引用 {id}")));
    }
    Ok(())
}

pub fn list_source_options(
    connection: &Connection,
    paper_id: &str,
) -> Result<Vec<ResearchBoardSourceOption>, AppError> {
    let mut statement = connection.prepare(
        "SELECT 'knowledge', id, paper_id,
                CASE WHEN TRIM(title) <> '' THEN title ELSE SUBSTR(content_md, 1, 80) END,
                content_md,
                entry_type,
                CASE entry_type
                  WHEN 'conclusion' THEN '结论'
                  WHEN 'reference_idea' THEN '参考思想'
                  WHEN 'method' THEN '方法'
                  WHEN 'data' THEN '数据/参数'
                  WHEN 'limitation' THEN '局限'
                  WHEN 'question' THEN '问题'
                  ELSE '关键条目'
                END,
                sort_order
         FROM knowledge_entries WHERE paper_id = ?1
         UNION ALL
         SELECT 'paper_note', id, paper_id,
                CASE WHEN TRIM(title) <> '' THEN title ELSE '论文笔记' END,
                content_md, 'paper_note', '论文笔记', 100000 + sort_order
         FROM notes WHERE paper_id = ?1
         ORDER BY 8, 2",
    )?;
    let rows = statement.query_map(params![paper_id], |row| {
        Ok(ResearchBoardSourceOption {
            source_type: row.get(0)?,
            source_id: row.get(1)?,
            paper_id: row.get(2)?,
            title: row.get(3)?,
            body_md: row.get(4)?,
            source_kind: row.get(5)?,
            kind_label: row.get(6)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

#[allow(clippy::too_many_arguments)]
pub fn insert_edge(
    connection: &Connection,
    id: &str,
    board_id: &str,
    source_item_id: &str,
    target_item_id: &str,
    relation_type: &str,
    label: &str,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO research_board_edges(
           id, board_id, source_item_id, target_item_id, relation_type, label, created_at, updated_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![id, board_id, source_item_id, target_item_id, relation_type, label, now],
    )?;
    Ok(())
}

pub fn delete_edge(connection: &Connection, edge_id: &str) -> Result<(), AppError> {
    if connection.execute(
        "DELETE FROM research_board_edges WHERE id = ?1",
        params![edge_id],
    )? == 0
    {
        return Err(AppError::NotFound(format!("研究板连接 {edge_id}")));
    }
    Ok(())
}

pub fn update_viewport(
    connection: &Connection,
    board_id: &str,
    pan_x: f64,
    pan_y: f64,
    zoom: f64,
    now: &str,
) -> Result<(), AppError> {
    if connection.execute(
        "UPDATE research_boards SET pan_x = ?2, pan_y = ?3, zoom = ?4, updated_at = ?5 WHERE id = ?1",
        params![board_id, pan_x, pan_y, zoom, now],
    )? == 0 {
        return Err(AppError::NotFound(format!("空间研究板 {board_id}")));
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn insert_asset(
    connection: &Connection,
    id: &str,
    content_hash: &str,
    relative_path: &str,
    mime_type: &str,
    size_bytes: i64,
    width: i64,
    height: i64,
    original_name: &str,
    now: &str,
) -> Result<(), AppError> {
    connection.execute(
        "INSERT INTO research_assets(
           id, content_hash, relative_path, mime_type, size_bytes, width, height, original_name, created_at
         ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![id, content_hash, relative_path, mime_type, size_bytes, width, height, original_name, now],
    )?;
    Ok(())
}

pub fn find_asset_by_content(
    connection: &Connection,
    content_hash: &str,
    size_bytes: i64,
    mime_type: &str,
) -> Result<Option<ResearchAsset>, AppError> {
    connection
        .query_row(
            "SELECT id, content_hash, mime_type, size_bytes, width, height, original_name, created_at
             FROM research_assets WHERE content_hash = ?1 AND size_bytes = ?2 AND mime_type = ?3",
            params![content_hash, size_bytes, mime_type],
            asset_from_row,
        )
        .optional()
        .map_err(AppError::from)
}

pub fn get_asset(connection: &Connection, asset_id: &str) -> Result<ResearchAsset, AppError> {
    connection
        .query_row(
            "SELECT id, content_hash, mime_type, size_bytes, width, height, original_name, created_at
             FROM research_assets WHERE id = ?1",
            params![asset_id],
            asset_from_row,
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("研究资产 {asset_id}")))
}

pub fn asset_relative_path(connection: &Connection, asset_id: &str) -> Result<String, AppError> {
    connection
        .query_row(
            "SELECT relative_path FROM research_assets WHERE id = ?1",
            params![asset_id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("研究资产 {asset_id}")))
}

fn asset_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ResearchAsset> {
    Ok(ResearchAsset {
        id: row.get(0)?,
        content_hash: row.get(1)?,
        mime_type: row.get(2)?,
        size_bytes: row.get(3)?,
        width: row.get(4)?,
        height: row.get(5)?,
        original_name: row.get(6)?,
        created_at: row.get(7)?,
    })
}

fn list_items(connection: &Connection, board_id: &str) -> Result<Vec<ResearchBoardItem>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, board_id, item_type, ref_id, asset_id, resource_kind, resource_uri, title, body_md,
                x, y, width, height, z_index, parent_item_id, layout_mode, dock_order, created_at, updated_at,
                CASE item_type
                  WHEN 'paper' THEN (SELECT title FROM papers WHERE id = ref_id)
                  WHEN 'note' THEN (SELECT title FROM standalone_notes WHERE id = ref_id)
                  WHEN 'knowledge' THEN
                    (SELECT CASE WHEN TRIM(title) <> '' THEN title ELSE SUBSTR(content_md, 1, 80) END
                     FROM knowledge_entries WHERE id = ref_id)
                END,
                CASE item_type
                  WHEN 'paper' THEN
                    (SELECT TRIM(
                       creators_display ||
                       CASE WHEN year IS NOT NULL THEN ' · ' || year ELSE '' END
                     ) FROM papers WHERE id = ref_id)
                  WHEN 'note' THEN (SELECT content_md FROM standalone_notes WHERE id = ref_id)
                  WHEN 'knowledge' THEN (SELECT content_md FROM knowledge_entries WHERE id = ref_id)
                END,
                CASE
                  WHEN ref_id IS NULL THEN 0
                  WHEN item_type = 'paper' THEN NOT EXISTS(SELECT 1 FROM papers WHERE id = ref_id)
                  WHEN item_type = 'note' THEN NOT EXISTS(SELECT 1 FROM standalone_notes WHERE id = ref_id)
                  WHEN item_type = 'knowledge' THEN NOT EXISTS(SELECT 1 FROM knowledge_entries WHERE id = ref_id)
                  ELSE 0
                END
         FROM research_board_items WHERE board_id = ?1 ORDER BY z_index, created_at",
    )?;
    let rows = statement.query_map(params![board_id], |row| {
        Ok(ResearchBoardItem {
            id: row.get(0)?,
            board_id: row.get(1)?,
            item_type: row.get(2)?,
            ref_id: row.get(3)?,
            asset_id: row.get(4)?,
            resource_kind: row.get(5)?,
            resource_uri: row.get(6)?,
            title: row.get(7)?,
            body_md: row.get(8)?,
            x: row.get(9)?,
            y: row.get(10)?,
            width: row.get(11)?,
            height: row.get(12)?,
            z_index: row.get(13)?,
            parent_item_id: row.get(14)?,
            layout_mode: row.get(15)?,
            dock_order: row.get(16)?,
            sources: Vec::new(),
            reference_title: row.get(19)?,
            reference_body_md: row.get(20)?,
            reference_missing: row.get::<_, i64>(21)? != 0,
            created_at: row.get(17)?,
            updated_at: row.get(18)?,
        })
    })?;
    let mut items = rows.collect::<Result<Vec<_>, _>>()?;
    let sources = list_item_sources(connection, board_id)?;
    for source in sources {
        if let Some(item) = items
            .iter_mut()
            .find(|item| item.id == source.board_item_id)
        {
            item.sources.push(source);
        }
    }
    Ok(items)
}

fn list_edges(connection: &Connection, board_id: &str) -> Result<Vec<ResearchBoardEdge>, AppError> {
    let mut statement = connection.prepare(
        "SELECT id, board_id, source_item_id, target_item_id, relation_type, label, created_at, updated_at
         FROM research_board_edges WHERE board_id = ?1 ORDER BY created_at, id",
    )?;
    let rows = statement.query_map(params![board_id], |row| {
        Ok(ResearchBoardEdge {
            id: row.get(0)?,
            board_id: row.get(1)?,
            source_item_id: row.get(2)?,
            target_item_id: row.get(3)?,
            relation_type: row.get(4)?,
            label: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn source_select() -> &'static str {
    "SELECT source.id, source.board_id, source.board_item_id, source.source_type, source.source_id,
            CASE
              WHEN source.source_type = 'knowledge' AND source.is_frozen = 0 THEN
                COALESCE((SELECT entry_type FROM knowledge_entries WHERE id = source.source_id), NULLIF(source.source_kind, ''), 'reference_idea')
              WHEN TRIM(source.source_kind) <> '' THEN source.source_kind
              WHEN source.source_type = 'paper_note' THEN 'paper_note'
              ELSE ''
            END,
            CASE source.source_type
              WHEN 'knowledge' THEN (SELECT paper_id FROM knowledge_entries WHERE id = source.source_id)
              WHEN 'paper_note' THEN (SELECT paper_id FROM notes WHERE id = source.source_id)
            END,
            CASE
              WHEN source.is_frozen = 1 THEN source.snapshot_title
              WHEN source.source_type = 'knowledge' THEN
                COALESCE((SELECT CASE WHEN TRIM(title) <> '' THEN title ELSE SUBSTR(content_md, 1, 80) END
                          FROM knowledge_entries WHERE id = source.source_id), source.snapshot_title)
              WHEN source.source_type = 'paper_note' THEN
                COALESCE((SELECT CASE WHEN TRIM(title) <> '' THEN title ELSE '论文笔记' END
                          FROM notes WHERE id = source.source_id), source.snapshot_title)
              ELSE source.snapshot_title
            END,
            CASE
              WHEN source.is_frozen = 1 THEN source.snapshot_body_md
              WHEN source.source_type = 'knowledge' THEN
                COALESCE((SELECT content_md FROM knowledge_entries WHERE id = source.source_id), source.snapshot_body_md)
              WHEN source.source_type = 'paper_note' THEN
                COALESCE((SELECT content_md FROM notes WHERE id = source.source_id), source.snapshot_body_md)
              ELSE source.snapshot_body_md
            END,
            source.snapshot_title, source.snapshot_body_md, source.is_frozen,
            CASE source.source_type
              WHEN 'knowledge' THEN NOT EXISTS(SELECT 1 FROM knowledge_entries WHERE id = source.source_id)
              WHEN 'paper_note' THEN NOT EXISTS(SELECT 1 FROM notes WHERE id = source.source_id)
              ELSE 1
            END,
            source.sort_order, source.created_at, source.updated_at
     FROM research_board_item_sources source"
}

fn list_item_sources(
    connection: &Connection,
    board_id: &str,
) -> Result<Vec<ResearchBoardItemSource>, AppError> {
    let mut statement = connection.prepare(&format!(
        "{} WHERE source.board_id = ?1 ORDER BY source.sort_order, source.created_at",
        source_select()
    ))?;
    let rows = statement.query_map(params![board_id], item_source_from_row)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn item_source_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ResearchBoardItemSource> {
    Ok(ResearchBoardItemSource {
        id: row.get(0)?,
        board_id: row.get(1)?,
        board_item_id: row.get(2)?,
        source_type: row.get(3)?,
        source_id: row.get(4)?,
        source_kind: row.get(5)?,
        paper_id: row.get(6)?,
        title: row.get(7)?,
        body_md: row.get(8)?,
        snapshot_title: row.get(9)?,
        snapshot_body_md: row.get(10)?,
        is_frozen: row.get::<_, i64>(11)? != 0,
        is_missing: row.get::<_, i64>(12)? != 0,
        sort_order: row.get(13)?,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
    })
}
