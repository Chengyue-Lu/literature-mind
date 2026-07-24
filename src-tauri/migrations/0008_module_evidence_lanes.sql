CREATE TABLE module_evidence_lanes (
    id TEXT PRIMARY KEY,
    module_id TEXT NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX idx_module_evidence_lanes_order
ON module_evidence_lanes(module_id, sort_order, created_at);

ALTER TABLE project_paper_modules
ADD COLUMN evidence_lane_id TEXT REFERENCES module_evidence_lanes(id) ON DELETE SET NULL;

CREATE INDEX idx_project_paper_modules_evidence_lane
ON project_paper_modules(module_id, evidence_lane_id, paper_id);

INSERT INTO module_evidence_lanes(id, module_id, title, description, sort_order, created_at, updated_at)
SELECT m.id || ':background', m.id, '背景与综述', '概念边界、背景材料与支持性研究', 0, m.created_at, m.updated_at
FROM modules m;

INSERT INTO module_evidence_lanes(id, module_id, title, description, sort_order, created_at, updated_at)
SELECT m.id || ':method', m.id, '方法与设计', '方法、数据来源与可复用实验设计', 1, m.created_at, m.updated_at
FROM modules m;

INSERT INTO module_evidence_lanes(id, module_id, title, description, sort_order, created_at, updated_at)
SELECT m.id || ':evidence', m.id, '关键证据', '直接支撑当前研究判断的核心材料', 2, m.created_at, m.updated_at
FROM modules m;

INSERT INTO module_evidence_lanes(id, module_id, title, description, sort_order, created_at, updated_at)
SELECT m.id || ':gap', m.id, '争议与缺口', '比较、验证与候选方向', 3, m.created_at, m.updated_at
FROM modules m;

UPDATE project_paper_modules
SET evidence_lane_id = module_id || ':' || CASE
    WHEN (SELECT project_role FROM project_papers pp
          WHERE pp.project_id = project_paper_modules.project_id
            AND pp.paper_id = project_paper_modules.paper_id) IN ('method', 'data') THEN 'method'
    WHEN (SELECT project_role FROM project_papers pp
          WHERE pp.project_id = project_paper_modules.project_id
            AND pp.paper_id = project_paper_modules.paper_id) = 'core' THEN 'evidence'
    WHEN (SELECT project_role FROM project_papers pp
          WHERE pp.project_id = project_paper_modules.project_id
            AND pp.paper_id = project_paper_modules.paper_id) IN ('validation', 'comparison', 'candidate') THEN 'gap'
    ELSE 'background'
END;
