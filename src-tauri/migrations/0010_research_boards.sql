CREATE TABLE research_assets (
    id TEXT PRIMARY KEY,
    content_hash TEXT NOT NULL,
    relative_path TEXT NOT NULL UNIQUE,
    mime_type TEXT NOT NULL CHECK(mime_type IN ('image/png', 'image/jpeg', 'image/webp')),
    size_bytes INTEGER NOT NULL,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    original_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(content_hash, size_bytes, mime_type)
);

CREATE TABLE research_boards (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    module_id TEXT REFERENCES modules(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    template_type TEXT NOT NULL DEFAULT 'blank'
        CHECK(template_type IN ('blank', 'claim_evidence', 'literature_compare', 'method_design')),
    pan_x REAL NOT NULL DEFAULT 0,
    pan_y REAL NOT NULL DEFAULT 0,
    zoom REAL NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_research_boards_project
ON research_boards(project_id, sort_order, updated_at);

CREATE TABLE research_board_items (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES research_boards(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK(item_type IN ('paper', 'note', 'knowledge', 'image', 'text', 'section')),
    ref_id TEXT,
    asset_id TEXT REFERENCES research_assets(id) ON DELETE SET NULL,
    title TEXT NOT NULL DEFAULT '',
    body_md TEXT NOT NULL DEFAULT '',
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL NOT NULL,
    height REAL NOT NULL,
    z_index INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_research_board_items_board
ON research_board_items(board_id, z_index, created_at);

CREATE UNIQUE INDEX idx_research_board_items_reference_unique
ON research_board_items(board_id, item_type, ref_id)
WHERE ref_id IS NOT NULL;

CREATE TABLE research_board_edges (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES research_boards(id) ON DELETE CASCADE,
    source_item_id TEXT NOT NULL REFERENCES research_board_items(id) ON DELETE CASCADE,
    target_item_id TEXT NOT NULL REFERENCES research_board_items(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL DEFAULT 'related'
        CHECK(relation_type IN ('related', 'supports', 'opposes', 'source', 'method', 'custom')),
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK(source_item_id <> target_item_id),
    UNIQUE(board_id, source_item_id, target_item_id, relation_type)
);

CREATE INDEX idx_research_board_edges_board
ON research_board_edges(board_id, created_at);

CREATE TRIGGER research_board_note_item_ad AFTER DELETE ON standalone_notes BEGIN
  DELETE FROM research_board_items WHERE item_type = 'note' AND ref_id = old.id;
END;

CREATE TRIGGER research_board_paper_item_ad AFTER DELETE ON papers BEGIN
  DELETE FROM research_board_items WHERE item_type = 'paper' AND ref_id = old.id;
END;

CREATE TRIGGER research_board_knowledge_item_ad AFTER DELETE ON knowledge_entries BEGIN
  DELETE FROM research_board_items WHERE item_type = 'knowledge' AND ref_id = old.id;
END;
