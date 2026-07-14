CREATE TRIGGER papers_search_ai AFTER INSERT ON papers BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('paper', new.id, new.id, new.title, new.abstract_note,
          new.creators_display || ' ' || new.publication_title || ' ' || new.doi || ' ' ||
          new.tags_json || ' ' || new.collections_json,
          new.refreshed_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER papers_search_au AFTER UPDATE ON papers BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('paper', new.id, new.id, new.title, new.abstract_note,
          new.creators_display || ' ' || new.publication_title || ' ' || new.doi || ' ' ||
          new.tags_json || ' ' || new.collections_json,
          new.refreshed_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
  UPDATE search_documents
  SET title = COALESCE((
        SELECT source.title || ' ' || r.relation_type || ' ' || target.title
        FROM paper_relations r
        JOIN papers source ON source.id = r.source_paper_id
        JOIN papers target ON target.id = r.target_paper_id
        WHERE r.id = search_documents.entity_id
      ), title),
      updated_at = new.refreshed_at
  WHERE entity_type = 'relation' AND entity_id IN (
    SELECT id FROM paper_relations
    WHERE source_paper_id = new.id OR target_paper_id = new.id
  );
END;

CREATE TRIGGER papers_search_ad AFTER DELETE ON papers BEGIN
  DELETE FROM search_documents WHERE entity_type = 'paper' AND entity_id = old.id;
END;

CREATE TRIGGER knowledge_search_ai AFTER INSERT ON knowledge_entries BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('knowledge_entry', new.id, new.paper_id, new.title, new.content_md, new.entry_type, new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER knowledge_search_au AFTER UPDATE ON knowledge_entries BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('knowledge_entry', new.id, new.paper_id, new.title, new.content_md, new.entry_type, new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER knowledge_search_ad AFTER DELETE ON knowledge_entries BEGIN
  DELETE FROM search_documents WHERE entity_type = 'knowledge_entry' AND entity_id = old.id;
END;

CREATE TRIGGER notes_search_ai AFTER INSERT ON notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('note', new.id, new.paper_id, new.title, new.content_md, new.note_type, new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER notes_search_au AFTER UPDATE ON notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('note', new.id, new.paper_id, new.title, new.content_md, new.note_type, new.updated_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER notes_search_ad AFTER DELETE ON notes BEGIN
  DELETE FROM search_documents WHERE entity_type = 'note' AND entity_id = old.id;
END;

CREATE TRIGGER zotero_notes_search_ai AFTER INSERT ON zotero_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('zotero_note', new.id, new.paper_id, 'Zotero Note', new.plain_text,
          new.zotero_note_key, new.refreshed_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER zotero_notes_search_au AFTER UPDATE ON zotero_notes BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
  VALUES ('zotero_note', new.id, new.paper_id, 'Zotero Note', new.plain_text,
          new.zotero_note_key, new.refreshed_at)
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
    keywords = excluded.keywords, updated_at = excluded.updated_at;
END;

CREATE TRIGGER zotero_notes_search_ad AFTER DELETE ON zotero_notes BEGIN
  DELETE FROM search_documents WHERE entity_type = 'zotero_note' AND entity_id = old.id;
END;

CREATE TRIGGER relations_search_ai AFTER INSERT ON paper_relations BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
  SELECT 'relation', new.id, new.source_paper_id, new.scope_project_id,
         source.title || ' ' || new.relation_type || ' ' || target.title,
         new.description_md,
         new.relation_class || ' ' || new.relation_type || ' ' || new.evidence_location || ' ' || new.custom_label,
         new.updated_at
  FROM papers source, papers target
  WHERE source.id = new.source_paper_id AND target.id = new.target_paper_id
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, project_id = excluded.project_id,
    title = excluded.title, body = excluded.body, keywords = excluded.keywords,
    updated_at = excluded.updated_at;
END;

CREATE TRIGGER relations_search_au AFTER UPDATE ON paper_relations BEGIN
  INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
  SELECT 'relation', new.id, new.source_paper_id, new.scope_project_id,
         source.title || ' ' || new.relation_type || ' ' || target.title,
         new.description_md,
         new.relation_class || ' ' || new.relation_type || ' ' || new.evidence_location || ' ' || new.custom_label,
         new.updated_at
  FROM papers source, papers target
  WHERE source.id = new.source_paper_id AND target.id = new.target_paper_id
  ON CONFLICT(entity_type, entity_id) DO UPDATE SET
    paper_id = excluded.paper_id, project_id = excluded.project_id,
    title = excluded.title, body = excluded.body, keywords = excluded.keywords,
    updated_at = excluded.updated_at;
END;

CREATE TRIGGER relations_search_ad AFTER DELETE ON paper_relations BEGIN
  DELETE FROM search_documents WHERE entity_type = 'relation' AND entity_id = old.id;
END;

INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
SELECT 'paper', id, id, title, abstract_note,
       creators_display || ' ' || publication_title || ' ' || doi || ' ' || tags_json || ' ' || collections_json,
       refreshed_at
FROM papers WHERE 1
ON CONFLICT(entity_type, entity_id) DO UPDATE SET
  paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
  keywords = excluded.keywords, updated_at = excluded.updated_at;

INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
SELECT 'knowledge_entry', id, paper_id, title, content_md, entry_type, updated_at
FROM knowledge_entries WHERE 1
ON CONFLICT(entity_type, entity_id) DO UPDATE SET
  paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
  keywords = excluded.keywords, updated_at = excluded.updated_at;

INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
SELECT 'note', id, paper_id, title, content_md, note_type, updated_at FROM notes WHERE 1
ON CONFLICT(entity_type, entity_id) DO UPDATE SET
  paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
  keywords = excluded.keywords, updated_at = excluded.updated_at;

INSERT INTO search_documents(entity_type, entity_id, paper_id, title, body, keywords, updated_at)
SELECT 'zotero_note', id, paper_id, 'Zotero Note', plain_text, zotero_note_key, refreshed_at
FROM zotero_notes WHERE 1
ON CONFLICT(entity_type, entity_id) DO UPDATE SET
  paper_id = excluded.paper_id, title = excluded.title, body = excluded.body,
  keywords = excluded.keywords, updated_at = excluded.updated_at;

INSERT INTO search_documents(entity_type, entity_id, paper_id, project_id, title, body, keywords, updated_at)
SELECT 'relation', r.id, r.source_paper_id, r.scope_project_id,
       source.title || ' ' || r.relation_type || ' ' || target.title,
       r.description_md,
       r.relation_class || ' ' || r.relation_type || ' ' || r.evidence_location || ' ' || r.custom_label,
       r.updated_at
FROM paper_relations r
JOIN papers source ON source.id = r.source_paper_id
JOIN papers target ON target.id = r.target_paper_id
WHERE 1
ON CONFLICT(entity_type, entity_id) DO UPDATE SET
  paper_id = excluded.paper_id, project_id = excluded.project_id,
  title = excluded.title, body = excluded.body, keywords = excluded.keywords,
  updated_at = excluded.updated_at;
