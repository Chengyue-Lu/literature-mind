use std::time::Duration;

use reqwest::{header, redirect::Policy, Client, StatusCode, Url};
use serde::de::DeserializeOwned;

use crate::error::AppError;

use super::parser::{RawCollection, RawItem};
use super::ZOTERO_API_BASE;

pub struct ZoteroClient {
    http: Client,
    base_url: String,
}

impl ZoteroClient {
    pub fn new() -> Result<Self, AppError> {
        Self::build(ZOTERO_API_BASE.to_string())
    }

    fn build(base_url: String) -> Result<Self, AppError> {
        let http = Client::builder()
            .no_proxy()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(2))
            .timeout(Duration::from_secs(6))
            .user_agent("LiteratureMind/0.0.1 Phase0 ReadOnlyProbe")
            .default_headers({
                let mut headers = header::HeaderMap::new();
                headers.insert("Zotero-API-Version", header::HeaderValue::from_static("3"));
                headers
            })
            .build()?;
        Ok(Self { http, base_url })
    }

    #[cfg(test)]
    pub(super) fn with_test_base_url(base_url: String) -> Result<Self, AppError> {
        Self::build(base_url)
    }

    pub async fn connection_sample(&self) -> Result<Vec<RawItem>, AppError> {
        self.get_json("/users/0/items?limit=1&format=json").await
    }

    pub async fn top_items(&self, limit: u8) -> Result<Vec<RawItem>, AppError> {
        let bounded = limit.clamp(1, 3);
        self.get_json(&format!("/users/0/items/top?limit={bounded}&format=json"))
            .await
    }

    pub async fn children(&self, item_key: &str) -> Result<Vec<RawItem>, AppError> {
        validate_item_key(item_key)?;
        self.get_json(&format!("/users/0/items/{item_key}/children?format=json"))
            .await
    }

    pub async fn collections(&self) -> Result<Vec<RawCollection>, AppError> {
        self.get_json("/users/0/collections?limit=100&format=json")
            .await
    }

    pub async fn all_collections(&self) -> Result<Vec<RawCollection>, AppError> {
        let mut collections = Vec::new();
        for start in (0..10_000).step_by(100) {
            let page: Vec<RawCollection> = self
                .get_json(&format!(
                    "/users/0/collections?limit=100&start={start}&format=json"
                ))
                .await?;
            let page_len = page.len();
            collections.extend(page);
            if page_len < 100 {
                return Ok(collections);
            }
        }
        Err(AppError::ZoteroData(
            "Collection 数量超过安全分页上限 10000".to_string(),
        ))
    }

    pub async fn search_top(&self, query: &str, limit: u8) -> Result<Vec<RawItem>, AppError> {
        let query = query.trim();
        if query.is_empty() {
            return Err(AppError::Validation("Zotero 搜索词不能为空".to_string()));
        }
        let mut url = Url::parse(&format!("{}/users/0/items/top", self.base_url))
            .map_err(|error| AppError::ZoteroData(error.to_string()))?;
        url.query_pairs_mut()
            .append_pair("q", query)
            .append_pair("qmode", "everything")
            .append_pair("limit", &limit.clamp(1, 50).to_string())
            .append_pair("format", "json");
        self.get_url_json(url).await
    }

    pub async fn collection_top(
        &self,
        collection_key: &str,
        limit: u8,
    ) -> Result<Vec<RawItem>, AppError> {
        validate_item_key(collection_key)?;
        self.get_json(&format!(
            "/users/0/collections/{collection_key}/items/top?limit={}&format=json",
            limit.clamp(1, 50)
        ))
        .await
    }

    pub async fn item(&self, item_key: &str) -> Result<RawItem, AppError> {
        validate_item_key(item_key)?;
        self.get_json(&format!("/users/0/items/{item_key}?format=json"))
            .await
    }

    async fn get_json<T: DeserializeOwned>(&self, path: &str) -> Result<T, AppError> {
        let url = Url::parse(&format!("{}{path}", self.base_url))
            .map_err(|error| AppError::ZoteroData(error.to_string()))?;
        self.get_url_json(url).await
    }

    async fn get_url_json<T: DeserializeOwned>(&self, url: Url) -> Result<T, AppError> {
        let response = self.http.get(url).send().await?;
        let status = response.status();
        if status == StatusCode::FORBIDDEN || status == StatusCode::UNAUTHORIZED {
            return Err(AppError::ZoteroPermissionDisabled);
        }
        if !status.is_success() {
            return Err(AppError::ZoteroApi(status.as_u16()));
        }
        response
            .json::<T>()
            .await
            .map_err(|error| AppError::ZoteroData(error.to_string()))
    }
}

fn validate_item_key(item_key: &str) -> Result<(), AppError> {
    let valid = item_key.len() == 8
        && item_key
            .bytes()
            .all(|character| character.is_ascii_uppercase() || character.is_ascii_digit());
    if valid {
        Ok(())
    } else {
        Err(AppError::ZoteroData(
            "item key 不符合 8 位大写字母/数字格式".to_string(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc::{self, Receiver};
    use std::thread::{self, JoinHandle};
    use std::time::Duration;

    use crate::error::AppError;

    use super::{validate_item_key, ZoteroClient};

    struct MockResponse {
        status: u16,
        reason: &'static str,
        body: &'static str,
    }

    fn spawn_mock_server(
        responses: Vec<MockResponse>,
    ) -> (String, Receiver<String>, JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("mock server should bind");
        let address = listener
            .local_addr()
            .expect("mock server should expose its address");
        let (sender, receiver) = mpsc::channel();
        let handle = thread::spawn(move || {
            for response in responses {
                let (mut stream, _) = listener.accept().expect("mock request should arrive");
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .expect("mock read timeout should be configurable");
                let mut request = Vec::new();
                let mut buffer = [0_u8; 1024];
                loop {
                    let read = stream.read(&mut buffer).expect("mock request should read");
                    if read == 0 {
                        break;
                    }
                    request.extend_from_slice(&buffer[..read]);
                    if request.windows(4).any(|window| window == b"\r\n\r\n") {
                        break;
                    }
                }
                sender
                    .send(String::from_utf8_lossy(&request).into_owned())
                    .expect("mock request should be recorded");
                let rendered = format!(
                    "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    response.status,
                    response.reason,
                    response.body.len(),
                    response.body
                );
                stream
                    .write_all(rendered.as_bytes())
                    .expect("mock response should write");
            }
        });
        (format!("http://{address}/api"), receiver, handle)
    }

    #[test]
    fn accepts_zotero_item_keys() {
        assert!(validate_item_key("AB12CD34").is_ok());
    }

    #[test]
    fn rejects_path_like_item_keys() {
        assert!(validate_item_key("../items").is_err());
        assert!(validate_item_key("lower123").is_err());
    }

    #[tokio::test]
    async fn sends_get_with_api_version_and_parses_json() {
        let (base_url, requests, handle) = spawn_mock_server(vec![MockResponse {
            status: 200,
            reason: "OK",
            body: r#"[{"key":"AB12CD34","version":7,"data":{"itemType":"journalArticle","title":"Sample"}}]"#,
        }]);
        let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
        let items = client
            .connection_sample()
            .await
            .expect("mock item should parse");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "AB12CD34");

        let request = requests
            .recv_timeout(Duration::from_secs(2))
            .expect("request should be captured");
        let normalized = request.to_ascii_lowercase();
        assert!(normalized.starts_with("get /api/users/0/items?limit=1&format=json "));
        assert!(normalized.contains("zotero-api-version: 3"));
        assert!(!normalized.contains("post "));
        handle.join().expect("mock server should stop");
    }

    #[tokio::test]
    async fn search_encodes_user_text_and_remains_get_only() {
        let (base_url, requests, handle) = spawn_mock_server(vec![MockResponse {
            status: 200,
            reason: "OK",
            body: "[]",
        }]);
        let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
        let items = client
            .search_top("飞艇 & energy/year", 25)
            .await
            .expect("search should parse");
        assert!(items.is_empty());
        let request = requests
            .recv_timeout(Duration::from_secs(2))
            .expect("request should be captured");
        assert!(request.starts_with("GET /api/users/0/items/top?"));
        assert!(request.contains("q=%E9%A3%9E%E8%89%87+%26+energy%2Fyear"));
        assert!(request.contains("qmode=everything"));
        assert!(request.contains("limit=25"));
        assert!(!request.contains("POST "));
        handle.join().expect("mock server should stop");
    }

    #[tokio::test]
    async fn collection_top_uses_validated_read_only_endpoint() {
        let (base_url, requests, handle) = spawn_mock_server(vec![MockResponse {
            status: 200,
            reason: "OK",
            body: "[]",
        }]);
        let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
        assert!(client.collection_top("../items", 50).await.is_err());
        let items = client
            .collection_top("COLL0001", 50)
            .await
            .expect("collection should parse");
        assert!(items.is_empty());
        let request = requests
            .recv_timeout(Duration::from_secs(2))
            .expect("request should be captured");
        assert!(request
            .starts_with("GET /api/users/0/collections/COLL0001/items/top?limit=50&format=json "));
        assert!(!request.contains("POST "));
        handle.join().expect("mock server should stop");
    }

    #[tokio::test]
    async fn maps_permission_and_api_errors() {
        for (status, reason) in [(403, "Forbidden"), (404, "Not Found"), (500, "Error")] {
            let (base_url, _requests, handle) = spawn_mock_server(vec![MockResponse {
                status,
                reason,
                body: "{}",
            }]);
            let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
            let error = client
                .connection_sample()
                .await
                .expect_err("HTTP failure should be mapped");
            match status {
                403 => assert!(matches!(error, AppError::ZoteroPermissionDisabled)),
                _ => assert!(matches!(error, AppError::ZoteroApi(code) if code == status)),
            }
            handle.join().expect("mock server should stop");
        }
    }

    #[tokio::test]
    async fn rejects_invalid_success_payload() {
        let (base_url, _requests, handle) = spawn_mock_server(vec![MockResponse {
            status: 200,
            reason: "OK",
            body: "{not-json}",
        }]);
        let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
        let error = client
            .connection_sample()
            .await
            .expect_err("invalid JSON should fail");
        assert!(matches!(error, AppError::ZoteroData(_)));
        handle.join().expect("mock server should stop");
    }

    #[tokio::test]
    async fn maps_closed_loopback_port_to_unavailable() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("port probe should bind");
        let address = listener
            .local_addr()
            .expect("port probe should expose address");
        drop(listener);
        let client = ZoteroClient::with_test_base_url(format!("http://{address}/api"))
            .expect("client should build");
        let error = client
            .connection_sample()
            .await
            .expect_err("closed port should fail");
        assert!(
            matches!(error, AppError::ZoteroUnavailable),
            "unexpected error mapping: {error:?}"
        );
    }

    #[tokio::test]
    async fn does_not_follow_http_redirects() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("mock server should bind");
        let address = listener
            .local_addr()
            .expect("mock server should expose address");
        let handle = thread::spawn(move || {
            let (mut stream, _) = listener.accept().expect("mock request should arrive");
            let mut buffer = [0_u8; 1024];
            let _ = stream.read(&mut buffer).expect("mock request should read");
            stream
                .write_all(
                    b"HTTP/1.1 302 Found\r\nLocation: http://example.invalid/\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .expect("redirect response should write");
        });
        let client = ZoteroClient::with_test_base_url(format!("http://{address}/api"))
            .expect("client should build");
        let error = client
            .connection_sample()
            .await
            .expect_err("redirect should not be followed");
        assert!(matches!(error, AppError::ZoteroApi(302)));
        handle.join().expect("mock server should stop");
    }

    #[tokio::test]
    async fn runs_end_to_end_probe_against_read_only_mock() {
        let (base_url, requests, handle) = spawn_mock_server(vec![
            MockResponse {
                status: 200,
                reason: "OK",
                body: r#"[{"key":"AB12CD34","version":7,"data":{"itemType":"journalArticle","title":"Sample paper","date":"2025","publicationTitle":"Journal","creators":[{"firstName":"A","lastName":"Author"}],"collections":["COLL0001"],"extra":"IF: 6.7\nJCR Quartile = Q1"}}]"#,
            },
            MockResponse {
                status: 200,
                reason: "OK",
                body: r#"[{"key":"COLL0001","data":{"name":"Research","parentCollection":false}}]"#,
            },
            MockResponse {
                status: 200,
                reason: "OK",
                body: r#"[{"key":"PDF00001","version":1,"data":{"itemType":"attachment","title":"PDF","contentType":"application/pdf","filename":"sample.pdf","linkMode":"imported_file"},"links":{"enclosure":{"href":"file:///redacted/sample.pdf"}}},{"key":"NOTE0001","version":1,"data":{"itemType":"note","note":"<p>Read-only note</p>"}}]"#,
            },
        ]);
        let client = ZoteroClient::with_test_base_url(base_url).expect("client should build");
        let report = super::super::run_probe_with_client(&client)
            .await
            .expect("probe should succeed");
        assert_eq!(report.papers.len(), 1);
        assert_eq!(report.collection_count, 1);
        assert_eq!(report.papers[0].pdf_count, 1);
        assert_eq!(report.papers[0].note_count, 1);
        assert_eq!(
            report.papers[0]
                .impact_factor
                .as_ref()
                .expect("IF should parse")
                .value,
            "6.7"
        );
        assert_eq!(report.papers[0].collection_paths, ["Research"]);

        let captured = (0..3)
            .map(|_| {
                requests
                    .recv_timeout(Duration::from_secs(2))
                    .expect("request should be captured")
            })
            .collect::<Vec<_>>();
        assert!(captured.iter().all(|request| request.starts_with("GET ")));
        assert!(captured[0].contains("/api/users/0/items/top?limit=3&format=json"));
        assert!(captured[1].contains("/api/users/0/collections?limit=100&format=json"));
        assert!(captured[2].contains("/api/users/0/items/AB12CD34/children?format=json"));
        handle.join().expect("mock server should stop");
    }
}
