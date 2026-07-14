use std::time::Duration;

use reqwest::{header, redirect::Policy, Client, StatusCode};
use serde::de::DeserializeOwned;

use crate::error::AppError;

use super::parser::{RawCollection, RawItem};
use super::ZOTERO_API_BASE;

pub struct ZoteroClient {
    http: Client,
}

impl ZoteroClient {
    pub fn new() -> Result<Self, AppError> {
        let http = Client::builder()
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
        Ok(Self { http })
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

    async fn get_json<T: DeserializeOwned>(&self, path: &str) -> Result<T, AppError> {
        let response = self
            .http
            .get(format!("{ZOTERO_API_BASE}{path}"))
            .send()
            .await?;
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
    use super::validate_item_key;

    #[test]
    fn accepts_zotero_item_keys() {
        assert!(validate_item_key("AB12CD34").is_ok());
    }

    #[test]
    fn rejects_path_like_item_keys() {
        assert!(validate_item_key("../items").is_err());
        assert!(validate_item_key("lower123").is_err());
    }
}
