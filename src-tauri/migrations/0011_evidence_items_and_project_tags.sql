ALTER TABLE standalone_notes
ADD COLUMN evidence_lane_id TEXT REFERENCES module_evidence_lanes(id) ON DELETE SET NULL;

CREATE INDEX idx_standalone_notes_evidence_lane
ON standalone_notes(module_id, evidence_lane_id, id);

CREATE TABLE project_paper_tags (
    project_id TEXT NOT NULL,
    paper_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY(project_id, paper_id, tag),
    FOREIGN KEY(project_id, paper_id)
      REFERENCES project_papers(project_id, paper_id) ON DELETE CASCADE
);

CREATE INDEX idx_project_paper_tags_project
ON project_paper_tags(project_id, tag, sort_order, paper_id);

INSERT OR IGNORE INTO project_paper_tags(project_id, paper_id, tag, sort_order, created_at)
SELECT project_id, paper_id,
       CASE project_role
         WHEN 'core' THEN '核心'
         WHEN 'review' THEN '综述'
         WHEN 'method' THEN '方法'
         WHEN 'data' THEN '数据'
         WHEN 'validation' THEN '验证'
         WHEN 'comparison' THEN '比较'
         WHEN 'candidate' THEN '候选'
         ELSE project_role
       END,
       0,
       updated_at
FROM project_papers
WHERE project_role NOT IN ('', 'supporting');
