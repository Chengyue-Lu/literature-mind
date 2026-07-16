use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::config::{FieldMapping, FieldRule};

#[derive(Debug, Clone, Deserialize)]
pub struct RawItem {
    pub key: String,
    #[serde(default)]
    pub version: Option<u64>,
    #[serde(default)]
    pub data: Value,
    #[serde(default)]
    pub links: Value,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RawCollection {
    pub key: String,
    #[serde(default)]
    pub data: Value,
}

#[derive(Debug, Clone)]
pub struct CollectionNode {
    name: String,
    parent: Option<String>,
}

pub type CollectionIndex = HashMap<String, CollectionNode>;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MetricMatch {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeChild {
    pub item_key: String,
    pub item_type: String,
    pub title: String,
    pub content_type: String,
    pub link_mode: String,
    pub filename: String,
    pub local_path_state: String,
    pub note_preview: String,
    pub raw_field_names: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbePaper {
    pub item_key: String,
    pub version: Option<u64>,
    pub item_type: String,
    pub title: String,
    pub creators: String,
    pub year: Option<u16>,
    pub publication_title: String,
    pub extra_raw: String,
    pub impact_factor: Option<MetricMatch>,
    pub quartile: Option<MetricMatch>,
    pub collection_paths: Vec<String>,
    pub children: Vec<ProbeChild>,
    pub pdf_count: usize,
    pub note_count: usize,
    pub raw_field_names: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct CreatorData {
    pub creator_type: String,
    pub first_name: String,
    pub last_name: String,
    pub single_field_name: String,
}

#[derive(Debug, Clone)]
pub struct AttachmentData {
    pub item_key: String,
    pub title: String,
    pub filename: String,
    pub content_type: String,
    pub link_mode: String,
    pub local_path: String,
    pub is_primary: bool,
}

#[derive(Debug, Clone)]
pub struct ZoteroNoteData {
    pub item_key: String,
    pub version: Option<u64>,
    pub html_raw: String,
    pub plain_text: String,
}

#[derive(Debug, Clone)]
pub struct LibraryPaperData {
    pub item_key: String,
    pub version: Option<u64>,
    pub item_type: String,
    pub title: String,
    pub short_title: String,
    pub date_text: String,
    pub year: Option<u16>,
    pub publication_title: String,
    pub volume: String,
    pub issue: String,
    pub pages: String,
    pub doi: String,
    pub url: String,
    pub abstract_note: String,
    pub creators_display: String,
    pub creators: Vec<CreatorData>,
    pub tags: Vec<String>,
    pub collection_paths: Vec<String>,
    pub extra_raw: String,
    pub impact_factor: Option<MetricMatch>,
    pub quartile: Option<MetricMatch>,
    pub zotero_date_added: Option<String>,
    pub zotero_date_modified: Option<String>,
    pub attachments: Vec<AttachmentData>,
    pub notes: Vec<ZoteroNoteData>,
}

const IMPACT_FACTOR_PATTERNS: &[&str] = &["IF", "Impact Factor", "影响因子", "SCIIF"];
const QUARTILE_PATTERNS: &[&str] = &["JCR", "JCR Quartile", "中科院分区", "CAS"];

pub fn build_collection_index(collections: &[RawCollection]) -> CollectionIndex {
    collections
        .iter()
        .map(|collection| {
            let name = string_field(&collection.data, "name");
            let parent = optional_string_field(&collection.data, "parentCollection");
            (collection.key.clone(), CollectionNode { name, parent })
        })
        .collect()
}

pub fn parse_probe_paper(
    item: &RawItem,
    children: &[RawItem],
    collections: &CollectionIndex,
) -> ProbePaper {
    let extra_raw = string_field(&item.data, "extra");
    let parsed_children: Vec<ProbeChild> = children.iter().map(parse_child).collect();
    let pdf_count = parsed_children
        .iter()
        .filter(|child| child.content_type.eq_ignore_ascii_case("application/pdf"))
        .count();
    let note_count = parsed_children
        .iter()
        .filter(|child| child.item_type == "note")
        .count();
    let collection_paths = string_array_field(&item.data, "collections")
        .iter()
        .map(|key| collection_path(key, collections))
        .collect();

    ProbePaper {
        item_key: item.key.clone(),
        version: item.version,
        item_type: string_field(&item.data, "itemType"),
        title: string_field(&item.data, "title"),
        creators: creators_display(&item.data),
        year: parse_year(&string_field(&item.data, "date")),
        publication_title: string_field(&item.data, "publicationTitle"),
        impact_factor: find_metric(&extra_raw, IMPACT_FACTOR_PATTERNS),
        quartile: find_metric(&extra_raw, QUARTILE_PATTERNS),
        extra_raw,
        collection_paths,
        children: parsed_children,
        pdf_count,
        note_count,
        raw_field_names: object_field_names(&item.data),
    }
}

pub fn is_bibliographic_item(item: &RawItem) -> bool {
    !matches!(
        string_field(&item.data, "itemType").as_str(),
        "" | "attachment" | "note" | "annotation"
    )
}

pub fn parse_library_paper(
    item: &RawItem,
    children: &[RawItem],
    collections: &CollectionIndex,
    mapping: &FieldMapping,
) -> LibraryPaperData {
    let date_text = string_field(&item.data, "date");
    let extra_raw = string_field(&item.data, "extra");
    let impact_factor = find_configured_metric(&item.data, &extra_raw, &mapping.impact_factor);
    let quartile = find_configured_metric(&item.data, &extra_raw, &mapping.quartile);
    let mut attachments = children
        .iter()
        .filter(|child| string_field(&child.data, "itemType") == "attachment")
        .map(parse_attachment)
        .collect::<Vec<_>>();
    if let Some(index) = attachments.iter().position(|attachment| {
        attachment
            .content_type
            .eq_ignore_ascii_case("application/pdf")
    }) {
        attachments[index].is_primary = true;
    }
    let notes = children
        .iter()
        .filter(|child| string_field(&child.data, "itemType") == "note")
        .map(|child| {
            let html_raw = string_field(&child.data, "note");
            ZoteroNoteData {
                item_key: child.key.clone(),
                version: child.version,
                plain_text: html_to_plain_text(&html_raw),
                html_raw,
            }
        })
        .collect();
    let collection_paths = string_array_field(&item.data, "collections")
        .iter()
        .map(|key| collection_path(key, collections))
        .collect();
    let creators = creator_records(&item.data);
    let creators_display = creators
        .iter()
        .map(|creator| {
            if !creator.single_field_name.is_empty() {
                creator.single_field_name.clone()
            } else {
                format!("{} {}", creator.first_name, creator.last_name)
                    .trim()
                    .to_string()
            }
        })
        .filter(|name| !name.is_empty())
        .collect::<Vec<_>>()
        .join(", ");

    LibraryPaperData {
        item_key: item.key.clone(),
        version: item.version,
        item_type: string_field(&item.data, "itemType"),
        title: string_field(&item.data, "title"),
        short_title: string_field(&item.data, "shortTitle"),
        year: parse_year(&date_text),
        date_text,
        publication_title: string_field(&item.data, "publicationTitle"),
        volume: string_field(&item.data, "volume"),
        issue: string_field(&item.data, "issue"),
        pages: string_field(&item.data, "pages"),
        doi: normalize_doi(&string_field(&item.data, "DOI")),
        url: string_field(&item.data, "url"),
        abstract_note: string_field(&item.data, "abstractNote"),
        creators_display,
        creators,
        tags: tag_names(&item.data),
        collection_paths,
        extra_raw,
        impact_factor,
        quartile,
        zotero_date_added: optional_string_field(&item.data, "dateAdded"),
        zotero_date_modified: optional_string_field(&item.data, "dateModified"),
        attachments,
        notes,
    }
}

fn parse_child(item: &RawItem) -> ProbeChild {
    let item_type = string_field(&item.data, "itemType");
    let filename = string_field(&item.data, "filename");
    let data_path = optional_string_field(&item.data, "path");
    let enclosure = item
        .links
        .get("enclosure")
        .and_then(|value| value.get("href"))
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty());
    let local_path_state = match (data_path.as_deref(), enclosure) {
        (Some(_), _) => "已解析 data.path（目录已隐藏）",
        (None, Some(_)) => "已解析 links.enclosure（目录已隐藏）",
        (None, None) => "Local API 未返回本地路径",
    }
    .to_string();

    ProbeChild {
        item_key: item.key.clone(),
        item_type,
        title: string_field(&item.data, "title"),
        content_type: string_field(&item.data, "contentType"),
        link_mode: string_field(&item.data, "linkMode"),
        filename,
        local_path_state,
        note_preview: note_preview(&string_field(&item.data, "note")),
        raw_field_names: object_field_names(&item.data),
    }
}

pub fn find_metric(extra: &str, patterns: &[&str]) -> Option<MetricMatch> {
    extra.lines().find_map(|line| {
        let (label, value) = split_label_value(line)?;
        let normalized_label = normalize_label(label);
        let matches = patterns.iter().any(|pattern| {
            let normalized_pattern = normalize_label(pattern);
            normalized_label == normalized_pattern
                || normalized_label.starts_with(&format!("{normalized_pattern} "))
                || normalized_label.starts_with(&format!("{normalized_pattern}("))
        });
        matches.then(|| MetricMatch {
            label: label.trim().to_string(),
            value: value.trim().to_string(),
        })
    })
}

fn split_label_value(line: &str) -> Option<(&str, &str)> {
    let colon = line.find(':');
    let equals = line.find('=');
    let separator = match (colon, equals) {
        (Some(left), Some(right)) => left.min(right),
        (Some(position), None) | (None, Some(position)) => position,
        (None, None) => return None,
    };
    let (label, remainder) = line.split_at(separator);
    let value = remainder.get(1..)?;
    (!label.trim().is_empty() && !value.trim().is_empty()).then_some((label, value))
}

fn normalize_label(value: &str) -> String {
    value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

pub fn collection_path(key: &str, collections: &CollectionIndex) -> String {
    let mut segments = Vec::new();
    let mut current = Some(key.to_string());
    let mut visited = HashSet::new();

    while let Some(current_key) = current {
        if !visited.insert(current_key.clone()) || visited.len() > 32 {
            segments.push("[Collection 循环]".to_string());
            break;
        }
        match collections.get(&current_key) {
            Some(node) => {
                segments.push(node.name.clone());
                current = node.parent.clone();
            }
            None => {
                segments.push(format!("[未知 Collection: {current_key}]"));
                break;
            }
        }
    }
    segments.reverse();
    segments.join(" / ")
}

fn creator_records(data: &Value) -> Vec<CreatorData> {
    data.get("creators")
        .and_then(Value::as_array)
        .map(|creators| {
            creators
                .iter()
                .map(|creator| CreatorData {
                    creator_type: string_field(creator, "creatorType"),
                    first_name: string_field(creator, "firstName"),
                    last_name: string_field(creator, "lastName"),
                    single_field_name: string_field(creator, "name"),
                })
                .collect()
        })
        .unwrap_or_default()
}

fn tag_names(data: &Value) -> Vec<String> {
    data.get("tags")
        .and_then(Value::as_array)
        .map(|tags| {
            tags.iter()
                .filter_map(|tag| optional_string_field(tag, "tag"))
                .collect()
        })
        .unwrap_or_default()
}

fn parse_attachment(item: &RawItem) -> AttachmentData {
    AttachmentData {
        item_key: item.key.clone(),
        title: string_field(&item.data, "title"),
        filename: string_field(&item.data, "filename"),
        content_type: string_field(&item.data, "contentType"),
        link_mode: string_field(&item.data, "linkMode"),
        local_path: attachment_local_path(item),
        is_primary: false,
    }
}

fn attachment_local_path(item: &RawItem) -> String {
    if let Some(path) = optional_string_field(&item.data, "path") {
        let candidate = std::path::Path::new(&path);
        if candidate.is_absolute() {
            return candidate.to_string_lossy().into_owned();
        }
    }
    item.links
        .get("enclosure")
        .and_then(|value| value.get("href"))
        .and_then(Value::as_str)
        .and_then(|href| reqwest::Url::parse(href).ok())
        .filter(|url| url.scheme() == "file")
        .and_then(|url| url.to_file_path().ok())
        .map(|path| path.to_string_lossy().into_owned())
        .unwrap_or_default()
}

fn find_configured_metric(data: &Value, extra: &str, rule: &FieldRule) -> Option<MetricMatch> {
    if rule.source != "extra" {
        if let Some(value) = optional_string_field(data, &rule.source) {
            return Some(MetricMatch {
                label: rule.source.clone(),
                value,
            });
        }
    }
    find_metric_strings(extra, &rule.patterns)
}

fn find_metric_strings(extra: &str, patterns: &[String]) -> Option<MetricMatch> {
    extra.lines().find_map(|line| {
        let (label, value) = split_label_value(line)?;
        let normalized_label = normalize_label(label);
        let matches = patterns.iter().any(|pattern| {
            let normalized_pattern = normalize_label(pattern);
            normalized_label == normalized_pattern
                || normalized_label.starts_with(&format!("{normalized_pattern} "))
                || normalized_label.starts_with(&format!("{normalized_pattern}("))
        });
        matches.then(|| MetricMatch {
            label: label.trim().to_string(),
            value: value.trim().to_string(),
        })
    })
}

fn html_to_plain_text(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut in_tag = false;
    for character in html.chars() {
        match character {
            '<' => in_tag = true,
            '>' => {
                in_tag = false;
                text.push(' ');
            }
            _ if !in_tag => text.push(character),
            _ => {}
        }
    }
    let decoded = text
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'");
    decoded.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn creators_display(data: &Value) -> String {
    data.get("creators")
        .and_then(Value::as_array)
        .map(|creators| {
            creators
                .iter()
                .filter_map(|creator| {
                    optional_string_field(creator, "name").or_else(|| {
                        let first = string_field(creator, "firstName");
                        let last = string_field(creator, "lastName");
                        let joined = format!("{first} {last}").trim().to_string();
                        (!joined.is_empty()).then_some(joined)
                    })
                })
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default()
}

fn parse_year(value: &str) -> Option<u16> {
    value
        .as_bytes()
        .windows(4)
        .find(|window| window.iter().all(u8::is_ascii_digit))
        .and_then(|window| std::str::from_utf8(window).ok())
        .and_then(|year| year.parse::<u16>().ok())
}

fn normalize_doi(value: &str) -> String {
    let trimmed = value.trim();
    let without_prefix = [
        "https://doi.org/",
        "http://doi.org/",
        "https://dx.doi.org/",
        "http://dx.doi.org/",
        "doi:",
    ]
    .iter()
    .find_map(|prefix| {
        trimmed
            .get(..prefix.len())
            .filter(|head| head.eq_ignore_ascii_case(prefix))
            .map(|_| &trimmed[prefix.len()..])
    })
    .unwrap_or(trimmed);
    without_prefix.trim().to_ascii_lowercase()
}

pub(crate) fn translated_title_from_extra(extra: &str) -> String {
    extra
        .lines()
        .find_map(|line| {
            let (key, value) = line.split_once(':').or_else(|| line.split_once('='))?;
            let normalized_key = key
                .chars()
                .filter(|character| {
                    !character.is_whitespace() && *character != '_' && *character != '-'
                })
                .flat_map(char::to_lowercase)
                .collect::<String>();
            let supported = matches!(
                normalized_key.as_str(),
                "titletranslation" | "translatedtitle" | "标题翻译" | "中文标题" | "译名"
            );
            let value = value.trim();
            (supported && !value.is_empty()).then(|| value.to_string())
        })
        .unwrap_or_default()
}

fn note_preview(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut in_tag = false;
    for character in html.chars() {
        match character {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => text.push(character),
            _ => {}
        }
    }
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    compact.chars().take(120).collect()
}

fn string_field(value: &Value, field: &str) -> String {
    value
        .get(field)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string()
}

fn optional_string_field(value: &Value, field: &str) -> Option<String> {
    value
        .get(field)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
}

fn string_array_field(value: &Value, field: &str) -> Vec<String> {
    value
        .get(field)
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .map(ToString::to_string)
                .collect()
        })
        .unwrap_or_default()
}

fn object_field_names(value: &Value) -> Vec<String> {
    let mut fields = value
        .as_object()
        .map(|object| object.keys().cloned().collect::<Vec<_>>())
        .unwrap_or_default();
    fields.sort();
    fields
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{
        build_collection_index, collection_path, find_metric, normalize_doi, parse_library_paper,
        parse_probe_paper, parse_year, translated_title_from_extra, RawCollection, RawItem,
        IMPACT_FACTOR_PATTERNS, QUARTILE_PATTERNS,
    };
    use crate::config::AppConfig;

    #[test]
    fn parses_colon_and_equals_metric_mappings() {
        let extra = "Citation Key: demo\nIF: 12.4\nJCR Quartile = Q1";
        assert_eq!(
            find_metric(extra, IMPACT_FACTOR_PATTERNS)
                .expect("IF should match")
                .value,
            "12.4"
        );
        assert_eq!(
            find_metric(extra, QUARTILE_PATTERNS)
                .expect("quartile should match")
                .value,
            "Q1"
        );
    }

    #[test]
    fn parses_translated_title_from_common_extra_keys() {
        assert_eq!(
            translated_title_from_extra(
                "Citation Key: demo\nTitle Translation: 面向科研的知识图谱"
            ),
            "面向科研的知识图谱"
        );
        assert_eq!(
            translated_title_from_extra("中文标题 = 本地优先的文献工作台"),
            "本地优先的文献工作台"
        );
        assert!(translated_title_from_extra("IF: 9.2").is_empty());
    }

    #[test]
    fn normalizes_doi_urls_and_extracts_year_from_free_text() {
        assert_eq!(
            normalize_doi(" HTTPS://doi.org/10.1000/ABC.Def "),
            "10.1000/abc.def"
        );
        assert_eq!(normalize_doi("doi: 10.5555/Test"), "10.5555/test");
        assert_eq!(parse_year("Spring 2026 online"), Some(2026));
        assert_eq!(parse_year("undated"), None);
    }

    #[test]
    fn builds_nested_collection_paths() {
        let collections = vec![
            RawCollection {
                key: "ROOT0001".to_string(),
                data: json!({"name": "能源系统", "parentCollection": false}),
            },
            RawCollection {
                key: "CHILD001".to_string(),
                data: json!({"name": "光伏姿态", "parentCollection": "ROOT0001"}),
            },
        ];
        let index = build_collection_index(&collections);
        assert_eq!(collection_path("CHILD001", &index), "能源系统 / 光伏姿态");
    }

    #[test]
    fn parses_pdf_note_and_extra_without_mutating_source() {
        let paper = RawItem {
            key: "PAPER001".to_string(),
            version: Some(3),
            data: json!({
                "itemType": "journalArticle",
                "title": "脱敏样本文献",
                "date": "2025-01-20",
                "publicationTitle": "示例期刊",
                "extra": "影响因子: 8.2\n中科院分区 = 1区",
                "collections": []
            }),
            links: json!({}),
        };
        let children = vec![
            RawItem {
                key: "PDF00001".to_string(),
                version: Some(1),
                data: json!({
                    "itemType": "attachment",
                    "title": "Full Text PDF",
                    "contentType": "application/pdf",
                    "filename": "sample.pdf",
                    "linkMode": "imported_file"
                }),
                links: json!({"enclosure": {"href": "file:///redacted/sample.pdf"}}),
            },
            RawItem {
                key: "NOTE0001".to_string(),
                version: Some(1),
                data: json!({"itemType": "note", "note": "<p>只读笔记</p>"}),
                links: json!({}),
            },
        ];
        let parsed = parse_probe_paper(&paper, &children, &Default::default());
        assert_eq!(parsed.pdf_count, 1);
        assert_eq!(parsed.note_count, 1);
        assert_eq!(parsed.impact_factor.expect("IF should parse").value, "8.2");
        assert_eq!(parsed.quartile.expect("quartile should parse").value, "1区");
    }

    #[test]
    fn parses_complete_import_record_with_creators_tags_path_and_plain_note() {
        let collections = build_collection_index(&[RawCollection {
            key: "COLL0001".to_string(),
            data: json!({"name": "光伏姿态", "parentCollection": false}),
        }]);
        let paper = RawItem {
            key: "AB12CD34".to_string(),
            version: Some(9),
            data: json!({
                "itemType": "journalArticle",
                "title": "完整导入样本",
                "shortTitle": "导入样本",
                "date": "2024-06",
                "publicationTitle": "示例期刊",
                "DOI": "10.0000/example",
                "creators": [{"creatorType": "author", "firstName": "A", "lastName": "Author"}],
                "tags": [{"tag": "能源"}],
                "collections": ["COLL0001"],
                "extra": "影响因子: 7.1\nJCR Quartile: Q1"
            }),
            links: json!({}),
        };
        let children = vec![
            RawItem {
                key: "PDF00001".to_string(),
                version: Some(1),
                data: json!({
                    "itemType": "attachment",
                    "title": "PDF",
                    "contentType": "application/pdf",
                    "filename": "sample.pdf",
                    "linkMode": "imported_file"
                }),
                links: json!({"enclosure": {"href": "file:///C:/redacted/sample.pdf"}}),
            },
            RawItem {
                key: "NOTE0001".to_string(),
                version: Some(2),
                data: json!({"itemType": "note", "note": "<p>只读 &amp; 可搜索</p>"}),
                links: json!({}),
            },
        ];
        let parsed = parse_library_paper(
            &paper,
            &children,
            &collections,
            &AppConfig::default().field_mapping,
        );
        assert_eq!(parsed.creators.len(), 1);
        assert_eq!(parsed.creators_display, "A Author");
        assert_eq!(parsed.tags, ["能源"]);
        assert_eq!(parsed.collection_paths, ["光伏姿态"]);
        assert_eq!(parsed.attachments.len(), 1);
        assert!(parsed.attachments[0].is_primary);
        assert!(parsed.attachments[0].local_path.ends_with("sample.pdf"));
        assert_eq!(parsed.notes[0].plain_text, "只读 & 可搜索");
        assert_eq!(parsed.impact_factor.expect("IF should map").value, "7.1");
    }
}
