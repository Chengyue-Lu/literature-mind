CREATE TABLE migration_history (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);

CREATE TABLE app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE modules (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    parent_id TEXT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    color_key TEXT NOT NULL DEFAULT 'default',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(parent_id) REFERENCES modules(id) ON DELETE CASCADE
);

CREATE INDEX idx_modules_project_parent
ON modules(project_id, parent_id, sort_order);

CREATE TABLE papers (
    id TEXT PRIMARY KEY,
    zotero_library_type TEXT NOT NULL DEFAULT 'user',
    zotero_library_id TEXT NOT NULL DEFAULT '0',
    zotero_item_key TEXT NOT NULL,
    zotero_version INTEGER,
    item_type TEXT NOT NULL,
    title TEXT NOT NULL,
    short_title TEXT NOT NULL DEFAULT '',
    date_text TEXT NOT NULL DEFAULT '',
    year INTEGER,
    publication_title TEXT NOT NULL DEFAULT '',
    volume TEXT NOT NULL DEFAULT '',
    issue TEXT NOT NULL DEFAULT '',
    pages TEXT NOT NULL DEFAULT '',
    doi TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    abstract_note TEXT NOT NULL DEFAULT '',
    creators_display TEXT NOT NULL DEFAULT '',
    tags_json TEXT NOT NULL DEFAULT '[]',
    collections_json TEXT NOT NULL DEFAULT '[]',
    extra_raw TEXT NOT NULL DEFAULT '',
    impact_factor_value TEXT NOT NULL DEFAULT '',
    impact_factor_year TEXT NOT NULL DEFAULT '',
    journal_quartile TEXT NOT NULL DEFAULT '',
    journal_metric_raw TEXT NOT NULL DEFAULT '',
    reading_level INTEGER NOT NULL DEFAULT 0,
    source_state TEXT NOT NULL DEFAULT 'available',
    zotero_date_added TEXT,
    zotero_date_modified TEXT,
    imported_at TEXT NOT NULL,
    refreshed_at TEXT NOT NULL,
    UNIQUE(zotero_library_type, zotero_library_id, zotero_item_key),
    CHECK(reading_level BETWEEN 0 AND 4)
);

CREATE INDEX idx_papers_title ON papers(title);
CREATE INDEX idx_papers_year ON papers(year);
CREATE INDEX idx_papers_doi ON papers(doi);

CREATE TABLE paper_creators (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    creator_type TEXT NOT NULL,
    first_name TEXT NOT NULL DEFAULT '',
    last_name TEXT NOT NULL DEFAULT '',
    single_field_name TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);

CREATE INDEX idx_paper_creators_paper
ON paper_creators(paper_id, sort_order);

CREATE TABLE attachments (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    zotero_attachment_key TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    filename TEXT NOT NULL DEFAULT '',
    content_type TEXT NOT NULL DEFAULT '',
    link_mode TEXT NOT NULL DEFAULT '',
    local_path_cache TEXT NOT NULL DEFAULT '',
    is_primary INTEGER NOT NULL DEFAULT 0,
    source_state TEXT NOT NULL DEFAULT 'available',
    refreshed_at TEXT NOT NULL,
    UNIQUE(paper_id, zotero_attachment_key),
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    CHECK(is_primary IN (0, 1))
);

CREATE TABLE zotero_notes (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    zotero_note_key TEXT NOT NULL,
    zotero_version INTEGER,
    html_raw TEXT NOT NULL DEFAULT '',
    plain_text TEXT NOT NULL DEFAULT '',
    refreshed_at TEXT NOT NULL,
    UNIQUE(paper_id, zotero_note_key),
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE
);

CREATE TABLE project_papers (
    project_id TEXT NOT NULL,
    paper_id TEXT NOT NULL,
    importance INTEGER NOT NULL DEFAULT 3,
    project_role TEXT NOT NULL DEFAULT 'supporting',
    added_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(project_id, paper_id),
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    CHECK(importance BETWEEN 1 AND 5)
);

CREATE INDEX idx_project_papers_paper ON project_papers(paper_id);

CREATE TABLE project_paper_modules (
    project_id TEXT NOT NULL,
    paper_id TEXT NOT NULL,
    module_id TEXT NOT NULL,
    PRIMARY KEY(project_id, paper_id, module_id),
    FOREIGN KEY(project_id, paper_id)
        REFERENCES project_papers(project_id, paper_id)
        ON DELETE CASCADE,
    FOREIGN KEY(module_id) REFERENCES modules(id) ON DELETE CASCADE
);

CREATE TABLE knowledge_entries (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    entry_type TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    content_md TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_promoted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    CHECK(entry_type IN (
        'conclusion',
        'reference_idea',
        'method',
        'data',
        'limitation',
        'question'
    )),
    CHECK(is_promoted IN (0, 1))
);

CREATE INDEX idx_knowledge_entries_paper
ON knowledge_entries(paper_id, sort_order);

CREATE TABLE notes (
    id TEXT PRIMARY KEY,
    paper_id TEXT NOT NULL,
    parent_note_id TEXT,
    title TEXT NOT NULL,
    content_md TEXT NOT NULL DEFAULT '',
    note_type TEXT NOT NULL DEFAULT 'freeform',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    FOREIGN KEY(parent_note_id) REFERENCES notes(id) ON DELETE CASCADE
);

CREATE INDEX idx_notes_paper_parent
ON notes(paper_id, parent_note_id, sort_order);

CREATE TABLE paper_relations (
    id TEXT PRIMARY KEY,
    scope_project_id TEXT,
    relation_class TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    source_paper_id TEXT NOT NULL,
    target_paper_id TEXT NOT NULL,
    description_md TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(scope_project_id) REFERENCES projects(id) ON DELETE CASCADE,
    FOREIGN KEY(source_paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    FOREIGN KEY(target_paper_id) REFERENCES papers(id) ON DELETE CASCADE,
    CHECK(source_paper_id <> target_paper_id),
    CHECK(relation_class IN ('citation', 'intellectual', 'project')),
    CHECK(relation_class <> 'project' OR scope_project_id IS NOT NULL)
);

CREATE UNIQUE INDEX idx_paper_relations_no_duplicate
ON paper_relations(
    IFNULL(scope_project_id, ''),
    relation_class,
    relation_type,
    source_paper_id,
    target_paper_id
);

CREATE INDEX idx_paper_relations_source ON paper_relations(source_paper_id);
CREATE INDEX idx_paper_relations_target ON paper_relations(target_paper_id);

CREATE TABLE graph_nodes (
    project_id TEXT NOT NULL,
    node_type TEXT NOT NULL,
    node_ref_id TEXT NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    pinned INTEGER NOT NULL DEFAULT 0,
    collapsed INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY(project_id, node_type, node_ref_id),
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CHECK(node_type IN ('project', 'module', 'paper', 'knowledge', 'external_paper')),
    CHECK(pinned IN (0, 1)),
    CHECK(collapsed IN (0, 1)),
    CHECK(hidden IN (0, 1))
);

CREATE TABLE graph_views (
    project_id TEXT PRIMARY KEY,
    viewport_x REAL NOT NULL DEFAULT 0,
    viewport_y REAL NOT NULL DEFAULT 0,
    zoom REAL NOT NULL DEFAULT 1,
    show_membership_edges INTEGER NOT NULL DEFAULT 1,
    show_relation_labels INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
    CHECK(zoom > 0),
    CHECK(show_membership_edges IN (0, 1)),
    CHECK(show_relation_labels IN (0, 1))
);

CREATE TABLE search_documents (
    rowid INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    paper_id TEXT,
    project_id TEXT,
    title TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    keywords TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    UNIQUE(entity_type, entity_id)
);

CREATE INDEX idx_search_documents_paper ON search_documents(paper_id);
CREATE INDEX idx_search_documents_project ON search_documents(project_id);

CREATE VIRTUAL TABLE search_fts USING fts5(
    title,
    body,
    keywords,
    content='search_documents',
    content_rowid='rowid',
    tokenize='trigram'
);

CREATE TRIGGER search_documents_ai
AFTER INSERT ON search_documents
BEGIN
    INSERT INTO search_fts(rowid, title, body, keywords)
    VALUES (new.rowid, new.title, new.body, new.keywords);
END;

CREATE TRIGGER search_documents_ad
AFTER DELETE ON search_documents
BEGIN
    INSERT INTO search_fts(search_fts, rowid, title, body, keywords)
    VALUES ('delete', old.rowid, old.title, old.body, old.keywords);
END;

CREATE TRIGGER search_documents_au
AFTER UPDATE ON search_documents
BEGIN
    INSERT INTO search_fts(search_fts, rowid, title, body, keywords)
    VALUES ('delete', old.rowid, old.title, old.body, old.keywords);
    INSERT INTO search_fts(rowid, title, body, keywords)
    VALUES (new.rowid, new.title, new.body, new.keywords);
END;
