ALTER TABLE standalone_notes
ADD COLUMN project_id TEXT REFERENCES projects(id) ON DELETE CASCADE;

ALTER TABLE standalone_notes
ADD COLUMN module_id TEXT REFERENCES modules(id) ON DELETE SET NULL;

CREATE INDEX idx_standalone_notes_scope
ON standalone_notes(project_id, module_id, sort_order);

CREATE TABLE standalone_note_links (
    id TEXT PRIMARY KEY,
    note_id TEXT NOT NULL REFERENCES standalone_notes(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK(target_type IN ('project', 'module', 'paper', 'knowledge', 'standalone_note')),
    target_ref_id TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(note_id, target_type, target_ref_id)
);

CREATE INDEX idx_standalone_note_links_note
ON standalone_note_links(note_id, target_type, target_ref_id);

CREATE INDEX idx_standalone_note_links_target
ON standalone_note_links(target_type, target_ref_id);

CREATE TRIGGER standalone_note_links_project_ad AFTER DELETE ON projects BEGIN
  DELETE FROM standalone_note_links WHERE target_type = 'project' AND target_ref_id = old.id;
END;

CREATE TRIGGER standalone_note_links_module_ad AFTER DELETE ON modules BEGIN
  DELETE FROM standalone_note_links WHERE target_type = 'module' AND target_ref_id = old.id;
END;

CREATE TRIGGER standalone_note_links_paper_ad AFTER DELETE ON papers BEGIN
  DELETE FROM standalone_note_links WHERE target_type = 'paper' AND target_ref_id = old.id;
END;

CREATE TRIGGER standalone_note_links_knowledge_ad AFTER DELETE ON knowledge_entries BEGIN
  DELETE FROM standalone_note_links WHERE target_type = 'knowledge' AND target_ref_id = old.id;
END;

CREATE TRIGGER standalone_note_links_note_ad AFTER DELETE ON standalone_notes BEGIN
  DELETE FROM standalone_note_links WHERE target_type = 'standalone_note' AND target_ref_id = old.id;
END;

DROP TRIGGER standalone_notes_search_ai;
DROP TRIGGER standalone_notes_search_au;

CREATE TRIGGER standalone_notes_search_ai AFTER INSERT ON standalone_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
  VALUES ('standalone_note', new.id, NULL, new.project_id, new.title, new.content_md,
          '独立笔记 standalone note', new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = NULL, project_id = excluded.project_id, title = excluded.title,
    body = excluded.body, keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER standalone_notes_search_au AFTER UPDATE ON standalone_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
  VALUES ('standalone_note', new.id, NULL, new.project_id, new.title, new.content_md,
          '独立笔记 standalone note', new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = NULL, project_id = excluded.project_id, title = excluded.title,
    body = excluded.body, keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

UPDATE search_documents
SET project_id = (SELECT project_id FROM standalone_notes WHERE id = search_documents.entity_id)
WHERE entity_type = 'standalone_note';
