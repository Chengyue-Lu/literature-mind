use std::collections::HashMap;

use rusqlite::OptionalExtension;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

use crate::config::ensure_config;
use crate::error::AppError;
use crate::models::knowledge::{
    KnowledgeEntryInput, KnowledgeEntrySourceInput, PaperProjectMembership,
};
use crate::models::library::{ImportPaperInput, ImportedPaper};
use crate::models::plugin_bridge::{
    PluginCaptureResult, PluginExcerptInput, PluginPairingResult, PluginPaperInput,
    PluginPaperStatus, PluginTargetModule, PluginTargetProject,
};
use crate::services::{knowledge_service, library_service, workspace_service};
use crate::state::AppState;
use crate::zotero::client::ZoteroClient;

pub const PLUGIN_BRIDGE_HOST: &str = "127.0.0.1";
pub const PLUGIN_BRIDGE_PORT: u16 = 23120;
pub const PLUGIN_CAPTURE_EVENT: &str = "plugin-capture-completed";
const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 256 * 1024;

struct HttpRequest {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Vec<u8>,
}

#[derive(Debug)]
struct HttpError {
    status: u16,
    message: String,
}

struct ExistingPluginPaper {
    paper_id: String,
    paper_title: String,
    project_id: String,
    module_ids: Vec<String>,
}

impl HttpError {
    fn new(status: u16, message: impl Into<String>) -> Self {
        Self {
            status,
            message: message.into(),
        }
    }
}

impl From<AppError> for HttpError {
    fn from(error: AppError) -> Self {
        let status = match &error {
            AppError::Validation(_) => 400,
            AppError::NotFound(_) => 404,
            AppError::DataRootNotConfigured => 503,
            _ => 500,
        };
        Self::new(status, error.to_string())
    }
}

pub async fn serve(app: AppHandle) {
    let listener = match TcpListener::bind((PLUGIN_BRIDGE_HOST, PLUGIN_BRIDGE_PORT)).await {
        Ok(listener) => listener,
        Err(error) => {
            app.state::<AppState>().log_error(&format!(
                "Zotero 插件桥接无法监听 {PLUGIN_BRIDGE_HOST}:{PLUGIN_BRIDGE_PORT}：{error}"
            ));
            return;
        }
    };

    loop {
        match listener.accept().await {
            Ok((stream, _)) => {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(error) = handle_connection(stream, app.clone()).await {
                        app.state::<AppState>()
                            .log_error(&format!("Zotero 插件桥接请求处理失败：{}", error.message));
                    }
                });
            }
            Err(error) => {
                app.state::<AppState>()
                    .log_error(&format!("Zotero 插件桥接接收请求失败：{error}"));
            }
        }
    }
}

async fn handle_connection(mut stream: TcpStream, app: AppHandle) -> Result<(), HttpError> {
    let request = match read_request(&mut stream).await {
        Ok(request) => request,
        Err(error) => {
            write_response(&mut stream, error.status, json!({ "error": error.message })).await?;
            return Ok(());
        }
    };
    let response = route_request(&app, request).await;
    match response {
        Ok((status, value)) => write_response(&mut stream, status, value).await,
        Err(error) => {
            write_response(&mut stream, error.status, json!({ "error": error.message })).await
        }
    }
}

async fn route_request(app: &AppHandle, request: HttpRequest) -> Result<(u16, Value), HttpError> {
    if request.method == "GET" && request.path == "/v1/health" {
        return Ok((
            200,
            json!({
                "service": "LiteratureMind Zotero Bridge",
                "version": 1,
                "configured": app.state::<AppState>().status().map_err(HttpError::from)?.configured,
            }),
        ));
    }

    if request.method == "POST" && request.path == "/v1/pair" {
        if !app
            .state::<AppState>()
            .complete_plugin_pairing()
            .map_err(HttpError::from)?
        {
            return Err(HttpError::new(
                403,
                "LiteratureMind 当前未开启插件配对，请先在应用设置中点击“开始配对”",
            ));
        }
        let token = app
            .state::<AppState>()
            .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.plugin_bridge.token))
            .map_err(HttpError::from)?;
        return json_response(200, &PluginPairingResult { token });
    }

    authorize(app, request.headers.get("authorization"))?;
    if request.method == "GET" {
        if let Some(item_key) = paper_status_item_key(&request.path) {
            return json_response(200, &paper_status(app, item_key)?);
        }
    }
    match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/v1/session") => Ok((200, json!({ "connected": true }))),
        ("GET", "/v1/targets") => json_response(200, &list_targets(app)?),
        ("POST", "/v1/papers") => {
            let input = parse_json::<PluginPaperInput>(&request.body)?;
            let result = capture_paper(app, input).await?;
            emit_capture_completed(app, &result);
            json_response(201, &result)
        }
        ("POST", "/v1/excerpts") => {
            let input = parse_json::<PluginExcerptInput>(&request.body)?;
            let result = capture_excerpt(app, input).await?;
            emit_capture_completed(app, &result);
            json_response(201, &result)
        }
        _ => Err(HttpError::new(404, "未知的插件桥接接口")),
    }
}

fn authorize(app: &AppHandle, authorization: Option<&String>) -> Result<(), HttpError> {
    let expected = app
        .state::<AppState>()
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.plugin_bridge.token))
        .map_err(HttpError::from)?;
    let actual = authorization
        .and_then(|value| value.strip_prefix("Bearer "))
        .unwrap_or_default();
    if actual.len() != expected.len() || actual.as_bytes() != expected.as_bytes() {
        return Err(HttpError::new(401, "插件连接令牌无效"));
    }
    app.state::<AppState>()
        .mark_plugin_seen()
        .map_err(HttpError::from)?;
    Ok(())
}

fn list_targets(app: &AppHandle) -> Result<Vec<PluginTargetProject>, HttpError> {
    app.state::<AppState>()
        .with_runtime(|runtime| {
            workspace_service::list_projects(&runtime.database.connection)?
                .into_iter()
                .filter(|project| project.status == "active")
                .map(|project| {
                    let modules = workspace_service::list_modules(
                        &runtime.database.connection,
                        project.id.clone(),
                    )?
                    .into_iter()
                    .map(|module| PluginTargetModule {
                        id: module.id,
                        name: module.name,
                        parent_id: module.parent_id,
                    })
                    .collect();
                    Ok(PluginTargetProject {
                        id: project.id,
                        name: project.name,
                        modules,
                    })
                })
                .collect::<Result<Vec<_>, AppError>>()
        })
        .map_err(HttpError::from)
}

async fn capture_paper(
    app: &AppHandle,
    input: PluginPaperInput,
) -> Result<PluginCaptureResult, HttpError> {
    let project_id = input.project_id.clone();
    let module_ids = input.module_ids.clone();
    let imported = import_paper(app, input).await?;
    Ok(PluginCaptureResult {
        paper_id: imported.paper_id,
        paper_title: imported.title,
        knowledge_entry_id: None,
        project_id,
        module_ids,
    })
}

async fn capture_excerpt(
    app: &AppHandle,
    input: PluginExcerptInput,
) -> Result<PluginCaptureResult, HttpError> {
    let text = input.text.trim();
    if text.is_empty() || text.chars().count() > 100_000 {
        return Err(HttpError::new(400, "划线内容必须为 1–100000 个字符"));
    }
    let resolved = if let Some(existing) = find_existing_plugin_paper(app, &input.item_key)? {
        existing
    } else {
        let project_id = input.project_id.clone().ok_or_else(|| {
            HttpError::new(409, "该文献尚未加入 LiteratureMind，请先选择项目或模块")
        })?;
        let module_ids = input.module_id.clone().into_iter().collect::<Vec<_>>();
        let imported = import_paper(
            app,
            PluginPaperInput {
                item_key: input.item_key.clone(),
                project_id: project_id.clone(),
                module_ids: module_ids.clone(),
            },
        )
        .await?;
        ExistingPluginPaper {
            paper_id: imported.paper_id,
            paper_title: imported.title,
            project_id,
            module_ids,
        }
    };

    let title = input
        .title
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            input
                .page_label
                .as_deref()
                .filter(|page| !page.trim().is_empty())
                .map_or_else(
                    || "Zotero 划线摘录".to_string(),
                    |page| format!("Zotero 划线 · 第 {page} 页"),
                )
        });
    let mut content = text
        .lines()
        .map(|line| format!("> {line}"))
        .collect::<Vec<_>>()
        .join("\n");
    if let Some(comment) = input
        .comment
        .as_deref()
        .filter(|value| !value.trim().is_empty())
    {
        content.push_str("\n\n");
        content.push_str(comment.trim());
    }
    let source = input
        .attachment_key
        .as_deref()
        .filter(|value| !value.trim().is_empty())
        .map(|attachment_key| {
            validate_item_key(attachment_key, "Zotero PDF 附件 Key")?;
            if input.page_index.is_some_and(|page_index| page_index < 0) {
                return Err(HttpError::new(400, "PDF 页码索引不能小于 0"));
            }
            Ok(KnowledgeEntrySourceInput {
                source_kind: "zotero_pdf".to_string(),
                item_key: input.item_key.clone(),
                attachment_key: attachment_key.to_string(),
                page_index: input.page_index,
                page_label: input
                    .page_label
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(str::to_string),
                annotation_key: input
                    .annotation_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|value| !value.is_empty())
                    .map(str::to_string),
            })
        })
        .transpose()?;

    let entry = app
        .state::<AppState>()
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            knowledge_service::create_knowledge_entry(
                &mut runtime.database.connection,
                &paths,
                KnowledgeEntryInput {
                    paper_id: resolved.paper_id.clone(),
                    entry_type: input.entry_type,
                    title,
                    content_md: content,
                    source,
                },
            )
        })
        .map_err(HttpError::from)?;
    Ok(PluginCaptureResult {
        paper_id: resolved.paper_id,
        paper_title: resolved.paper_title,
        knowledge_entry_id: Some(entry.id),
        project_id: resolved.project_id,
        module_ids: resolved.module_ids,
    })
}

fn validate_item_key(value: &str, label: &str) -> Result<(), HttpError> {
    let valid = value.len() == 8
        && value
            .bytes()
            .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit());
    if valid {
        Ok(())
    } else {
        Err(HttpError::new(
            400,
            format!("{label} 必须是 8 位大写字母或数字"),
        ))
    }
}

fn paper_status_item_key(path: &str) -> Option<&str> {
    let item_key = path.strip_prefix("/v1/papers/")?.strip_suffix("/status")?;
    let valid = item_key.len() == 8
        && item_key
            .bytes()
            .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit());
    valid.then_some(item_key)
}

fn paper_status(app: &AppHandle, item_key: &str) -> Result<PluginPaperStatus, HttpError> {
    let existing = find_existing_plugin_paper(app, item_key)?;
    Ok(PluginPaperStatus {
        imported: existing.is_some(),
        paper_id: existing.as_ref().map(|paper| paper.paper_id.clone()),
        paper_title: existing.map(|paper| paper.paper_title),
    })
}

fn find_existing_plugin_paper(
    app: &AppHandle,
    item_key: &str,
) -> Result<Option<ExistingPluginPaper>, HttpError> {
    app.state::<AppState>()
        .with_runtime(|runtime| {
            let paper = runtime
                .database
                .connection
                .query_row(
                    "SELECT id, title FROM papers WHERE zotero_item_key = ?1",
                    rusqlite::params![item_key],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
                )
                .optional()?;
            let Some((paper_id, paper_title)) = paper else {
                return Ok(None);
            };
            let Some(membership) = knowledge_service::list_paper_projects(
                &runtime.database.connection,
                paper_id.clone(),
            )?
            .into_iter()
            .find(|membership| membership.project_status == "active") else {
                return Ok(None);
            };
            Ok(Some(ExistingPluginPaper {
                paper_id,
                paper_title,
                project_id: membership.project_id,
                module_ids: membership.module_ids,
            }))
        })
        .map_err(HttpError::from)
}

fn emit_capture_completed(app: &AppHandle, result: &PluginCaptureResult) {
    if let Err(error) = app.emit(PLUGIN_CAPTURE_EVENT, result) {
        app.state::<AppState>()
            .log_error(&format!("无法通知界面刷新插件采集结果：{error}"));
    }
}

async fn import_paper(
    app: &AppHandle,
    input: PluginPaperInput,
) -> Result<ImportedPaper, HttpError> {
    let import_input = resolve_import_input(app, &input)?;
    let mapping = app
        .state::<AppState>()
        .with_runtime(|runtime| Ok(ensure_config(&runtime.paths.config)?.field_mapping))
        .map_err(HttpError::from)?;
    let client = ZoteroClient::new().map_err(HttpError::from)?;
    let paper = library_service::fetch_paper(&client, &input.item_key, &mapping)
        .await
        .map_err(HttpError::from)?;
    app.state::<AppState>()
        .with_runtime_mut(|runtime| {
            let paths = runtime.paths.clone();
            library_service::import_paper(
                &mut runtime.database.connection,
                &paths,
                ImportPaperInput {
                    project_id: import_input.project_id,
                    module_ids: import_input.module_ids,
                    item_key: import_input.item_key,
                    importance: import_input.importance,
                    tags: import_input.tags,
                },
                &paper,
            )
        })
        .map_err(HttpError::from)
}

fn resolve_import_input(
    app: &AppHandle,
    input: &PluginPaperInput,
) -> Result<ImportPaperInput, HttpError> {
    app.state::<AppState>()
        .with_runtime(|runtime| {
            let paper_id = runtime
                .database
                .connection
                .query_row(
                    "SELECT id FROM papers WHERE zotero_item_key = ?1",
                    rusqlite::params![input.item_key],
                    |row| row.get::<_, String>(0),
                )
                .optional()?;
            let membership = paper_id
                .map(|paper_id| {
                    knowledge_service::list_paper_projects(&runtime.database.connection, paper_id)
                })
                .transpose()?
                .unwrap_or_default()
                .into_iter()
                .find(|membership| membership.project_id == input.project_id);

            Ok(merge_import_attributes(input, membership))
        })
        .map_err(HttpError::from)
}

fn merge_import_attributes(
    input: &PluginPaperInput,
    membership: Option<PaperProjectMembership>,
) -> ImportPaperInput {
    let (importance, tags, mut module_ids) = membership.map_or_else(
        || (3, Vec::new(), Vec::new()),
        |membership| {
            (
                membership.importance,
                membership.tags,
                membership.module_ids,
            )
        },
    );
    for module_id in &input.module_ids {
        if !module_ids.contains(module_id) {
            module_ids.push(module_id.clone());
        }
    }
    ImportPaperInput {
        project_id: input.project_id.clone(),
        module_ids,
        item_key: input.item_key.clone(),
        importance,
        tags,
    }
}

fn parse_json<T: serde::de::DeserializeOwned>(body: &[u8]) -> Result<T, HttpError> {
    serde_json::from_slice(body).map_err(|error| HttpError::new(400, format!("JSON 无效：{error}")))
}

fn json_response(status: u16, value: &impl Serialize) -> Result<(u16, Value), HttpError> {
    serde_json::to_value(value)
        .map(|value| (status, value))
        .map_err(|error| HttpError::new(500, format!("无法序列化响应：{error}")))
}

async fn read_request(stream: &mut TcpStream) -> Result<HttpRequest, HttpError> {
    let mut buffer = Vec::new();
    let header_end = loop {
        let mut chunk = [0_u8; 4096];
        let read = stream
            .read(&mut chunk)
            .await
            .map_err(|error| HttpError::new(400, format!("无法读取请求：{error}")))?;
        if read == 0 {
            return Err(HttpError::new(400, "请求提前结束"));
        }
        buffer.extend_from_slice(&chunk[..read]);
        if let Some(index) = buffer.windows(4).position(|window| window == b"\r\n\r\n") {
            break index + 4;
        }
        if buffer.len() > MAX_HEADER_BYTES {
            return Err(HttpError::new(431, "请求头过大"));
        }
    };

    let header = std::str::from_utf8(&buffer[..header_end])
        .map_err(|_| HttpError::new(400, "请求头不是 UTF-8"))?;
    let mut lines = header.split("\r\n");
    let request_line = lines
        .next()
        .ok_or_else(|| HttpError::new(400, "缺少请求行"))?;
    let mut request_parts = request_line.split_whitespace();
    let method = request_parts.next().unwrap_or_default().to_string();
    let path = request_parts
        .next()
        .unwrap_or_default()
        .split('?')
        .next()
        .unwrap_or_default()
        .to_string();
    if method.is_empty() || path.is_empty() {
        return Err(HttpError::new(400, "请求行无效"));
    }
    let headers = lines
        .filter_map(|line| line.split_once(':'))
        .map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim().to_string()))
        .collect::<HashMap<_, _>>();
    let content_length = headers
        .get("content-length")
        .map(|value| value.parse::<usize>())
        .transpose()
        .map_err(|_| HttpError::new(400, "Content-Length 无效"))?
        .unwrap_or(0);
    if content_length > MAX_BODY_BYTES {
        return Err(HttpError::new(413, "请求正文过大"));
    }
    while buffer.len() < header_end + content_length {
        let mut chunk = [0_u8; 4096];
        let read = stream
            .read(&mut chunk)
            .await
            .map_err(|error| HttpError::new(400, format!("无法读取请求正文：{error}")))?;
        if read == 0 {
            return Err(HttpError::new(400, "请求正文提前结束"));
        }
        buffer.extend_from_slice(&chunk[..read]);
    }
    Ok(HttpRequest {
        method,
        path,
        headers,
        body: buffer[header_end..header_end + content_length].to_vec(),
    })
}

async fn write_response(
    stream: &mut TcpStream,
    status: u16,
    value: Value,
) -> Result<(), HttpError> {
    let body = serde_json::to_vec(&value)
        .map_err(|error| HttpError::new(500, format!("无法序列化响应：{error}")))?;
    let reason = match status {
        200 => "OK",
        201 => "Created",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        503 => "Service Unavailable",
        _ => "Internal Server Error",
    };
    let header = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    stream
        .write_all(header.as_bytes())
        .await
        .map_err(|error| HttpError::new(500, format!("无法写入响应头：{error}")))?;
    stream
        .write_all(&body)
        .await
        .map_err(|error| HttpError::new(500, format!("无法写入响应：{error}")))
}

#[cfg(test)]
mod tests {
    use crate::models::knowledge::PaperProjectMembership;

    use super::{
        merge_import_attributes, paper_status_item_key, parse_json, PluginExcerptInput,
        PluginPaperInput,
    };

    #[test]
    fn parses_camel_case_plugin_payload() {
        let input = parse_json::<PluginPaperInput>(
            br#"{"itemKey":"ABCD1234","projectId":"project-1","moduleIds":["module-1"]}"#,
        )
        .expect("payload should parse");
        assert_eq!(input.item_key, "ABCD1234");
        assert_eq!(input.module_ids, vec!["module-1"]);
    }

    #[test]
    fn parses_excerpt_without_a_target_for_an_existing_paper() {
        let input = parse_json::<PluginExcerptInput>(
            br#"{"itemKey":"ABCD1234","text":"excerpt","entryType":"conclusion","title":"\u81ea\u5b9a\u4e49\u6807\u9898","attachmentKey":"PDF00001","pageIndex":11}"#,
        )
        .expect("targetless excerpt should parse");
        assert_eq!(input.project_id, None);
        assert_eq!(input.module_id, None);
        assert_eq!(input.attachment_key.as_deref(), Some("PDF00001"));
        assert_eq!(input.page_index, Some(11));
        assert_eq!(input.title.as_deref(), Some("自定义标题"));
    }

    #[test]
    fn recognizes_only_a_valid_paper_status_path() {
        assert_eq!(
            paper_status_item_key("/v1/papers/ABCD1234/status"),
            Some("ABCD1234")
        );
        assert_eq!(paper_status_item_key("/v1/papers/../../status"), None);
        assert_eq!(paper_status_item_key("/v1/papers/lower001/status"), None);
    }

    #[test]
    fn existing_project_attributes_are_preserved_when_adding_a_module() {
        let input = PluginPaperInput {
            item_key: "ABCD1234".to_string(),
            project_id: "project-1".to_string(),
            module_ids: vec!["module-new".to_string()],
        };
        let merged = merge_import_attributes(
            &input,
            Some(PaperProjectMembership {
                project_id: "project-1".to_string(),
                project_name: "Project".to_string(),
                project_status: "active".to_string(),
                importance: 5,
                project_role: "supporting".to_string(),
                tags: vec!["review".to_string()],
                module_ids: vec!["module-existing".to_string()],
                module_names: vec!["Existing".to_string()],
                modules: Vec::new(),
            }),
        );
        assert_eq!(merged.importance, 5);
        assert_eq!(merged.tags, vec!["review"]);
        assert_eq!(
            merged.module_ids,
            vec!["module-existing".to_string(), "module-new".to_string()]
        );
    }
}
