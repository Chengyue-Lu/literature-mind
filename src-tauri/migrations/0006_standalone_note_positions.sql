CREATE TABLE standalone_note_positions (
    note_id TEXT NOT NULL REFERENCES standalone_notes(id) ON DELETE CASCADE,
    layer_key TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(note_id, layer_key)
);

CREATE INDEX idx_standalone_note_positions_layer
ON standalone_note_positions(layer_key, updated_at);
