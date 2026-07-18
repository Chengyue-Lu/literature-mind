CREATE TABLE workspace_view_states (
    layer_key TEXT PRIMARY KEY,
    viewport_x REAL NOT NULL DEFAULT 0,
    viewport_y REAL NOT NULL DEFAULT 0,
    zoom REAL NOT NULL DEFAULT 1 CHECK(zoom BETWEEN 0.05 AND 10),
    show_membership_edges INTEGER NOT NULL DEFAULT 1,
    show_relation_labels INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    CHECK(show_membership_edges IN (0, 1)),
    CHECK(show_relation_labels IN (0, 1))
);

INSERT OR IGNORE INTO workspace_view_states(
    layer_key, viewport_x, viewport_y, zoom,
    show_membership_edges, show_relation_labels, updated_at
)
SELECT 'project:' || project_id, viewport_x, viewport_y, zoom,
       show_membership_edges, show_relation_labels, updated_at
FROM graph_views;

CREATE TABLE workspace_session_state (
    singleton_id INTEGER PRIMARY KEY CHECK(singleton_id = 1),
    level TEXT NOT NULL DEFAULT 'universe'
        CHECK(level IN ('universe', 'project', 'module', 'paper')),
    project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    module_id TEXT,
    paper_id TEXT REFERENCES papers(id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL
);

INSERT INTO workspace_session_state(singleton_id, level, updated_at)
VALUES (1, 'universe', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

UPDATE standalone_note_positions
SET layer_key = 'module:' || (
        SELECT project_id FROM standalone_notes
        WHERE standalone_notes.id = standalone_note_positions.note_id
    ) || ':' || substr(layer_key, 8)
WHERE layer_key LIKE 'module:%'
  AND EXISTS (
      SELECT 1 FROM standalone_notes
      WHERE standalone_notes.id = standalone_note_positions.note_id
        AND standalone_notes.project_id IS NOT NULL
  );

CREATE TRIGGER workspace_view_cleanup_project
AFTER DELETE ON projects
BEGIN
    DELETE FROM workspace_view_states WHERE layer_key = 'project:' || OLD.id;
END;

CREATE TRIGGER workspace_view_cleanup_module
AFTER DELETE ON modules
BEGIN
    DELETE FROM workspace_view_states WHERE layer_key LIKE 'module:%:' || OLD.id;
END;
