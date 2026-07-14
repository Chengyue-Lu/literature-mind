use literature_mind_lib::run_search_smoke;

#[tokio::main]
async fn main() -> Result<(), String> {
    let report = run_search_smoke()
        .await
        .map_err(|error| error.to_string())?;
    println!(
        "只读搜索复验通过：{} 个结果，{} 个书目条目，首项 {} 个 children，{} 个 Collection",
        report.matched_top_items,
        report.bibliographic_items,
        report.first_match_children,
        report.collection_count
    );
    Ok(())
}
