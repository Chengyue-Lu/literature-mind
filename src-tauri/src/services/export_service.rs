use std::fs;

use chrono::Utc;
use rusqlite::types::ValueRef;
use rusqlite::{Connection, Row, ToSql};
use serde_json::{json, Map, Value};

use crate::data_root::DataPaths;
use crate::error::AppError;
use crate::models::export::ExportInfo;

pub fn export_project_json(
    connection: &Connection,
    paths: &DataPaths,
    project_id: &str,
    include_images: bool,
) -> Result<ExportInfo, AppError> {
    let mut document = build_project_document(connection, project_id)?;
    if include_images {
        return write_export_with_images(paths, project_id, "json", &mut document);
    }
    let content = serde_json::to_vec_pretty(&document)
        .map_err(|error| AppError::Export(error.to_string()))?;
    write_export(paths, project_id, "json", &content)
}

pub fn export_project_markdown(
    connection: &Connection,
    paths: &DataPaths,
    project_id: &str,
    include_images: bool,
) -> Result<ExportInfo, AppError> {
    let mut document = build_project_document(connection, project_id)?;
    if include_images {
        return write_export_with_images(paths, project_id, "md", &mut document);
    }
    let content = render_markdown(&document);
    write_export(paths, project_id, "md", content.as_bytes())
}

pub(crate) fn build_project_document(
    connection: &Connection,
    project_id: &str,
) -> Result<Value, AppError> {
    let values: [&dyn ToSql; 1] = [&project_id];
    let project = query_json_rows(
        connection,
        "SELECT id, name, description, status, sort_order AS sortOrder,
                created_at AS createdAt, updated_at AS updatedAt
         FROM projects WHERE id = ?1",
        &values,
    )?
    .into_iter()
    .next()
    .ok_or_else(|| AppError::NotFound(format!("项目 {project_id}")))?;

    let modules = query_json_rows(
        connection,
        "SELECT id, project_id AS projectId, parent_id AS parentId, name, description,
                color_key AS colorKey, sort_order AS sortOrder,
                created_at AS createdAt, updated_at AS updatedAt
         FROM modules WHERE project_id = ?1 ORDER BY sort_order, created_at",
        &values,
    )?;

    let mut papers = query_json_rows(
        connection,
        "SELECT p.id, p.zotero_library_type AS zoteroLibraryType,
                p.zotero_library_id AS zoteroLibraryId, p.zotero_item_key AS zoteroItemKey,
                p.zotero_version AS zoteroVersion, p.item_type AS itemType, p.title,
                p.short_title AS shortTitle, p.date_text AS dateText, p.year,
                p.publication_title AS publicationTitle, p.volume, p.issue, p.pages,
                p.doi, p.url, p.abstract_note AS abstractNote,
                p.creators_display AS creatorsDisplay, p.tags_json AS tagsJson,
                p.collections_json AS collectionsJson, p.extra_raw AS extraRaw,
                p.impact_factor_value AS impactFactorValue,
                p.impact_factor_year AS impactFactorYear,
                p.journal_quartile AS journalQuartile,
                p.journal_metric_raw AS journalMetricRaw,
                p.reading_level AS readingLevel, p.source_state AS sourceState,
                p.zotero_date_added AS zoteroDateAdded,
                p.zotero_date_modified AS zoteroDateModified,
                p.imported_at AS importedAt, p.refreshed_at AS refreshedAt,
                pp.importance,
                pp.added_at AS addedAt, pp.updated_at AS projectUpdatedAt
         FROM project_papers pp JOIN papers p ON p.id = pp.paper_id
         WHERE pp.project_id = ?1 ORDER BY pp.added_at, p.title",
        &values,
    )?;
    for paper in &mut papers {
        let paper_id = paper.get("id").and_then(Value::as_str).unwrap_or_default();
        let module_values: [&dyn ToSql; 2] = [&project_id, &paper_id];
        let module_ids = query_scalar_strings(
            connection,
            "SELECT module_id FROM project_paper_modules
             WHERE project_id = ?1 AND paper_id = ?2 ORDER BY module_id",
            &module_values,
        )?;
        let project_tags = query_scalar_strings(
            connection,
            "SELECT tag FROM project_paper_tags
             WHERE project_id = ?1 AND paper_id = ?2 ORDER BY sort_order, tag",
            &module_values,
        )?;
        if let Some(object) = paper.as_object_mut() {
            object.insert("moduleIds".to_string(), json!(module_ids));
            object.insert("projectTags".to_string(), json!(project_tags));
        }
    }

    let paper_scoped_sql = |table: &str, fields: &str, order: &str| {
        format!(
            "SELECT {fields} FROM {table} value
             JOIN project_papers pp ON pp.paper_id = value.paper_id
             WHERE pp.project_id = ?1 ORDER BY {order}"
        )
    };
    let knowledge_entries = query_json_rows(
        connection,
        &paper_scoped_sql(
            "knowledge_entries",
            "value.id, value.paper_id AS paperId, value.entry_type AS entryType,
             value.title, value.content_md AS contentMd, value.sort_order AS sortOrder,
             value.is_promoted AS isPromoted, value.created_at AS createdAt,
             value.updated_at AS updatedAt",
            "value.paper_id, value.sort_order, value.created_at",
        ),
        &values,
    )?;
    let notes = query_json_rows(
        connection,
        &paper_scoped_sql(
            "notes",
            "value.id, value.paper_id AS paperId, value.parent_note_id AS parentNoteId,
             value.title, value.content_md AS contentMd, value.note_type AS noteType,
             value.sort_order AS sortOrder, value.created_at AS createdAt,
             value.updated_at AS updatedAt",
            "value.paper_id, value.sort_order, value.created_at",
        ),
        &values,
    )?;
    let zotero_notes = query_json_rows(
        connection,
        &paper_scoped_sql(
            "zotero_notes",
            "value.id, value.paper_id AS paperId,
             value.zotero_note_key AS zoteroNoteKey, value.zotero_version AS zoteroVersion,
             value.html_raw AS htmlRaw, value.plain_text AS plainText,
             value.refreshed_at AS refreshedAt",
            "value.paper_id, value.refreshed_at",
        ),
        &values,
    )?;
    let mut standalone_notes = query_json_rows(
        connection,
        "SELECT id, title, content_md AS contentMd, project_id AS projectId,
                module_id AS moduleId, sort_order AS sortOrder,
                created_at AS createdAt, updated_at AS updatedAt
         FROM standalone_notes WHERE project_id = ?1 ORDER BY sort_order, created_at",
        &values,
    )?;
    for note in &mut standalone_notes {
        let note_id = note.get("id").and_then(Value::as_str).unwrap_or_default();
        let link_values: [&dyn ToSql; 1] = [&note_id];
        let links = query_json_rows(
            connection,
            "SELECT id, target_type AS targetType, target_ref_id AS targetRefId,
                    label, created_at AS createdAt, updated_at AS updatedAt
             FROM standalone_note_links WHERE note_id = ?1 ORDER BY created_at, id",
            &link_values,
        )?;
        if let Some(object) = note.as_object_mut() {
            object.insert("links".to_string(), json!(links));
        }
    }

    let relations = query_json_rows(
        connection,
        "SELECT r.id, r.scope_project_id AS scopeProjectId,
                r.relation_class AS relationClass, r.relation_type AS relationType,
                r.source_paper_id AS sourcePaperId, source.title AS sourceTitle,
                r.target_paper_id AS targetPaperId, target.title AS targetTitle,
                r.description_md AS descriptionMd, r.evidence_location AS evidenceLocation,
                r.custom_label AS customLabel, r.created_at AS createdAt,
                r.updated_at AS updatedAt
         FROM paper_relations r
         JOIN papers source ON source.id = r.source_paper_id
         JOIN papers target ON target.id = r.target_paper_id
         WHERE (r.scope_project_id = ?1 OR r.scope_project_id IS NULL)
           AND (EXISTS(SELECT 1 FROM project_papers pp
                       WHERE pp.project_id = ?1 AND pp.paper_id = r.source_paper_id)
                OR EXISTS(SELECT 1 FROM project_papers pp
                          WHERE pp.project_id = ?1 AND pp.paper_id = r.target_paper_id))
         ORDER BY r.created_at",
        &values,
    )?;
    let graph_nodes = query_json_rows(
        connection,
        "SELECT project_id AS projectId, node_type AS nodeType,
                node_ref_id AS nodeRefId, x, y, pinned, collapsed, hidden,
                updated_at AS updatedAt
         FROM graph_nodes WHERE project_id = ?1 ORDER BY node_type, node_ref_id",
        &values,
    )?;
    let graph_view = query_json_rows(
        connection,
        "SELECT project_id AS projectId, viewport_x AS viewportX,
                viewport_y AS viewportY, zoom,
                show_membership_edges AS showMembershipEdges,
                show_relation_labels AS showRelationLabels, updated_at AS updatedAt
         FROM graph_views WHERE project_id = ?1",
        &values,
    )?
    .into_iter()
    .next();
    let board_ids = query_scalar_strings(
        connection,
        "SELECT id FROM research_boards
         WHERE project_id = ?1 ORDER BY sort_order, updated_at",
        &values,
    )?;
    let research_boards = board_ids
        .iter()
        .map(|board_id| {
            crate::repositories::board_repository::get_board(connection, board_id).and_then(
                |board| {
                    serde_json::to_value(board).map_err(|error| AppError::Export(error.to_string()))
                },
            )
        })
        .collect::<Result<Vec<_>, _>>()?;
    let research_assets = query_json_rows(
        connection,
        "SELECT DISTINCT asset.id, asset.content_hash AS contentHash,
                asset.relative_path AS relativePath, asset.mime_type AS mimeType,
                asset.size_bytes AS sizeBytes, asset.width, asset.height,
                asset.original_name AS originalName, asset.created_at AS createdAt
         FROM research_assets asset
         JOIN research_board_items item ON item.asset_id = asset.id
         JOIN research_boards board ON board.id = item.board_id
         WHERE board.project_id = ?1
         ORDER BY asset.created_at, asset.id",
        &values,
    )?;

    Ok(json!({
        "format": "LiteratureMind project export",
        "formatVersion": 1,
        "schemaVersion": crate::db::LATEST_SCHEMA_VERSION,
        "exportedAt": Utc::now().to_rfc3339(),
        "project": project,
        "modules": modules,
        "papers": papers,
        "knowledgeEntries": knowledge_entries,
        "notes": notes,
        "zoteroNotes": zotero_notes,
        "standaloneNotes": standalone_notes,
        "researchBoards": research_boards,
        "researchAssets": research_assets,
        "relations": relations,
        "graph": { "nodes": graph_nodes, "view": graph_view }
    }))
}

fn query_json_rows(
    connection: &Connection,
    sql: &str,
    values: &[&dyn ToSql],
) -> Result<Vec<Value>, AppError> {
    let mut statement = connection.prepare(sql)?;
    let column_names = statement
        .column_names()
        .iter()
        .map(|name| (*name).to_string())
        .collect::<Vec<_>>();
    let rows = statement.query_map(values, |row| row_to_json(row, &column_names))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn row_to_json(row: &Row<'_>, column_names: &[String]) -> rusqlite::Result<Value> {
    let mut object = Map::new();
    for (index, name) in column_names.iter().enumerate() {
        let value = match row.get_ref(index)? {
            ValueRef::Null => Value::Null,
            ValueRef::Integer(value) => json!(value),
            ValueRef::Real(value) => json!(value),
            ValueRef::Text(value) => json!(String::from_utf8_lossy(value).into_owned()),
            ValueRef::Blob(_) => Value::Null,
        };
        object.insert(name.clone(), value);
    }
    Ok(Value::Object(object))
}

fn query_scalar_strings(
    connection: &Connection,
    sql: &str,
    values: &[&dyn ToSql],
) -> Result<Vec<String>, AppError> {
    let mut statement = connection.prepare(sql)?;
    let rows = statement.query_map(values, |row| row.get(0))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(AppError::from)
}

fn write_export(
    paths: &DataPaths,
    project_id: &str,
    extension: &str,
    content: &[u8],
) -> Result<ExportInfo, AppError> {
    fs::create_dir_all(&paths.exports).map_err(|error| AppError::Io {
        context: format!("无法创建导出目录 {}", paths.exports.display()),
        source: error,
    })?;
    let exported_at = Utc::now();
    let safe_id = project_id.chars().take(12).collect::<String>();
    let name = format!(
        "project-{safe_id}-{}.{}",
        exported_at.format("%Y%m%d-%H%M%S-%6f"),
        extension
    );
    let path = paths.exports.join(name);
    let temporary = path.with_extension(format!("{extension}.tmp"));
    fs::write(&temporary, content).map_err(|error| AppError::Io {
        context: format!("无法写入临时导出文件 {}", temporary.display()),
        source: error,
    })?;
    fs::rename(&temporary, &path).map_err(|error| AppError::Io {
        context: format!("无法完成导出文件 {}", path.display()),
        source: error,
    })?;
    Ok(ExportInfo {
        format: extension.to_string(),
        path: path.display().to_string(),
        size_bytes: content.len() as u64,
        exported_at: exported_at.to_rfc3339(),
    })
}

fn write_export_with_images(
    paths: &DataPaths,
    project_id: &str,
    extension: &str,
    document: &mut Value,
) -> Result<ExportInfo, AppError> {
    fs::create_dir_all(&paths.exports).map_err(|error| AppError::Io {
        context: format!("无法创建导出目录 {}", paths.exports.display()),
        source: error,
    })?;
    let exported_at = Utc::now();
    let safe_id = project_id.chars().take(12).collect::<String>();
    let package_name = format!(
        "project-{safe_id}-{}",
        exported_at.format("%Y%m%d-%H%M%S-%6f")
    );
    let package_path = paths.exports.join(&package_name);
    let temporary_path = paths.exports.join(format!(".{package_name}.tmp"));
    let images_path = temporary_path.join("images");
    fs::create_dir_all(&images_path).map_err(|error| AppError::Io {
        context: format!("无法创建图片导出目录 {}", images_path.display()),
        source: error,
    })?;

    let result = (|| {
        let image_size = copy_export_images(paths, &images_path, document)?;
        let content = match extension {
            "json" => serde_json::to_vec_pretty(document)
                .map_err(|error| AppError::Export(error.to_string()))?,
            "md" => render_markdown(document).into_bytes(),
            value => return Err(AppError::Export(format!("不支持的导出格式：{value}"))),
        };
        let temporary_document = temporary_path.join(format!("project.{extension}"));
        fs::write(&temporary_document, &content).map_err(|error| AppError::Io {
            context: format!("无法写入导出文档 {}", temporary_document.display()),
            source: error,
        })?;
        fs::rename(&temporary_path, &package_path).map_err(|error| AppError::Io {
            context: format!("无法完成图片导出包 {}", package_path.display()),
            source: error,
        })?;
        Ok(ExportInfo {
            format: extension.to_string(),
            path: package_path
                .join(format!("project.{extension}"))
                .display()
                .to_string(),
            size_bytes: content.len() as u64 + image_size,
            exported_at: exported_at.to_rfc3339(),
        })
    })();

    if result.is_err() {
        let _ = fs::remove_dir_all(&temporary_path);
    }
    result
}

fn copy_export_images(
    paths: &DataPaths,
    images_path: &std::path::Path,
    document: &mut Value,
) -> Result<u64, AppError> {
    let assets_root = fs::canonicalize(&paths.assets).map_err(|error| AppError::Io {
        context: format!("无法定位图片资产目录 {}", paths.assets.display()),
        source: error,
    })?;
    let assets = document
        .get_mut("researchAssets")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| AppError::Export("项目导出缺少研究板图片资产清单".to_string()))?;
    let mut total_size = 0_u64;
    for asset in assets {
        let relative_path = asset
            .get("relativePath")
            .and_then(Value::as_str)
            .filter(|value| !value.is_empty())
            .ok_or_else(|| AppError::Export("研究板图片缺少本地相对路径".to_string()))?;
        let source =
            fs::canonicalize(paths.root.join(relative_path)).map_err(|error| AppError::Io {
                context: format!("无法读取研究板图片 {}", relative_path),
                source: error,
            })?;
        if !source.starts_with(&assets_root) || !source.is_file() {
            return Err(AppError::Export(format!(
                "研究板图片路径不在受管资产目录中：{}",
                source.display()
            )));
        }
        let file_name = source.file_name().ok_or_else(|| {
            AppError::Export(format!("研究板图片文件名无效：{}", source.display()))
        })?;
        let destination = images_path.join(file_name);
        let copied = fs::copy(&source, &destination).map_err(|error| AppError::Io {
            context: format!("无法复制研究板图片 {}", source.display()),
            source: error,
        })?;
        total_size += copied;
        if let Some(object) = asset.as_object_mut() {
            object.insert(
                "exportRelativePath".to_string(),
                json!(format!("images/{}", file_name.to_string_lossy())),
            );
        }
    }
    Ok(total_size)
}

fn render_markdown(document: &Value) -> String {
    let project = &document["project"];
    let project_name = text(project, "name");
    let mut output = format!("# {project_name}\n\n");
    if !text(project, "description").is_empty() {
        output.push_str(&format!("{}\n\n", text(project, "description")));
    }
    output.push_str(&format!(
        "> LiteratureMind 导出时间：{}\n\n",
        text(document, "exportedAt")
    ));

    let modules = document["modules"].as_array().cloned().unwrap_or_default();
    for module in &modules {
        render_module(&mut output, document, Some(module));
    }
    render_module(&mut output, document, None);

    output.push_str("## 项目独立笔记\n\n");
    let standalone_notes = document["standaloneNotes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if standalone_notes.is_empty() {
        output.push_str("_暂无项目独立笔记_\n\n");
    } else {
        for note in standalone_notes {
            output.push_str(&format!(
                "### {}\n\n{}\n\n",
                text(&note, "title"),
                text(&note, "contentMd")
            ));
            let links = note["links"].as_array().cloned().unwrap_or_default();
            if !links.is_empty() {
                output.push_str("连接：\n");
                for link in links {
                    output.push_str(&format!(
                        "- {} `{}` {}\n",
                        text(&link, "targetType"),
                        text(&link, "targetRefId"),
                        text(&link, "label")
                    ));
                }
                output.push('\n');
            }
        }
    }

    output.push_str("## 空间研究板\n\n");
    let research_boards = document["researchBoards"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if research_boards.is_empty() {
        output.push_str("_暂无空间研究板_\n\n");
    } else {
        for board in research_boards {
            output.push_str(&format!("### {}\n\n", text(&board, "name")));
            if !text(&board, "description").is_empty() {
                output.push_str(&format!("{}\n\n", text(&board, "description")));
            }
            let items = board["items"].as_array().cloned().unwrap_or_default();
            if items.is_empty() {
                output.push_str("_研究板为空_\n\n");
                continue;
            }
            for item in items {
                output.push_str(&format!(
                    "#### {} · {}\n\n",
                    text(&item, "itemType"),
                    text(&item, "title")
                ));
                if !text(&item, "bodyMd").is_empty() {
                    output.push_str(&format!("{}\n\n", text(&item, "bodyMd")));
                }
                let sources = item["sources"].as_array().cloned().unwrap_or_default();
                for source in sources {
                    let state = if source["isMissing"].as_bool().unwrap_or(false) {
                        "来源失效"
                    } else if source["isFrozen"].as_bool().unwrap_or(false) {
                        "冻结快照"
                    } else {
                        "跟随来源"
                    };
                    output.push_str(&format!(
                        "- **{}**（{} · {}）\n\n{}\n\n",
                        text(&source, "title"),
                        text(&source, "sourceType"),
                        state,
                        text(&source, "bodyMd")
                    ));
                }
                if !text(&item, "assetId").is_empty() {
                    let asset_id = text(&item, "assetId");
                    let exported_image = document["researchAssets"]
                        .as_array()
                        .and_then(|assets| {
                            assets.iter().find(|asset| text(asset, "id") == asset_id)
                        })
                        .map(|asset| text(asset, "exportRelativePath"))
                        .filter(|path| !path.is_empty());
                    if let Some(path) = exported_image {
                        let alt = text(&item, "title").replace(']', "\\]");
                        output.push_str(&format!("![{alt}]({path})\n\n"));
                    } else {
                        output.push_str(&format!("_本地图片资产：`{asset_id}`_\n\n"));
                    }
                }
            }
        }
    }

    output.push_str("## 项目关系\n\n");
    let relations = document["relations"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if relations.is_empty() {
        output.push_str("_暂无关系_\n\n");
    } else {
        for relation in relations {
            let label = if text(&relation, "customLabel").is_empty() {
                text(&relation, "relationType")
            } else {
                text(&relation, "customLabel")
            };
            output.push_str(&format!(
                "- **{}** → **{}**（{} / {}）",
                text(&relation, "sourceTitle"),
                text(&relation, "targetTitle"),
                text(&relation, "relationClass"),
                label
            ));
            let evidence = text(&relation, "evidenceLocation");
            if !evidence.is_empty() {
                output.push_str(&format!("；证据：{evidence}"));
            }
            let description = text(&relation, "descriptionMd");
            if !description.is_empty() {
                output.push_str(&format!("\n  \n  {description}"));
            }
            output.push('\n');
        }
        output.push('\n');
    }
    output
}

fn render_module(output: &mut String, document: &Value, module: Option<&Value>) {
    let module_id = module.map(|value| text(value, "id"));
    let heading = module.map_or_else(|| "未分组文献".to_string(), |value| text(value, "name"));
    let papers = document["papers"].as_array().cloned().unwrap_or_default();
    let matching = papers
        .iter()
        .filter(|paper| {
            let ids = paper["moduleIds"].as_array().cloned().unwrap_or_default();
            match module_id.as_deref() {
                Some(id) => ids.iter().any(|value| value.as_str() == Some(id)),
                None => ids.is_empty(),
            }
        })
        .collect::<Vec<_>>();
    if matching.is_empty() && module.is_none() {
        return;
    }
    output.push_str(&format!("## {heading}\n\n"));
    if let Some(module) = module {
        let description = text(module, "description");
        if !description.is_empty() {
            output.push_str(&format!("{description}\n\n"));
        }
    }
    if matching.is_empty() {
        output.push_str("_暂无文献_\n\n");
        return;
    }
    for paper in matching {
        render_paper(output, document, paper);
    }
}

fn render_paper(output: &mut String, document: &Value, paper: &Value) {
    output.push_str(&format!("### {}\n\n", text(paper, "title")));
    let project_tags = paper["projectTags"]
        .as_array()
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .collect::<Vec<_>>()
                .join(" · ")
        })
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "—".to_string());
    output.push_str(&format!(
        "- Zotero：`{}`\n- 作者：{}\n- 年份：{}\n- 期刊：{}\n- DOI：{}\n- 重要度：{} / 5\n- 项目标签：{}\n- 阅读进度：{} / 4\n- 来源状态：{}\n\n",
        text(paper, "zoteroItemKey"),
        text(paper, "creatorsDisplay"),
        display_value(&paper["year"]),
        text(paper, "publicationTitle"),
        text(paper, "doi"),
        display_value(&paper["importance"]),
        project_tags,
        display_value(&paper["readingLevel"]),
        text(paper, "sourceState")
    ));
    let abstract_note = text(paper, "abstractNote");
    if !abstract_note.is_empty() {
        output.push_str(&format!("#### 摘要\n\n{abstract_note}\n\n"));
    }
    let paper_id = text(paper, "id");
    let entries = document["knowledgeEntries"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if entries
        .iter()
        .any(|entry| text(entry, "paperId") == paper_id)
    {
        output.push_str("#### 结构化知识\n\n");
        for entry in entries
            .iter()
            .filter(|entry| text(entry, "paperId") == paper_id)
        {
            let title = text(entry, "title");
            let title = if title.is_empty() {
                text(entry, "entryType")
            } else {
                title
            };
            output.push_str(&format!(
                "##### {} · {}\n\n{}\n\n",
                text(entry, "entryType"),
                title,
                text(entry, "contentMd")
            ));
        }
    }
    let notes = document["notes"].as_array().cloned().unwrap_or_default();
    if notes.iter().any(|note| text(note, "paperId") == paper_id) {
        output.push_str("#### 本地笔记\n\n");
        for note in notes
            .iter()
            .filter(|note| text(note, "paperId") == paper_id)
        {
            output.push_str(&format!(
                "##### {}\n\n{}\n\n",
                text(note, "title"),
                text(note, "contentMd")
            ));
        }
    }
    let zotero_notes = document["zoteroNotes"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    if zotero_notes
        .iter()
        .any(|note| text(note, "paperId") == paper_id)
    {
        output.push_str("#### Zotero 笔记（只读快照）\n\n");
        for note in zotero_notes
            .iter()
            .filter(|note| text(note, "paperId") == paper_id)
        {
            output.push_str(&format!("{}\n\n", text(note, "plainText")));
        }
    }
}

fn text(value: &Value, key: &str) -> String {
    value
        .get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

fn display_value(value: &Value) -> String {
    if value.is_null() {
        "-".to_string()
    } else if let Some(value) = value.as_str() {
        if value.is_empty() {
            "-".to_string()
        } else {
            value.to_string()
        }
    } else {
        value.to_string()
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use rusqlite::params;
    use serde_json::json;
    use uuid::Uuid;

    use crate::data_root::DataPaths;
    use crate::db::initialize_database;

    use super::{export_project_json, export_project_markdown, render_markdown};

    #[test]
    fn markdown_contains_project_paper_knowledge_note_and_relation() {
        let document = json!({
            "exportedAt": "2026-07-15T00:00:00Z",
            "project": {"name": "研究项目", "description": "描述"},
            "modules": [{"id": "m1", "name": "模块", "description": "模块说明"}],
            "papers": [{"id":"p1", "title":"论文", "moduleIds":["m1"],
                "zoteroItemKey":"ABCDEFGH", "creatorsDisplay":"作者", "year":2026,
                "publicationTitle":"期刊", "doi":"10.1/test", "importance":5,
                "projectTags":["核心"], "readingLevel":4, "sourceState":"available",
                "abstractNote":"摘要"}],
            "knowledgeEntries": [{"paperId":"p1", "entryType":"method", "title":"方法", "contentMd":"内容"}],
            "notes": [{"paperId":"p1", "title":"笔记", "contentMd":"笔记内容"}],
            "zoteroNotes": [],
            "relations": [{"sourceTitle":"论文", "targetTitle":"外部论文", "relationClass":"citation",
                "relationType":"cites", "customLabel":"", "evidenceLocation":"p.1", "descriptionMd":"关系说明"}]
        });
        let markdown = render_markdown(&document);
        for expected in [
            "# 研究项目",
            "## 模块",
            "### 论文",
            "方法",
            "笔记内容",
            "外部论文",
        ] {
            assert!(markdown.contains(expected), "missing {expected}");
        }
    }

    #[test]
    fn json_and_markdown_exports_include_research_data_but_not_pdf_binary() {
        let selected =
            std::env::temp_dir().join(format!("literature-mind-export-{}", Uuid::new_v4()));
        let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
        paths.ensure_layout().expect("layout should create");
        let runtime = initialize_database(&paths).expect("database should initialize");
        runtime.connection.execute_batch(
            "INSERT INTO projects(id, name, description, created_at, updated_at)
             VALUES ('project-export', 'Export project', 'Description', 'now', 'now');
             INSERT INTO modules(id, project_id, name, created_at, updated_at)
             VALUES ('module-export', 'project-export', 'Module', 'now', 'now');
             INSERT INTO papers(id, zotero_item_key, item_type, title, creators_display,
                                imported_at, refreshed_at)
             VALUES ('paper-a', 'EXPORTA1', 'journalArticle', 'Paper A', 'Author A', 'now', 'now'),
                    ('paper-b', 'EXPORTB2', 'journalArticle', 'Paper B', 'Author B', 'now', 'now');
             INSERT INTO project_papers(project_id, paper_id, importance, project_role, added_at, updated_at)
             VALUES ('project-export', 'paper-a', 5, 'core', 'now', 'now'),
                    ('project-export', 'paper-b', 2, 'supporting', 'now', 'now');
             INSERT INTO project_paper_modules(project_id, paper_id, module_id)
             VALUES ('project-export', 'paper-a', 'module-export');
             INSERT INTO knowledge_entries(id, paper_id, entry_type, title, content_md, created_at, updated_at)
             VALUES ('entry-export', 'paper-a', 'conclusion', 'Conclusion', 'Knowledge body', 'now', 'now');
             INSERT INTO notes(id, paper_id, title, content_md, created_at, updated_at)
             VALUES ('note-export', 'paper-a', 'Local note', 'Note body', 'now', 'now');
             INSERT INTO paper_relations(id, scope_project_id, relation_class, relation_type,
                                         source_paper_id, target_paper_id, description_md,
                                         evidence_location, custom_label, created_at, updated_at)
             VALUES ('relation-export', 'project-export', 'project', 'supports',
                     'paper-a', 'paper-b', 'Relation body', 'p.2', '', 'now', 'now');
             INSERT INTO graph_nodes(project_id, node_type, node_ref_id, x, y, updated_at)
             VALUES ('project-export', 'paper', 'paper-a', 12, 34, 'now');
             INSERT INTO graph_views(project_id, viewport_x, viewport_y, zoom, updated_at)
             VALUES ('project-export', 1, 2, 1.5, 'now');
             INSERT INTO research_boards(
               id, project_id, name, description, template_type, created_at, updated_at
             ) VALUES (
               'board-export', 'project-export', 'Argument board', 'Board description',
               'blank', 'now', 'now'
             );
             INSERT INTO research_board_items(
               id, board_id, item_type, ref_id, title, x, y, width, height, created_at, updated_at
             ) VALUES (
               'board-paper-export', 'board-export', 'paper', 'paper-a', 'Paper A card',
               80, 80, 300, 180, 'now', 'now'
             );
             INSERT INTO research_board_item_sources(
               id, board_id, board_item_id, source_type, source_id,
               snapshot_title, snapshot_body_md, created_at, updated_at
             ) VALUES (
               'board-source-export', 'board-export', 'board-paper-export',
               'knowledge', 'entry-export', 'Conclusion', 'Knowledge body', 'now', 'now'
             );"
        ).expect("export fixture should insert");
        runtime
            .connection
            .execute(
                "INSERT INTO attachments(id, paper_id, zotero_attachment_key, filename,
                                     local_path_cache, refreshed_at)
             VALUES ('attachment-export', 'paper-a', 'PDFTEST1', 'secret.pdf', ?1, 'now')",
                params![selected.join("secret.pdf").display().to_string()],
            )
            .expect("attachment should insert");

        let json_info = export_project_json(&runtime.connection, &paths, "project-export", false)
            .expect("JSON should export");
        let markdown_info =
            export_project_markdown(&runtime.connection, &paths, "project-export", false)
                .expect("Markdown should export");
        let raw = fs::read_to_string(&json_info.path).expect("JSON should read");
        let document: serde_json::Value = serde_json::from_str(&raw).expect("JSON should parse");
        assert_eq!(document["project"]["name"], "Export project");
        assert_eq!(document["modules"].as_array().map(Vec::len), Some(1));
        assert_eq!(document["papers"].as_array().map(Vec::len), Some(2));
        assert_eq!(
            document["knowledgeEntries"].as_array().map(Vec::len),
            Some(1)
        );
        assert_eq!(document["notes"].as_array().map(Vec::len), Some(1));
        assert_eq!(document["relations"].as_array().map(Vec::len), Some(1));
        assert_eq!(document["researchBoards"].as_array().map(Vec::len), Some(1));
        assert_eq!(
            document["researchBoards"][0]["items"][0]["sources"][0]["title"],
            "Conclusion"
        );
        assert_eq!(document["graph"]["nodes"][0]["x"], 12.0);
        assert!(!raw.contains("secret.pdf"));
        assert!(!raw.contains("attachment-export"));

        let markdown = fs::read_to_string(&markdown_info.path).expect("Markdown should read");
        for expected in [
            "# Export project",
            "## Module",
            "### Paper A",
            "Knowledge body",
            "Note body",
            "## 空间研究板",
            "Argument board",
            "Paper B",
        ] {
            assert!(markdown.contains(expected), "missing {expected}");
        }
        drop(runtime);
        fs::remove_dir_all(selected).expect("test should clean");
    }

    #[test]
    fn optional_image_export_copies_only_referenced_assets_and_writes_relative_links() {
        let selected =
            std::env::temp_dir().join(format!("literature-mind-image-export-{}", Uuid::new_v4()));
        let paths = DataPaths::from_selected_root(&selected).expect("root should validate");
        paths.ensure_layout().expect("layout should create");
        let original_dir = paths.assets.join("original");
        fs::create_dir_all(&original_dir).expect("original asset directory should create");
        fs::write(original_dir.join("board-image.png"), b"project-image")
            .expect("image fixture should write");
        fs::write(original_dir.join("unused-image.png"), b"unused-image")
            .expect("unused image fixture should write");
        let runtime = initialize_database(&paths).expect("database should initialize");
        runtime
            .connection
            .execute_batch(
                "INSERT INTO projects(id, name, created_at, updated_at)
             VALUES ('project-images', 'Image project', 'now', 'now');
             INSERT INTO research_boards(id, project_id, name, created_at, updated_at)
             VALUES ('board-images', 'project-images', 'Image board', 'now', 'now');
             INSERT INTO research_assets(
               id, content_hash, relative_path, mime_type, size_bytes, width, height,
               original_name, created_at
             ) VALUES (
               'asset-used', 'hash-used', 'assets/original/board-image.png', 'image/png',
               13, 320, 180, 'board-image.png', 'now'
             ), (
               'asset-unused', 'hash-unused', 'assets/original/unused-image.png', 'image/png',
               12, 320, 180, 'unused-image.png', 'now'
             );
             INSERT INTO research_board_items(
               id, board_id, item_type, asset_id, title, x, y, width, height, created_at, updated_at
             ) VALUES (
               'image-card', 'board-images', 'image', 'asset-used', '实验装置',
               40, 60, 320, 180, 'now', 'now'
             );",
            )
            .expect("image export fixture should insert");

        let lightweight = export_project_json(&runtime.connection, &paths, "project-images", false)
            .expect("lightweight JSON should export");
        let lightweight_raw =
            fs::read_to_string(&lightweight.path).expect("lightweight JSON should read");
        assert!(!lightweight_raw.contains("exportRelativePath"));

        let bundled_json = export_project_json(&runtime.connection, &paths, "project-images", true)
            .expect("image JSON should export");
        let bundled_raw = fs::read_to_string(&bundled_json.path).expect("bundled JSON should read");
        let bundled_document: serde_json::Value =
            serde_json::from_str(&bundled_raw).expect("bundled JSON should parse");
        assert_eq!(
            bundled_document["researchAssets"][0]["exportRelativePath"],
            "images/board-image.png"
        );
        let bundle_dir = std::path::Path::new(&bundled_json.path)
            .parent()
            .expect("bundle should have directory");
        assert_eq!(
            fs::read(bundle_dir.join("images/board-image.png")).expect("bundled image should read"),
            b"project-image"
        );
        assert!(!bundle_dir.join("images/unused-image.png").exists());

        let bundled_markdown =
            export_project_markdown(&runtime.connection, &paths, "project-images", true)
                .expect("image Markdown should export");
        let markdown =
            fs::read_to_string(&bundled_markdown.path).expect("bundled Markdown should read");
        assert!(markdown.contains("![实验装置](images/board-image.png)"));

        drop(runtime);
        fs::remove_dir_all(selected).expect("test should clean");
    }
}
