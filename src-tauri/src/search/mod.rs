use rusqlite::{params, Connection};
use serde::Serialize;

use crate::error::AppError;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FtsProbeResult {
    pub available: bool,
    pub tokenizer: String,
    pub query: String,
    pub matched_text: String,
    pub elapsed_micros: u128,
}

pub fn run_fts5_probe_impl() -> Result<FtsProbeResult, AppError> {
    let started = std::time::Instant::now();
    let connection = Connection::open_in_memory()?;
    connection
        .execute_batch("CREATE VIRTUAL TABLE probe_fts USING fts5(body, tokenize='trigram');")?;
    let source = "平流层飞艇能源系统与光伏姿态控制";
    connection.execute("INSERT INTO probe_fts(body) VALUES (?1)", params![source])?;

    let query = "流层飞";
    let matched: String = connection.query_row(
        "SELECT body FROM probe_fts WHERE probe_fts MATCH ?1 LIMIT 1",
        params![query],
        |row| row.get(0),
    )?;

    Ok(FtsProbeResult {
        available: matched == source,
        tokenizer: "trigram".to_string(),
        query: query.to_string(),
        matched_text: matched,
        elapsed_micros: started.elapsed().as_micros(),
    })
}

#[cfg(test)]
mod tests {
    use super::run_fts5_probe_impl;

    #[test]
    fn bundled_sqlite_supports_chinese_trigram_search() {
        let result = run_fts5_probe_impl().expect("FTS5 trigram probe should succeed");
        assert!(result.available);
        assert_eq!(result.query, "流层飞");
    }
}
