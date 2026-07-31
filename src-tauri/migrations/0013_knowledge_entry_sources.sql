ALTER TABLE knowledge_entries ADD COLUMN source_kind TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_entries ADD COLUMN source_item_key TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_entries ADD COLUMN source_attachment_key TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_entries ADD COLUMN source_page_index INTEGER;
ALTER TABLE knowledge_entries ADD COLUMN source_page_label TEXT NOT NULL DEFAULT '';
ALTER TABLE knowledge_entries ADD COLUMN source_annotation_key TEXT NOT NULL DEFAULT '';

CREATE INDEX idx_knowledge_entries_source_attachment
ON knowledge_entries(source_attachment_key, source_annotation_key);
