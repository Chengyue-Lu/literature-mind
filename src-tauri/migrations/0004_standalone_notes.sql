CREATE TABLE standalone_notes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    content_md TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_standalone_notes_order
ON standalone_notes(sort_order, updated_at);

CREATE TRIGGER standalone_notes_search_ai AFTER INSERT ON standalone_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('standalone_note', new.id, NULL, new.title, new.content_md, '独立笔记 standalone note', new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = NULL, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER standalone_notes_search_au AFTER UPDATE ON standalone_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('standalone_note', new.id, NULL, new.title, new.content_md, '独立笔记 standalone note', new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = NULL, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER standalone_notes_search_ad AFTER DELETE ON standalone_notes BEGIN
  DELETE FROM search_documents WHERE entity_type = 'standalone_note' AND entity_id = old.id;
END;
