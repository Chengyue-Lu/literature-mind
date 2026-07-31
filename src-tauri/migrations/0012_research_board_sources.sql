DROP TRIGGER IF EXISTS research_board_note_item_ad;
DROP TRIGGER IF EXISTS research_board_paper_item_ad;
DROP TRIGGER IF EXISTS research_board_knowledge_item_ad;

CREATE TABLE research_board_item_sources (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES research_boards(id) ON DELETE CASCADE,
    board_item_id TEXT NOT NULL REFERENCES research_board_items(id) ON DELETE CASCADE,
    source_type TEXT NOT NULL CHECK(source_type IN ('knowledge', 'paper_note')),
    source_id TEXT NOT NULL,
    snapshot_title TEXT NOT NULL DEFAULT '',
    snapshot_body_md TEXT NOT NULL DEFAULT '',
    is_frozen INTEGER NOT NULL DEFAULT 0 CHECK(is_frozen IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(board_id, source_type, source_id)
);

CREATE INDEX idx_research_board_item_sources_item
ON research_board_item_sources(board_item_id, sort_order, created_at);

CREATE INDEX idx_research_board_item_sources_source
ON research_board_item_sources(source_type, source_id);
