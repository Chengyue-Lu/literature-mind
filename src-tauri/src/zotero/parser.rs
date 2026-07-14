use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::Value;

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

fn collection_path(key: &str, collections: &CollectionIndex) -> String {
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
        build_collection_index, collection_path, find_metric, parse_probe_paper, RawCollection,
        RawItem, IMPACT_FACTOR_PATTERNS, QUARTILE_PATTERNS,
    };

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
}
