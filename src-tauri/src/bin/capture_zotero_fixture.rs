use std::fs;
use std::path::Path;

use literature_mind_lib::{run_probe, sanitized_fixture, validate_sanitized_fixture};

#[tokio::main]
async fn main() -> Result<(), String> {
    let report = run_probe().await.map_err(|error| error.to_string())?;
    let fixture = sanitized_fixture(&report)?;
    validate_sanitized_fixture(&fixture)?;
    let project_root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .ok_or_else(|| "无法定位项目根目录".to_string())?;
    let output_dir = project_root.join("fixtures").join("zotero");
    fs::create_dir_all(&output_dir).map_err(|error| error.to_string())?;
    let output = output_dir.join("phase0-real-sanitized.json");
    let json = serde_json::to_string_pretty(&fixture).map_err(|error| error.to_string())?;
    fs::write(&output, json).map_err(|error| error.to_string())?;
    println!("已生成脱敏 fixture：{}", output.display());
    Ok(())
}
