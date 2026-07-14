use serde_json::{Map, Value};

use super::ProbeReport;

pub fn sanitized_fixture(report: &ProbeReport) -> Result<Value, String> {
    let mut value = serde_json::to_value(report).map_err(|error| error.to_string())?;
    let papers = value
        .get_mut("papers")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| "探针报告缺少 papers 数组".to_string())?;

    for (paper_index, paper) in papers.iter_mut().enumerate() {
        let Some(object) = paper.as_object_mut() else {
            return Err("探针报告包含无效 paper".to_string());
        };
        set_string(object, "itemKey", format!("PAPER{:03}", paper_index + 1));
        set_string(object, "title", format!("脱敏文献 {}", paper_index + 1));
        set_string(object, "creators", format!("作者 {}", paper_index + 1));
        set_string(object, "publicationTitle", "脱敏期刊".to_string());
        object.insert(
            "collectionPaths".to_string(),
            Value::Array(vec![Value::String(format!(
                "Collection A / Subcollection {}",
                paper_index + 1
            ))]),
        );

        let safe_extra = ["impactFactor", "quartile"]
            .iter()
            .filter_map(|field| object.get(*field).and_then(Value::as_object))
            .filter_map(|metric| {
                Some(format!(
                    "{}: {}",
                    metric.get("label")?.as_str()?,
                    metric.get("value")?.as_str()?
                ))
            })
            .collect::<Vec<_>>()
            .join("\n");
        set_string(object, "extraRaw", safe_extra);

        if let Some(children) = object.get_mut("children").and_then(Value::as_array_mut) {
            for (child_index, child) in children.iter_mut().enumerate() {
                if let Some(child_object) = child.as_object_mut() {
                    set_string(child_object, "itemKey", format!("CH{:06}", child_index + 1));
                    set_string(child_object, "title", "脱敏子条目".to_string());
                    let content_type = child_object
                        .get("contentType")
                        .and_then(Value::as_str)
                        .unwrap_or_default();
                    let filename = if content_type.eq_ignore_ascii_case("application/pdf") {
                        "redacted.pdf"
                    } else {
                        ""
                    };
                    set_string(child_object, "filename", filename.to_string());
                    set_string(
                        child_object,
                        "notePreview",
                        "[Zotero 笔记内容已脱敏]".to_string(),
                    );
                }
            }
        }
    }

    value["warnings"] = Value::Array(Vec::new());
    Ok(value)
}

pub fn validate_sanitized_fixture(value: &Value) -> Result<(), String> {
    let papers = value
        .get("papers")
        .and_then(Value::as_array)
        .ok_or_else(|| "脱敏 fixture 缺少 papers 数组".to_string())?;
    if papers.len() > 3 {
        return Err("脱敏 fixture 不得包含超过三篇样本".to_string());
    }
    for (paper_index, paper) in papers.iter().enumerate() {
        let object = paper
            .as_object()
            .ok_or_else(|| "脱敏 fixture 包含无效 paper".to_string())?;
        require_string(object, "itemKey", &format!("PAPER{:03}", paper_index + 1))?;
        require_string(object, "title", &format!("脱敏文献 {}", paper_index + 1))?;
        require_string(object, "creators", &format!("作者 {}", paper_index + 1))?;
        require_string(object, "publicationTitle", "脱敏期刊")?;

        let collections = object
            .get("collectionPaths")
            .and_then(Value::as_array)
            .ok_or_else(|| "脱敏 fixture 缺少 collectionPaths".to_string())?;
        if collections.iter().any(|path| {
            !path
                .as_str()
                .is_some_and(|path| path.starts_with("Collection A / Subcollection "))
        }) {
            return Err("脱敏 fixture 包含未替换的 Collection 路径".to_string());
        }

        let expected_extra = ["impactFactor", "quartile"]
            .iter()
            .filter_map(|field| object.get(*field).and_then(Value::as_object))
            .filter_map(|metric| {
                Some(format!(
                    "{}: {}",
                    metric.get("label")?.as_str()?,
                    metric.get("value")?.as_str()?
                ))
            })
            .collect::<Vec<_>>()
            .join("\n");
        require_string(object, "extraRaw", &expected_extra)?;

        let children = object
            .get("children")
            .and_then(Value::as_array)
            .ok_or_else(|| "脱敏 fixture 缺少 children".to_string())?;
        for (child_index, child) in children.iter().enumerate() {
            let child_object = child
                .as_object()
                .ok_or_else(|| "脱敏 fixture 包含无效 child".to_string())?;
            require_string(
                child_object,
                "itemKey",
                &format!("CH{:06}", child_index + 1),
            )?;
            require_string(child_object, "title", "脱敏子条目")?;
            require_string(child_object, "notePreview", "[Zotero 笔记内容已脱敏]")?;
            let filename = child_object
                .get("filename")
                .and_then(Value::as_str)
                .ok_or_else(|| "脱敏 fixture 缺少 filename".to_string())?;
            if !matches!(filename, "" | "redacted.pdf") {
                return Err("脱敏 fixture 包含未替换的附件名".to_string());
            }
        }
    }
    Ok(())
}

fn set_string(object: &mut Map<String, Value>, field: &str, value: String) {
    object.insert(field.to_string(), Value::String(value));
}

fn require_string(object: &Map<String, Value>, field: &str, expected: &str) -> Result<(), String> {
    match object.get(field).and_then(Value::as_str) {
        Some(actual) if actual == expected => Ok(()),
        _ => Err(format!("脱敏 fixture 的 {field} 未通过策略校验")),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use serde_json::Value;

    use super::{sanitized_fixture, validate_sanitized_fixture};
    use crate::zotero::parser::{ProbeChild, ProbePaper};
    use crate::zotero::{ConnectionReport, MetricMatch, ProbeReport, ZOTERO_API_BASE};

    #[test]
    fn removes_identifying_content_but_keeps_field_shape() {
        let report = ProbeReport {
            connection: ConnectionReport {
                connected: true,
                endpoint: ZOTERO_API_BASE,
                sample_count: 1,
                message: "ok".to_string(),
            },
            papers: vec![ProbePaper {
                item_key: "SECR3T01".to_string(),
                version: Some(2),
                item_type: "journalArticle".to_string(),
                title: "Private title".to_string(),
                creators: "Private author".to_string(),
                year: Some(2025),
                publication_title: "Private journal".to_string(),
                extra_raw: "Citation Key: private\nIF: 7.5".to_string(),
                impact_factor: Some(MetricMatch {
                    label: "IF".to_string(),
                    value: "7.5".to_string(),
                }),
                quartile: None,
                collection_paths: vec!["Private project".to_string()],
                children: vec![ProbeChild {
                    item_key: "CHILD001".to_string(),
                    item_type: "attachment".to_string(),
                    title: "Private attachment".to_string(),
                    content_type: "application/pdf".to_string(),
                    link_mode: "imported_file".to_string(),
                    filename: "secret.pdf".to_string(),
                    local_path_state: "已解析 links.enclosure（目录已隐藏）".to_string(),
                    note_preview: "private note".to_string(),
                    raw_field_names: vec!["itemType".to_string()],
                }],
                pdf_count: 1,
                note_count: 0,
                raw_field_names: vec!["title".to_string()],
            }],
            collection_count: 1,
            warnings: vec!["secret warning".to_string()],
        };

        let fixture = sanitized_fixture(&report).expect("fixture should sanitize");
        validate_sanitized_fixture(&fixture).expect("fixture policy should pass");
        let rendered = serde_json::to_string(&fixture).expect("fixture should serialize");
        for secret in [
            "Private title",
            "Private author",
            "secret.pdf",
            "private note",
            "SECR3T01",
        ] {
            assert!(!rendered.contains(secret));
        }
        assert!(rendered.contains("7.5"));
        assert!(rendered.contains("rawFieldNames"));
    }

    #[test]
    fn committed_real_fixture_passes_privacy_policy_when_present() {
        let project_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("project root should exist");
        let fixture_path = project_root
            .join("fixtures")
            .join("zotero")
            .join("phase0-real-sanitized.json");
        if !fixture_path.exists() {
            return;
        }
        let json = fs::read_to_string(fixture_path).expect("fixture should read");
        let fixture: Value = serde_json::from_str(&json).expect("fixture should parse");
        validate_sanitized_fixture(&fixture).expect("real fixture privacy policy should pass");
    }
}
