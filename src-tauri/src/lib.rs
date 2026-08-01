mod commands;
mod config;
mod data_root;
mod db;
pub mod error;
mod logging;
mod models;
mod plugin_bridge;
mod repositories;
mod search;
mod services;
mod state;
mod zotero;

pub use search::{run_fts5_probe_impl, FtsProbeResult};
pub use zotero::{
    run_probe, run_search_smoke, sanitized_fixture, validate_sanitized_fixture, MetricMatch,
    ProbeReport, SearchSmokeReport,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            use tauri::Manager;
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(state::AppState::default())
        .setup(|app| {
            use tauri::Manager;
            let state = app.state::<state::AppState>();
            state::initialize_on_startup(&state);
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                plugin_bridge::serve(app_handle).await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::initialize_data_root,
            commands::app::get_app_status,
            commands::app::get_app_preferences,
            commands::app::update_app_preferences,
            commands::app::create_manual_backup,
            commands::app::list_backups,
            commands::app::restore_backup,
            commands::board::list_research_boards,
            commands::board::get_research_board,
            commands::board::create_research_board,
            commands::board::update_research_board,
            commands::board::delete_research_board,
            commands::board::create_research_board_item,
            commands::board::update_research_board_item,
            commands::board::list_research_board_source_options,
            commands::board::deliver_research_board_source,
            commands::board::freeze_research_board_source,
            commands::board::update_research_board_source,
            commands::board::delete_research_board_source,
            commands::board::delete_research_board_item,
            commands::board::create_research_board_edge,
            commands::board::delete_research_board_edge,
            commands::board::save_research_board_viewport,
            commands::board::import_research_asset,
            commands::board::import_research_asset_from_path,
            commands::board::get_research_asset_bytes,
            commands::board::open_research_board_resource,
            commands::export::export_project_json,
            commands::export::export_project_markdown,
            commands::knowledge::get_paper_info,
            commands::knowledge::list_paper_projects,
            commands::knowledge::list_project_paper_tags,
            commands::knowledge::update_paper_project,
            commands::knowledge::list_knowledge_entries,
            commands::knowledge::create_knowledge_entry,
            commands::knowledge::update_knowledge_entry,
            commands::knowledge::delete_knowledge_entry,
            commands::knowledge::reorder_knowledge_entries,
            commands::knowledge::promote_knowledge_entry,
            commands::knowledge::list_notes,
            commands::knowledge::create_note,
            commands::knowledge::update_note,
            commands::knowledge::delete_note,
            commands::knowledge::list_standalone_notes,
            commands::knowledge::list_standalone_note_backlinks,
            commands::knowledge::create_standalone_note,
            commands::knowledge::update_standalone_note,
            commands::knowledge::delete_standalone_note,
            commands::knowledge::save_standalone_note_position,
            commands::library::search_zotero,
            commands::library::import_zotero_paper,
            commands::library::list_paper_attachments,
            commands::library::open_local_attachment,
            commands::library::open_zotero_location,
            commands::library::remove_paper_from_project,
            commands::library::update_paper_visual_attributes,
            commands::library::move_paper_to_modules,
            commands::plugin_bridge::get_plugin_bridge_info,
            commands::plugin_bridge::regenerate_plugin_bridge_token,
            commands::plugin_bridge::start_plugin_pairing,
            commands::plugin_bridge::cancel_plugin_pairing,
            commands::relation::search_relation_papers,
            commands::relation::list_paper_relations,
            commands::relation::create_paper_relation,
            commands::relation::update_paper_relation,
            commands::relation::delete_paper_relation,
            commands::relation::get_expanded_project_graph,
            commands::relation::add_related_paper_to_project,
            commands::search::search_local_knowledge,
            commands::search::rebuild_search_index,
            commands::sync::refresh_paper_zotero,
            commands::sync::refresh_project_zotero,
            commands::sync::find_rebind_candidates,
            commands::sync::rebind_paper_zotero,
            commands::sync::list_zotero_collections,
            commands::workspace::list_projects,
            commands::workspace::create_project,
            commands::workspace::update_project,
            commands::workspace::archive_project,
            commands::workspace::delete_project,
            commands::workspace::list_modules,
            commands::workspace::get_module_evidence_board,
            commands::workspace::create_evidence_lane,
            commands::workspace::update_evidence_lane,
            commands::workspace::delete_evidence_lane,
            commands::workspace::reorder_evidence_lanes,
            commands::workspace::assign_evidence_lane_batch,
            commands::workspace::assign_evidence_items_batch,
            commands::workspace::set_paper_importance_batch,
            commands::workspace::move_papers_between_modules_batch,
            commands::workspace::remove_papers_from_module_batch,
            commands::workspace::move_evidence_paper,
            commands::workspace::delete_paper_permanently,
            commands::workspace::get_paper_deletion_impact,
            commands::workspace::create_module,
            commands::workspace::update_module,
            commands::workspace::move_module,
            commands::workspace::delete_module,
            commands::workspace::get_project_graph,
            commands::workspace::save_node_positions,
            commands::workspace::save_graph_view,
            commands::workspace::list_workspace_views,
            commands::workspace::get_workspace_session,
            commands::workspace::save_workspace_view_state,
            commands::workspace::save_workspace_session,
            commands::workspace::reset_workspace_persistence,
            commands::workspace::auto_arrange_graph,
            commands::workspace::set_graph_node_hidden,
            commands::search::list_recent_papers,
            commands::zotero_check_connection,
            commands::zotero_run_probe,
            commands::run_fts5_probe,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run LiteratureMind");
}
