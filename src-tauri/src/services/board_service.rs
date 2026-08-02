use std::fs;
use std::path::{Component, Path};
#[cfg(not(target_os = "windows"))]
use std::process::Command;

use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use uuid::Uuid;
#[cfg(target_os = "windows")]
use windows::core::HSTRING;
#[cfg(target_os = "windows")]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(target_os = "windows")]
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

use crate::data_root::DataPaths;
use crate::db::{now_utc, prepare_write};
use crate::error::AppError;
use crate::models::board::{
    BoardViewportInput, CreateResearchBoardEdgeInput, CreateResearchBoardInput,
    CreateResearchBoardItemInput, DeliverResearchBoardSourceInput, FreezeResearchBoardSourceInput,
    ImportResearchAssetInput, ResearchAsset, ResearchBoard, ResearchBoardEdge, ResearchBoardItem,
    ResearchBoardItemSource, ResearchBoardSourceOption, ResearchBoardSummary,
    UpdateResearchBoardInput, UpdateResearchBoardItemInput, UpdateResearchBoardSourceInput,
};
use crate::repositories::board_repository as repository;

pub fn list_boards(
    connection: &Connection,
    project_id: String,
) -> Result<Vec<ResearchBoardSummary>, AppError> {
    ensure_exists(connection, "projects", &project_id, "项目")?;
    repository::list_boards(connection, &project_id)
}

pub fn get_board(connection: &Connection, board_id: String) -> Result<ResearchBoard, AppError> {
    repository::get_board(connection, &board_id)
}

pub fn create_board(
    connection: &mut Connection,
    paths: &DataPaths,
    input: CreateResearchBoardInput,
) -> Result<ResearchBoard, AppError> {
    ensure_exists(connection, "projects", &input.project_id, "项目")?;
    validate_board_scope(connection, &input.project_id, input.module_id.as_deref())?;
    validate_board_metadata(&input.name, &input.description)?;
    if !matches!(
        input.template_type.as_str(),
        "blank" | "claim_evidence" | "literature_compare" | "method_design"
    ) {
        return Err(AppError::Validation("未知的研究板模板".to_string()));
    }
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let sort_order = repository::next_board_sort_order(connection, &input.project_id)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_board(
        &transaction,
        &id,
        &input.project_id,
        input.module_id.as_deref(),
        input.name.trim(),
        input.description.trim(),
        &input.template_type,
        sort_order,
        &now,
    )?;
    insert_template_items(&transaction, &id, &input.template_type, &now)?;
    transaction.commit()?;
    repository::get_board(connection, &id)
}

pub fn update_board(
    connection: &mut Connection,
    paths: &DataPaths,
    mut input: UpdateResearchBoardInput,
) -> Result<ResearchBoard, AppError> {
    let existing = repository::get_board(connection, &input.id)?;
    validate_board_scope(connection, &existing.project_id, input.module_id.as_deref())?;
    validate_board_metadata(&input.name, &input.description)?;
    input.name = input.name.trim().to_string();
    input.description = input.description.trim().to_string();
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_board(&transaction, &input, &now_utc())?;
    transaction.commit()?;
    repository::get_board(connection, &input.id)
}

pub fn delete_board(
    connection: &mut Connection,
    paths: &DataPaths,
    board_id: String,
) -> Result<(), AppError> {
    repository::get_board(connection, &board_id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_board(&transaction, &board_id)?;
    transaction.commit()?;
    Ok(())
}

pub fn create_item(
    connection: &mut Connection,
    paths: &DataPaths,
    input: CreateResearchBoardItemInput,
) -> Result<ResearchBoardItem, AppError> {
    validate_geometry(input.x, input.y, input.width, input.height)?;
    validate_layout(
        connection,
        &input.board_id,
        input.parent_item_id.as_deref(),
        &input.layout_mode,
    )?;
    if !matches!(
        input.item_type.as_str(),
        "paper" | "note" | "knowledge" | "image" | "text" | "section"
    ) {
        return Err(AppError::Validation("未知的研究板条目类型".to_string()));
    }
    if input.title.chars().count() > 240 || input.body_md.chars().count() > 100_000 {
        return Err(AppError::Validation("研究板条目文本过长".to_string()));
    }
    let board = repository::get_board(connection, &input.board_id)?;
    validate_item_reference(connection, &board.project_id, &input)?;
    if let Some(ref_id) = input.ref_id.as_deref() {
        if repository::find_reference_item(connection, &input.board_id, &input.item_type, ref_id)?
            .is_some()
        {
            return Err(AppError::Validation(
                "该研究对象已在当前研究板中；已存在的卡片不会重复创建".to_string(),
            ));
        }
    }
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let z_index = board
        .items
        .iter()
        .map(|item| item.z_index)
        .max()
        .unwrap_or(0)
        + 1;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_item(
        &transaction,
        &id,
        &input.board_id,
        &input.item_type,
        input.ref_id.as_deref(),
        input.asset_id.as_deref(),
        input.resource_kind.trim(),
        input.resource_uri.trim(),
        input.title.trim(),
        &input.body_md,
        input.x,
        input.y,
        input.width,
        input.height,
        z_index,
        input.parent_item_id.as_deref(),
        &input.layout_mode,
        input.dock_order,
        &now,
    )?;
    transaction.execute(
        "UPDATE research_boards SET updated_at = ?2 WHERE id = ?1",
        params![input.board_id, now],
    )?;
    transaction.commit()?;
    repository::get_board(connection, &board.id)?
        .items
        .into_iter()
        .find(|item| item.id == id)
        .ok_or_else(|| AppError::NotFound(format!("研究板条目 {id}")))
}

pub fn update_item(
    connection: &mut Connection,
    paths: &DataPaths,
    input: UpdateResearchBoardItemInput,
) -> Result<ResearchBoardItem, AppError> {
    validate_geometry(input.x, input.y, input.width, input.height)?;
    let item_board_id: String = connection
        .query_row(
            "SELECT board_id FROM research_board_items WHERE id = ?1",
            params![input.id],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("研究板条目 {}", input.id)))?;
    validate_layout(
        connection,
        &item_board_id,
        input.parent_item_id.as_deref(),
        &input.layout_mode,
    )?;
    if input.title.chars().count() > 240
        || input.body_md.chars().count() > 100_000
        || !(0..=1_000_000).contains(&input.z_index)
    {
        return Err(AppError::Validation("研究板条目更新无效".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_item(&transaction, &input, &now_utc())?;
    transaction.commit()?;
    repository::get_board(connection, &item_board_id)?
        .items
        .into_iter()
        .find(|item| item.id == input.id)
        .ok_or_else(|| AppError::NotFound(format!("研究板条目 {}", input.id)))
}

pub fn list_source_options(
    connection: &Connection,
    paper_id: String,
) -> Result<Vec<ResearchBoardSourceOption>, AppError> {
    ensure_exists(connection, "papers", &paper_id, "文献")?;
    repository::list_source_options(connection, &paper_id)
}

pub fn deliver_source(
    connection: &mut Connection,
    paths: &DataPaths,
    input: DeliverResearchBoardSourceInput,
) -> Result<ResearchBoard, AppError> {
    if !matches!(input.source_type.as_str(), "knowledge" | "paper_note") {
        return Err(AppError::Validation("未知的研究板内容来源类型".to_string()));
    }
    validate_geometry(input.x, input.y, 320.0, 190.0)?;
    let board = repository::get_board(connection, &input.board_id)?;
    let paper_belongs: bool = connection.query_row(
        "SELECT EXISTS(
           SELECT 1 FROM project_papers WHERE project_id = ?1 AND paper_id = ?2
         )",
        params![board.project_id, input.paper_id],
        |row| row.get(0),
    )?;
    if !paper_belongs {
        return Err(AppError::Validation(
            "文献不属于所选研究板的项目".to_string(),
        ));
    }
    let option = repository::list_source_options(connection, &input.paper_id)?
        .into_iter()
        .find(|option| {
            option.source_type == input.source_type && option.source_id == input.source_id
        })
        .ok_or_else(|| AppError::NotFound("待投递的研究内容".to_string()))?;
    if let Some(existing) = repository::find_item_source(
        connection,
        &input.board_id,
        &input.source_type,
        &input.source_id,
    )? {
        return Err(AppError::Validation(format!(
            "该内容已位于研究板条目 {} 中",
            existing.board_item_id
        )));
    }

    let parent_item = if let Some(target_item_id) = input.target_item_id.as_deref() {
        let target = board.items.iter().find(|item| {
            item.id == target_item_id
                && item.item_type == "paper"
                && item.ref_id.as_deref() == Some(input.paper_id.as_str())
        });
        if target.is_none() {
            return Err(AppError::Validation(
                "只能投送到当前研究板中对应的文献卡".to_string(),
            ));
        }
        target
    } else {
        board.items.iter().find(|item| {
            item.item_type == "paper" && item.ref_id.as_deref() == Some(input.paper_id.as_str())
        })
    };

    let child_item_id = Uuid::new_v4().to_string();
    let (parent_item_id, layout_mode, dock_order, x, y, width, height) =
        if let Some(parent) = parent_item {
            let mut children = board
                .items
                .iter()
                .filter(|item| {
                    item.parent_item_id.as_deref() == Some(parent.id.as_str())
                        && item.layout_mode == "docked"
                })
                .collect::<Vec<_>>();
            children.sort_by_key(|item| item.dock_order);
            let next_order = children
                .iter()
                .map(|item| item.dock_order)
                .max()
                .unwrap_or(-1)
                + 1;
            let next_y = parent.y
                + parent.height
                + 16.0
                + children.iter().map(|item| item.height + 12.0).sum::<f64>();
            (
                Some(parent.id.as_str()),
                "docked",
                next_order,
                parent.x,
                next_y,
                parent.width.max(220.0),
                118.0,
            )
        } else {
            (None, "free", 0, input.x, input.y, 300.0, 150.0)
        };

    prepare_write(connection, paths)?;
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let z_index = board
        .items
        .iter()
        .map(|item| item.z_index)
        .max()
        .unwrap_or(0)
        + 1;
    repository::insert_item(
        &transaction,
        &child_item_id,
        &input.board_id,
        "text",
        None,
        None,
        "",
        "",
        &option.title,
        "",
        x,
        y,
        width,
        height,
        z_index,
        parent_item_id,
        layout_mode,
        dock_order,
        &now,
    )?;
    repository::insert_item_source(
        &transaction,
        &Uuid::new_v4().to_string(),
        &input.board_id,
        &child_item_id,
        &input.source_type,
        &input.source_id,
        &option.source_kind,
        &option.title,
        &option.body_md,
        0,
        &now,
    )?;
    transaction.execute(
        "UPDATE research_boards SET updated_at = ?2 WHERE id = ?1",
        params![input.board_id, now],
    )?;
    transaction.commit()?;
    repository::get_board(connection, &board.id)
}

pub fn freeze_source(
    connection: &mut Connection,
    paths: &DataPaths,
    input: FreezeResearchBoardSourceInput,
) -> Result<ResearchBoardItemSource, AppError> {
    let existing = repository::get_item_source(connection, &input.id)?;
    let (snapshot_title, snapshot_body_md) = if input.is_frozen {
        if existing.is_missing {
            return Err(AppError::Validation(
                "来源已失效，无法从当前内容创建快照".to_string(),
            ));
        }
        let paper_id = existing
            .paper_id
            .as_deref()
            .ok_or_else(|| AppError::NotFound("内容来源所属文献".to_string()))?;
        let live = repository::list_source_options(connection, paper_id)?
            .into_iter()
            .find(|option| {
                option.source_type == existing.source_type && option.source_id == existing.source_id
            })
            .ok_or_else(|| AppError::NotFound("内容来源".to_string()))?;
        (live.title, live.body_md)
    } else {
        if existing.is_missing {
            return Err(AppError::Validation(
                "来源已失效，不能恢复为跟随来源".to_string(),
            ));
        }
        (
            existing.snapshot_title.clone(),
            existing.snapshot_body_md.clone(),
        )
    };
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_item_source_frozen(
        &transaction,
        &input.id,
        input.is_frozen,
        &snapshot_title,
        &snapshot_body_md,
        &now_utc(),
    )?;
    transaction.commit()?;
    repository::get_item_source(connection, &input.id)
}

pub fn update_source_display(
    connection: &mut Connection,
    paths: &DataPaths,
    mut input: UpdateResearchBoardSourceInput,
) -> Result<ResearchBoardItemSource, AppError> {
    if input.title.chars().count() > 240
        || input.body_md.chars().count() > 20_000
        || !(0..=100_000).contains(&input.sort_order)
    {
        return Err(AppError::Validation(
            "研究板展示片段的标题、内容或顺序无效".to_string(),
        ));
    }
    repository::get_item_source(connection, &input.id)?;
    input.title = input.title.trim().to_string();
    input.body_md = input.body_md.trim().to_string();
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_item_source_display(&transaction, &input, &now_utc())?;
    transaction.commit()?;
    repository::get_item_source(connection, &input.id)
}

pub fn delete_source(
    connection: &mut Connection,
    paths: &DataPaths,
    source_id: String,
) -> Result<(), AppError> {
    let source = repository::get_item_source(connection, &source_id)?;
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_item_source(&transaction, &source_id)?;
    let remaining: i64 = transaction.query_row(
        "SELECT COUNT(*) FROM research_board_item_sources WHERE board_item_id = ?1",
        params![source.board_item_id],
        |row| row.get(0),
    )?;
    let standalone_text: bool = transaction.query_row(
        "SELECT EXISTS(
           SELECT 1 FROM research_board_items
           WHERE id = ?1 AND item_type = 'text' AND ref_id IS NULL AND asset_id IS NULL
         )",
        params![source.board_item_id],
        |row| row.get(0),
    )?;
    if remaining == 0 && standalone_text {
        repository::delete_item(&transaction, &source.board_item_id)?;
    }
    transaction.execute(
        "UPDATE research_boards SET updated_at = ?2 WHERE id = ?1",
        params![source.board_id, now_utc()],
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn delete_item(
    connection: &mut Connection,
    paths: &DataPaths,
    item_id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_item(&transaction, &item_id)?;
    transaction.commit()?;
    Ok(())
}

pub fn create_edge(
    connection: &mut Connection,
    paths: &DataPaths,
    input: CreateResearchBoardEdgeInput,
) -> Result<ResearchBoardEdge, AppError> {
    if input.source_item_id == input.target_item_id {
        return Err(AppError::Validation("研究板连接不能指向自身".to_string()));
    }
    if !matches!(
        input.relation_type.as_str(),
        "related" | "supports" | "opposes" | "source" | "method" | "custom"
    ) {
        return Err(AppError::Validation("未知的研究板连接类型".to_string()));
    }
    if input.label.chars().count() > 80 {
        return Err(AppError::Validation(
            "研究板连接标签不能超过 80 字符".to_string(),
        ));
    }
    let endpoints: i64 = connection.query_row(
        "SELECT COUNT(*) FROM research_board_items
         WHERE board_id = ?1 AND id IN (?2, ?3)",
        params![input.board_id, input.source_item_id, input.target_item_id],
        |row| row.get(0),
    )?;
    if endpoints != 2 {
        return Err(AppError::Validation(
            "研究板连接端点不存在或不属于同一研究板".to_string(),
        ));
    }
    prepare_write(connection, paths)?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_edge(
        &transaction,
        &id,
        &input.board_id,
        &input.source_item_id,
        &input.target_item_id,
        &input.relation_type,
        input.label.trim(),
        &now,
    )?;
    transaction.commit()?;
    repository::get_board(connection, &input.board_id)?
        .edges
        .into_iter()
        .find(|edge| edge.id == id)
        .ok_or_else(|| AppError::NotFound(format!("研究板连接 {id}")))
}

pub fn delete_edge(
    connection: &mut Connection,
    paths: &DataPaths,
    edge_id: String,
) -> Result<(), AppError> {
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::delete_edge(&transaction, &edge_id)?;
    transaction.commit()?;
    Ok(())
}

pub fn save_viewport(
    connection: &mut Connection,
    paths: &DataPaths,
    input: BoardViewportInput,
) -> Result<(), AppError> {
    if !input.pan_x.is_finite()
        || !input.pan_y.is_finite()
        || !input.zoom.is_finite()
        || input.pan_x.abs() > 10_000_000.0
        || input.pan_y.abs() > 10_000_000.0
        || !(0.2..=3.0).contains(&input.zoom)
    {
        return Err(AppError::Validation("研究板视野无效".to_string()));
    }
    prepare_write(connection, paths)?;
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::update_viewport(
        &transaction,
        &input.board_id,
        input.pan_x,
        input.pan_y,
        input.zoom,
        &now_utc(),
    )?;
    transaction.commit()?;
    Ok(())
}

pub fn import_asset(
    connection: &mut Connection,
    paths: &DataPaths,
    input: ImportResearchAssetInput,
) -> Result<ResearchAsset, AppError> {
    if input.bytes.is_empty() || input.bytes.len() > 20 * 1024 * 1024 {
        return Err(AppError::Validation("图片必须为 1 byte–20 MB".to_string()));
    }
    let (mime_type, extension, width, height) = inspect_image(&input.bytes)?;
    if !input.mime_type.is_empty() && input.mime_type != mime_type {
        return Err(AppError::Validation(
            "图片声明类型与实际内容不一致".to_string(),
        ));
    }
    let content_hash = fnv1a_hash(&input.bytes);
    let size_bytes = input.bytes.len() as i64;
    if let Some(existing) =
        repository::find_asset_by_content(connection, &content_hash, size_bytes, mime_type)?
    {
        return Ok(existing);
    }
    prepare_write(connection, paths)?;
    let original_dir = paths.assets.join("original");
    fs::create_dir_all(&original_dir).map_err(|source| AppError::Io {
        context: "无法创建研究资产目录".to_string(),
        source,
    })?;
    let file_name = format!("{content_hash}-{size_bytes}.{extension}");
    let destination = original_dir.join(&file_name);
    let temporary = original_dir.join(format!(".{}.tmp", Uuid::new_v4()));
    fs::write(&temporary, &input.bytes).map_err(|source| AppError::Io {
        context: "无法写入临时研究图片".to_string(),
        source,
    })?;
    fs::rename(&temporary, &destination).map_err(|source| AppError::Io {
        context: "无法完成研究图片写入".to_string(),
        source,
    })?;
    let id = Uuid::new_v4().to_string();
    let now = now_utc();
    let relative_path = format!("assets/original/{file_name}");
    let transaction = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    repository::insert_asset(
        &transaction,
        &id,
        &content_hash,
        &relative_path,
        mime_type,
        size_bytes,
        width,
        height,
        input.original_name.trim(),
        &now,
    )?;
    transaction.commit()?;
    repository::get_asset(connection, &id)
}

pub fn import_asset_from_path(
    connection: &mut Connection,
    paths: &DataPaths,
    source_path: String,
) -> Result<ResearchAsset, AppError> {
    let path = Path::new(&source_path);
    if !path.is_absolute() {
        return Err(AppError::Validation("请选择绝对图片路径".to_string()));
    }
    let metadata = fs::metadata(path).map_err(|source| AppError::Io {
        context: "无法读取所选图片信息".to_string(),
        source,
    })?;
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > 20 * 1024 * 1024 {
        return Err(AppError::Validation(
            "图片必须为 1 byte–20 MB 的普通文件".to_string(),
        ));
    }
    let bytes = fs::read(path).map_err(|source| AppError::Io {
        context: "无法读取所选图片".to_string(),
        source,
    })?;
    let mime_type = inspect_image(&bytes)?.0.to_string();
    import_asset(
        connection,
        paths,
        ImportResearchAssetInput {
            original_name: path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("image")
                .to_string(),
            mime_type,
            bytes,
        },
    )
}

pub fn get_asset_bytes(
    connection: &Connection,
    paths: &DataPaths,
    asset_id: String,
) -> Result<Vec<u8>, AppError> {
    let relative = repository::asset_relative_path(connection, &asset_id)?;
    let relative_path = Path::new(&relative);
    if relative_path.is_absolute()
        || relative_path.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err(AppError::Validation("研究资产路径无效".to_string()));
    }
    let path = paths.root.join(relative_path);
    if !path.starts_with(&paths.assets) {
        return Err(AppError::Validation("研究资产超出便携数据目录".to_string()));
    }
    fs::read(&path).map_err(|source| AppError::Io {
        context: format!("无法读取研究资产 {}", path.display()),
        source,
    })
}

pub fn open_resource(resource_kind: &str, resource_uri: &str) -> Result<(), AppError> {
    validate_resource(resource_kind, resource_uri)?;
    if resource_kind == "file" && !Path::new(resource_uri).exists() {
        return Err(AppError::NotFound(format!("本地文件 {resource_uri}")));
    }
    launch_resource(resource_uri)
}

#[cfg(target_os = "windows")]
fn launch_resource(resource_uri: &str) -> Result<(), AppError> {
    let target = HSTRING::from(resource_uri);
    let result = unsafe { ShellExecuteW(None, None, &target, None, None, SW_SHOWNORMAL) };
    let status = result.0 as isize;
    if status <= 32 {
        return Err(AppError::Io {
            context: "无法打开研究板资源".to_string(),
            source: std::io::Error::other(format!("Windows ShellExecuteW 返回状态 {status}")),
        });
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn launch_resource(resource_uri: &str) -> Result<(), AppError> {
    let launcher = if cfg!(target_os = "macos") {
        "open"
    } else {
        "xdg-open"
    };
    Command::new(launcher)
        .arg(resource_uri)
        .spawn()
        .map_err(|source| AppError::Io {
            context: "无法打开研究板资源".to_string(),
            source,
        })?;
    Ok(())
}

fn validate_item_reference(
    connection: &Connection,
    project_id: &str,
    input: &CreateResearchBoardItemInput,
) -> Result<(), AppError> {
    validate_resource(&input.resource_kind, &input.resource_uri)?;
    if input.item_type != "text" && !input.resource_kind.is_empty() {
        return Err(AppError::Validation(
            "只有研究资源卡可以使用链接或本地文件".to_string(),
        ));
    }
    match input.item_type.as_str() {
        "paper" => {
            let Some(ref_id) = input.ref_id.as_deref() else {
                return Err(AppError::Validation("文献卡片缺少目标".to_string()));
            };
            let exists: bool = connection.query_row("SELECT EXISTS(SELECT 1 FROM project_papers WHERE project_id = ?1 AND paper_id = ?2)", params![project_id, ref_id], |row| row.get(0))?;
            if !exists {
                return Err(AppError::Validation("文献不属于当前研究板项目".to_string()));
            }
        }
        "note" => {
            let Some(ref_id) = input.ref_id.as_deref() else {
                return Err(AppError::Validation("笔记卡片缺少目标".to_string()));
            };
            let exists: bool = connection.query_row("SELECT EXISTS(SELECT 1 FROM standalone_notes WHERE id = ?1 AND (project_id IS NULL OR project_id = ?2))", params![ref_id, project_id], |row| row.get(0))?;
            if !exists {
                return Err(AppError::Validation("笔记不属于当前研究板项目".to_string()));
            }
        }
        "knowledge" => {
            let Some(ref_id) = input.ref_id.as_deref() else {
                return Err(AppError::Validation("关键条目卡片缺少目标".to_string()));
            };
            let exists: bool = connection.query_row("SELECT EXISTS(SELECT 1 FROM knowledge_entries entry JOIN project_papers pp ON pp.paper_id = entry.paper_id WHERE entry.id = ?1 AND pp.project_id = ?2)", params![ref_id, project_id], |row| row.get(0))?;
            if !exists {
                return Err(AppError::Validation(
                    "关键条目不属于当前研究板项目".to_string(),
                ));
            }
        }
        "image" => {
            let Some(asset_id) = input.asset_id.as_deref() else {
                return Err(AppError::Validation("图片卡片缺少本地资产".to_string()));
            };
            repository::get_asset(connection, asset_id)?;
            if input.ref_id.is_some() {
                return Err(AppError::Validation("图片卡片不能使用对象引用".to_string()));
            }
        }
        "text" | "section" if input.ref_id.is_some() || input.asset_id.is_some() => {
            return Err(AppError::Validation(
                "文本和分区不能使用对象引用".to_string(),
            ));
        }
        "text" | "section" => {}
        _ => {}
    }
    Ok(())
}

fn validate_resource(resource_kind: &str, resource_uri: &str) -> Result<(), AppError> {
    match resource_kind {
        "" if resource_uri.trim().is_empty() => Ok(()),
        "link" if resource_uri.starts_with("https://") || resource_uri.starts_with("http://") => {
            if resource_uri.chars().count() > 4_096 {
                Err(AppError::Validation("链接地址过长".to_string()))
            } else {
                Ok(())
            }
        }
        "file"
            if Path::new(resource_uri).is_absolute() && resource_uri.chars().count() <= 4_096 =>
        {
            Ok(())
        }
        "" => Err(AppError::Validation("研究资源地址缺少类型".to_string())),
        "link" => Err(AppError::Validation(
            "研究板链接只支持 http:// 或 https:// 地址".to_string(),
        )),
        "file" => Err(AppError::Validation(
            "本地文件引用必须使用绝对路径".to_string(),
        )),
        _ => Err(AppError::Validation("未知的研究板资源类型".to_string())),
    }
}

fn validate_board_scope(
    connection: &Connection,
    project_id: &str,
    module_id: Option<&str>,
) -> Result<(), AppError> {
    let Some(module_id) = module_id else {
        return Ok(());
    };
    let belongs: bool = connection.query_row(
        "SELECT EXISTS(SELECT 1 FROM modules WHERE id = ?1 AND project_id = ?2)",
        params![module_id, project_id],
        |row| row.get(0),
    )?;
    if belongs {
        Ok(())
    } else {
        Err(AppError::Validation("研究板模块不属于所选项目".to_string()))
    }
}

fn validate_board_metadata(name: &str, description: &str) -> Result<(), AppError> {
    if name.trim().is_empty() || name.trim().chars().count() > 120 {
        return Err(AppError::Validation(
            "研究板名称必须为 1–120 字符".to_string(),
        ));
    }
    if description.chars().count() > 2_000 {
        return Err(AppError::Validation(
            "研究板说明不能超过 2000 字符".to_string(),
        ));
    }
    Ok(())
}

fn insert_template_items(
    connection: &Connection,
    board_id: &str,
    template_type: &str,
    now: &str,
) -> Result<(), AppError> {
    let sections: &[(&str, f64, f64, f64, f64)] = match template_type {
        "claim_evidence" => &[
            ("研究问题", 80.0, 80.0, 620.0, 260.0),
            ("核心主张", 760.0, 80.0, 620.0, 260.0),
            ("支持证据", 80.0, 390.0, 620.0, 720.0),
            ("反对证据与局限", 760.0, 390.0, 620.0, 720.0),
            ("阶段性结论", 80.0, 1160.0, 1300.0, 300.0),
        ],
        "literature_compare" => &[
            ("比较维度", 80.0, 80.0, 360.0, 1280.0),
            ("文献 A", 490.0, 80.0, 430.0, 1280.0),
            ("文献 B", 970.0, 80.0, 430.0, 1280.0),
        ],
        "method_design" => &[
            ("研究问题", 80.0, 80.0, 1300.0, 240.0),
            ("方法依据", 80.0, 370.0, 400.0, 900.0),
            ("实验设计", 530.0, 370.0, 400.0, 900.0),
            ("风险与验证", 980.0, 370.0, 400.0, 900.0),
        ],
        _ => &[],
    };
    for (title, x, y, width, height) in sections {
        repository::insert_item(
            connection,
            &Uuid::new_v4().to_string(),
            board_id,
            "section",
            None,
            None,
            "",
            "",
            title,
            "",
            *x,
            *y,
            *width,
            *height,
            0,
            None,
            "free",
            0,
            now,
        )?;
    }
    Ok(())
}

fn validate_geometry(x: f64, y: f64, width: f64, height: f64) -> Result<(), AppError> {
    if !x.is_finite()
        || !y.is_finite()
        || !width.is_finite()
        || !height.is_finite()
        || x.abs() > 10_000_000.0
        || y.abs() > 10_000_000.0
        || !(80.0..=3_000.0).contains(&width)
        || !(60.0..=3_000.0).contains(&height)
    {
        return Err(AppError::Validation("研究板条目位置或尺寸无效".to_string()));
    }
    Ok(())
}

fn validate_layout(
    connection: &Connection,
    board_id: &str,
    parent_item_id: Option<&str>,
    layout_mode: &str,
) -> Result<(), AppError> {
    if !matches!(layout_mode, "free" | "docked") {
        return Err(AppError::Validation("未知的研究板排布方式".to_string()));
    }
    if layout_mode == "docked" && parent_item_id.is_none() {
        return Err(AppError::Validation(
            "挂载内容卡必须指定所属文献".to_string(),
        ));
    }
    if let Some(parent_item_id) = parent_item_id {
        let valid_parent: bool = connection.query_row(
            "SELECT EXISTS(
               SELECT 1 FROM research_board_items
               WHERE id = ?1 AND board_id = ?2 AND item_type = 'paper'
             )",
            params![parent_item_id, board_id],
            |row| row.get(0),
        )?;
        if !valid_parent {
            return Err(AppError::Validation(
                "内容卡只能从属于当前研究板中的文献卡".to_string(),
            ));
        }
    }
    Ok(())
}

fn ensure_exists(
    connection: &Connection,
    table: &str,
    id: &str,
    label: &str,
) -> Result<(), AppError> {
    let exists: bool = connection.query_row(
        &format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE id = ?1)"),
        params![id],
        |row| row.get(0),
    )?;
    if exists {
        Ok(())
    } else {
        Err(AppError::NotFound(format!("{label} {id}")))
    }
}

fn fnv1a_hash(bytes: &[u8]) -> String {
    let mut hash = 0xcbf29ce484222325_u64;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("{hash:016x}")
}

fn inspect_image(bytes: &[u8]) -> Result<(&'static str, &'static str, i64, i64), AppError> {
    if bytes.len() >= 24 && bytes.starts_with(&[0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a]) {
        let width = u32::from_be_bytes(bytes[16..20].try_into().unwrap_or_default()) as i64;
        let height = u32::from_be_bytes(bytes[20..24].try_into().unwrap_or_default()) as i64;
        return Ok(("image/png", "png", width, height));
    }
    if bytes.len() >= 3 && bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        return Ok(("image/jpeg", "jpg", 0, 0));
    }
    if bytes.len() >= 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP" {
        return Ok(("image/webp", "webp", 0, 0));
    }
    Err(AppError::Validation(
        "仅支持 PNG、JPEG 和 WebP 图片".to_string(),
    ))
}
