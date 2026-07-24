ALTER TABLE standalone_notes
ADD COLUMN note_kind TEXT NOT NULL DEFAULT 'note'
CHECK(note_kind IN ('note', 'question', 'claim', 'evidence', 'counterpoint', 'method', 'conclusion'));

CREATE TABLE standalone_note_references (
    id TEXT PRIMARY KEY,
    source_note_id TEXT NOT NULL REFERENCES standalone_notes(id) ON DELETE CASCADE,
    target_type TEXT NOT NULL CHECK(target_type IN ('paper', 'note', 'knowledge', 'module')),
    target_ref_id TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    occurrence_index INTEGER NOT NULL,
    start_offset INTEGER NOT NULL,
    end_offset INTEGER NOT NULL,
    context TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(source_note_id, occurrence_index)
);

CREATE INDEX idx_standalone_note_references_source
ON standalone_note_references(source_note_id, occurrence_index);

CREATE INDEX idx_standalone_note_references_target
ON standalone_note_references(target_type, target_ref_id, source_note_id);
