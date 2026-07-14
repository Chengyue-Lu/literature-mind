import { useCallback, useEffect, useMemo, useState } from "react";

import type { PaperRelation, RelationClass, RelationInput, RelationPaper } from "../../types/relation";
import { toErrorMessage } from "../zotero/probeApi";
import { MarkdownPreview } from "../knowledge/MarkdownPreview";
import { relationApi } from "./relationApi";

const CLASS_LABELS: Record<RelationClass, string> = {
  citation: "引用关系",
  intellectual: "思想关系",
  project: "项目关系",
};

const TYPE_OPTIONS: Record<RelationClass, Array<[string, string]>> = {
  citation: [["cites", "引用"]],
  intellectual: [
    ["extends", "扩展"], ["supports", "支持"], ["contradicts", "矛盾"],
    ["reuses_method", "复用方法"], ["compares_with", "比较"],
    ["provides_data_for", "提供数据"], ["validates", "验证"],
    ["reviews", "综述"], ["similar_to", "相似"],
  ],
  project: [
    ["provides_parameter", "提供参数"], ["provides_validation", "提供验证"],
    ["replaces_baseline", "替代基线"], ["candidate_for_replication", "复现实验候选"],
    ["supports_module", "支持模块"],
  ],
};

interface RelationsPanelProps {
  paperId: string;
  projectId: string | null;
  focusedRelationId?: string;
  initialTargetId?: string;
  onGraphChanged: () => Promise<void>;
  onNavigate: (paperId: string, external: boolean) => Promise<void>;
  onError: (error: string) => void;
}

export function RelationsPanel({ paperId, projectId, focusedRelationId, initialTargetId, onGraphChanged, onNavigate, onError }: RelationsPanelProps) {
  const [relations, setRelations] = useState<PaperRelation[]>([]);
  const [papers, setPapers] = useState<RelationPaper[]>([]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<PaperRelation | null>(null);
  const [targetId, setTargetId] = useState(initialTargetId ?? "");
  const [direction, setDirection] = useState<"outgoing" | "incoming">("outgoing");
  const [relationClass, setRelationClass] = useState<RelationClass>("citation");
  const [relationType, setRelationType] = useState("cites");
  const [scope, setScope] = useState<"global" | "project">("global");
  const [description, setDescription] = useState("");
  const [evidence, setEvidence] = useState("");
  const [customLabel, setCustomLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setRelations(await relationApi.listRelations(paperId, projectId));
  }, [paperId, projectId]);

  useEffect(() => { void reload().catch((reason) => onError(toErrorMessage(reason))); }, [reload, onError]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void relationApi.searchPapers(paperId, projectId, query)
        .then((loaded) => {
          setPapers(loaded);
          setTargetId((current) => current || loaded[0]?.id || "");
        })
        .catch((reason) => onError(toErrorMessage(reason)));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [onError, paperId, projectId, query]);

  const groups = useMemo(() => {
    const result: Array<[string, PaperRelation[]]> = [];
    for (const key of ["citation", "intellectual", "project", "external"] as const) {
      const items = relations.filter((relation) => {
        const otherInProject = relation.sourcePaperId === paperId
          ? relation.targetInCurrentProject
          : relation.sourceInCurrentProject;
        return key === "external" ? Boolean(projectId) && !otherInProject : otherInProject && relation.relationClass === key;
      });
      if (items.length) result.push([key === "external" ? "外部项目关系" : CLASS_LABELS[key], items]);
    }
    if (!projectId) {
      for (const relationClassKey of ["citation", "intellectual", "project"] as RelationClass[]) {
        const items = relations.filter((relation) => relation.relationClass === relationClassKey);
        if (items.length) result.push([CLASS_LABELS[relationClassKey], items]);
      }
    }
    return result;
  }, [paperId, projectId, relations]);

  const reset = (nextClass: RelationClass = "citation") => {
    setEditing(null); setDirection("outgoing"); setRelationClass(nextClass);
    setRelationType(TYPE_OPTIONS[nextClass][0]?.[0] ?? "");
    setScope(nextClass === "project" ? "project" : "global");
    setDescription(""); setEvidence(""); setCustomLabel("");
  };

  const startEdit = (relation: PaperRelation) => {
    setEditing(relation);
    const outgoing = relation.sourcePaperId === paperId;
    setDirection(outgoing ? "outgoing" : "incoming");
    setTargetId(outgoing ? relation.targetPaperId : relation.sourcePaperId);
    setRelationClass(relation.relationClass);
    setRelationType(relation.relationType);
    setScope(relation.scopeProjectId ? "project" : "global");
    setDescription(relation.descriptionMd);
    setEvidence(relation.evidenceLocation);
    setCustomLabel(relation.customLabel);
  };

  useEffect(() => {
    const relation = relations.find((candidate) => candidate.id === focusedRelationId);
    if (relation) startEdit(relation);
  }, [focusedRelationId, relations]);

  const save = async () => {
    if (!targetId) return;
    const input: RelationInput = {
      scopeProjectId: scope === "project" ? projectId : null,
      relationClass,
      relationType,
      sourcePaperId: direction === "outgoing" ? paperId : targetId,
      targetPaperId: direction === "outgoing" ? targetId : paperId,
      descriptionMd: description,
      evidenceLocation: evidence,
      customLabel,
    };
    setBusy(true);
    try {
      if (editing) await relationApi.updateRelation(editing.id, input);
      else await relationApi.createRelation(input);
      await reload(); await onGraphChanged(); reset(relationClass);
    } catch (reason) { onError(toErrorMessage(reason)); }
    finally { setBusy(false); }
  };

  const deleteItem = async (id: string) => {
    if (!window.confirm("删除该人工关系？文献本身不会被删除。")) return;
    try { await relationApi.deleteRelation(id); await reload(); await onGraphChanged(); }
    catch (reason) { onError(toErrorMessage(reason)); }
  };

  return (
    <div className="relations-panel">
      <section className="relation-list">
        {groups.length ? groups.map(([label, items]) => (
          <div className="relation-group" key={label}>
            <h3>{label}</h3>
            {items.map((relation) => {
              const outgoing = relation.sourcePaperId === paperId;
              const otherId = outgoing ? relation.targetPaperId : relation.sourcePaperId;
              const otherTitle = outgoing ? relation.targetTitle : relation.sourceTitle;
              const otherInProject = outgoing ? relation.targetInCurrentProject : relation.sourceInCurrentProject;
              return (
                <article key={relation.id}>
                  <button className="relation-summary" type="button" onClick={() => startEdit(relation)}>
                    <span>{outgoing ? "→" : "←"} {relation.customLabel || relation.relationType}</span>
                    <strong>{otherTitle}</strong>
                    <small>{relation.scopeProjectId ? "当前项目" : "全局"}{relation.evidenceLocation ? ` · ${relation.evidenceLocation}` : ""}</small>
                  </button>
                  <div>
                    <button type="button" onClick={() => void onNavigate(otherId, !otherInProject)}>{otherInProject ? "图中聚焦" : "展开外部节点"}</button>
                    {!otherInProject && projectId ? <button type="button" onClick={() => void relationApi.addPaperToProject(projectId, otherId).then(async () => { await reload(); await onGraphChanged(); }).catch((reason) => onError(toErrorMessage(reason)))}>加入项目</button> : null}
                    <button className="danger" type="button" onClick={() => void deleteItem(relation.id)}>删除</button>
                  </div>
                  {relation.descriptionMd ? <MarkdownPreview>{relation.descriptionMd}</MarkdownPreview> : null}
                </article>
              );
            })}
          </div>
        )) : <div className="detail-empty">尚未人工创建关系。</div>}
      </section>

      <section className="relation-editor">
        <div className="relation-editor-heading"><strong>{editing ? "编辑关系" : "创建关系"}</strong>{editing ? <button type="button" onClick={() => reset()}>取消编辑</button> : null}</div>
        <input aria-label="搜索关系目标" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="按标题、作者或年份筛选本地文献" />
        <select aria-label="关系目标文献" value={targetId} onChange={(event) => setTargetId(event.target.value)}>
          <option value="">选择目标文献</option>
          {papers.map((paper) => <option value={paper.id} key={paper.id}>{paper.inCurrentProject ? "[当前项目] " : "[外部] "}{paper.title}</option>)}
        </select>
        <div className="relation-form-row">
          <select aria-label="关系方向" value={direction} onChange={(event) => setDirection(event.target.value as "outgoing" | "incoming")}><option value="outgoing">当前文献 → 对方</option><option value="incoming">对方 → 当前文献</option></select>
          <select aria-label="关系类别" value={relationClass} onChange={(event) => { const next = event.target.value as RelationClass; setRelationClass(next); setRelationType(TYPE_OPTIONS[next][0]?.[0] ?? ""); if (next === "project") setScope("project"); }}>
            {(Object.keys(CLASS_LABELS) as RelationClass[]).map((key) => <option value={key} key={key}>{CLASS_LABELS[key]}</option>)}
          </select>
          <select aria-label="关系类型" value={relationType} onChange={(event) => setRelationType(event.target.value)}>{TYPE_OPTIONS[relationClass].map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
        </div>
        <select aria-label="关系作用域" value={scope} disabled={!projectId || relationClass === "project"} onChange={(event) => setScope(event.target.value as "global" | "project")}>
          <option value="global">全局关系</option>
          {projectId ? <option value="project">当前项目</option> : null}
        </select>
        <input value={customLabel} maxLength={80} onChange={(event) => setCustomLabel(event.target.value)} placeholder="可选自定义短标签" />
        <input value={evidence} maxLength={500} onChange={(event) => setEvidence(event.target.value)} placeholder="可选证据位置，如 Figure 2" />
        <textarea value={description} maxLength={20000} onChange={(event) => setDescription(event.target.value)} placeholder="可选 Markdown 关系说明" />
        <button type="button" disabled={busy || !targetId || (scope === "project" && !projectId)} onClick={() => void save()}>{editing ? "保存关系" : "创建人工关系"}</button>
      </section>
    </div>
  );
}
