import { useEffect, useMemo, useRef, useState } from "react";

import type { SearchEntityType, SearchRequest, SearchResponse, SearchResult, SearchScope } from "../../types/localSearch";
import type { Project, ResearchModule } from "../../types/workspace";
import { relationApi } from "../relations/relationApi";
import { knowledgeApi } from "../knowledge/knowledgeApi";
import { toErrorMessage } from "../zotero/probeApi";
import { searchApi } from "./searchApi";

const ENTITY_LABELS: Record<SearchEntityType, string> = {
  paper: "文献",
  knowledge_entry: "关键条目",
  note: "本地笔记",
  standalone_note: "独立笔记",
  zotero_note: "Zotero 笔记",
  relation: "关系",
};
const DEFAULT_PROJECT_TAGS = ["核心", "综述", "方法", "数据", "验证", "比较", "候选"];

interface LocalSearchDialogProps {
  preferAddToCurrentProject?: boolean;
  currentProjectId: string | null;
  currentPaperId: string | null;
  projects: Project[];
  modules: ResearchModule[];
  onClose: () => void;
  onOpenZotero?: () => void;
  onOpenResult: (result: SearchResult, projectId: string | null) => Promise<void>;
  onProjectChanged: () => Promise<void>;
}

export function LocalSearchDialog({ preferAddToCurrentProject = false, currentProjectId, currentPaperId, projects, modules, onClose, onOpenZotero, onOpenResult, onProjectChanged }: LocalSearchDialogProps) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<SearchScope>(preferAddToCurrentProject ? "all_projects" : currentProjectId ? "current_project" : "all_projects");
  const [entityTypes, setEntityTypes] = useState<SearchEntityType[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [moduleId, setModuleId] = useState<string | null>(null);
  const [readingLevel, setReadingLevel] = useState<number | null>(null);
  const [importance, setImportance] = useState<number | null>(null);
  const [projectTag, setProjectTag] = useState<string | null>(null);
  const [addTags, setAddTags] = useState<string[]>([]);
  const [commonTags, setCommonTags] = useState<string[]>(DEFAULT_PROJECT_TAGS);
  const [yearFrom, setYearFrom] = useState<number | null>(null);
  const [yearTo, setYearTo] = useState<number | null>(null);
  const [publicationTitle, setPublicationTitle] = useState("");
  const [relationType, setRelationType] = useState("");
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [rebuildMessage, setRebuildMessage] = useState("");
  const searchSequence = useRef(0);

  const request = (offset = 0): SearchRequest => ({
    query: query.trim(), scope, currentProjectId, currentPaperId, entityTypes,
    projectId, moduleId, readingLevel, importance, projectTag, yearFrom, yearTo,
    publicationTitle: publicationTitle.trim() || null,
    relationType: relationType || null,
    offset, limit: 100,
  });

  useEffect(() => {
    const sequence = ++searchSequence.current;
    if (!query.trim()) { setResponse(null); setError(""); return; }
    const timer = window.setTimeout(() => {
      setLoading(true); setError("");
      void searchApi.search(request())
        .then((result) => { if (sequence === searchSequence.current) setResponse(result); })
        .catch((reason) => { if (sequence === searchSequence.current) setError(toErrorMessage(reason)); })
        .finally(() => { if (sequence === searchSequence.current) setLoading(false); });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [query, scope, currentProjectId, currentPaperId, entityTypes, projectId, moduleId, readingLevel, importance, projectTag, yearFrom, yearTo, publicationTitle, relationType]);

  useEffect(() => {
    if (!preferAddToCurrentProject || !currentProjectId) return;
    void knowledgeApi.listProjectPaperTags(currentProjectId)
      .then((loaded) => setCommonTags([...new Set([...loaded, ...DEFAULT_PROJECT_TAGS])].slice(0, 16)))
      .catch(() => undefined);
  }, [currentProjectId, preferAddToCurrentProject]);

  const groups = useMemo(() => (Object.keys(ENTITY_LABELS) as SearchEntityType[])
    .map((type) => [type, response?.results.filter((result) => result.entityType === type) ?? []] as const)
    .filter(([, results]) => results.length), [response]);

  const toggleEntity = (type: SearchEntityType) => setEntityTypes((current) => current.includes(type)
    ? current.filter((value) => value !== type)
    : [...current, type]);

  const loadMore = async () => {
    if (!response) return;
    setLoading(true);
    try {
      const next = await searchApi.search(request(response.nextOffset));
      setResponse({ ...next, results: [...response.results, ...next.results] });
    } catch (reason) { setError(toErrorMessage(reason)); }
    finally { setLoading(false); }
  };

  const addAndOpen = async (result: SearchResult) => {
    if (!currentProjectId || !result.paperId) return;
    try {
      await relationApi.addPaperToProject(currentProjectId, result.paperId, addTags);
      await onProjectChanged();
      await onOpenResult({ ...result, inCurrentProject: true }, currentProjectId);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  return (
    <div className="modal-backdrop local-search-modal" role="dialog" aria-modal="true">
      <section className="local-search-dialog">
        <header className="local-search-header">
          <div><span className="eyebrow">{preferAddToCurrentProject ? "Paper source" : "Local research search"}</span><h2>{preferAddToCurrentProject ? "添加文献" : "搜索 LiteratureMind"}</h2></div>
          <button className="secondary" type="button" onClick={onClose}>关闭</button>
        </header>
        {preferAddToCurrentProject ? <div className="paper-source-tabs" role="tablist" aria-label="文献来源">
          <button className="is-active" role="tab" aria-selected="true" type="button">总文献库</button>
          <button role="tab" aria-selected="false" type="button" onClick={onOpenZotero}>Zotero</button>
        </div> : null}
        <div className="local-search-query">
          <input autoFocus aria-label="本地知识搜索" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="标题、作者、DOI、关键条目、笔记或关系说明" />
          <select aria-label="搜索作用域" value={scope} onChange={(event) => setScope(event.target.value as SearchScope)}>
            <option value="current_project" disabled={!currentProjectId}>当前项目</option>
            <option value="all_projects">全部项目</option>
            <option value="current_paper" disabled={!currentPaperId}>当前文献</option>
          </select>
          <button className="secondary" type="button" onClick={() => setFiltersOpen((value) => !value)}>筛选{filtersOpen ? "收起" : ""}</button>
        </div>
        {filtersOpen ? (
          <div className="search-filters">
            <fieldset><legend>实体类型</legend>{(Object.keys(ENTITY_LABELS) as SearchEntityType[]).map((type) => <label key={type}><input type="checkbox" checked={entityTypes.includes(type)} onChange={() => toggleEntity(type)} />{ENTITY_LABELS[type]}</label>)}</fieldset>
            <label>项目<select value={projectId ?? ""} onChange={(event) => setProjectId(event.target.value || null)}><option value="">全部</option>{projects.map((project) => <option value={project.id} key={project.id}>{project.name}</option>)}</select></label>
            <label>模块<select value={moduleId ?? ""} onChange={(event) => setModuleId(event.target.value || null)}><option value="">全部</option>{modules.map((module) => <option value={module.id} key={module.id}>{module.name}</option>)}</select></label>
            <label>阅读等级<select value={readingLevel ?? ""} onChange={(event) => setReadingLevel(event.target.value ? Number(event.target.value) : null)}><option value="">全部</option>{[0,1,2,3,4].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label>重要度<select value={importance ?? ""} onChange={(event) => setImportance(event.target.value ? Number(event.target.value) : null)}><option value="">全部</option>{[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
            <label>项目标签<input value={projectTag ?? ""} onChange={(event) => setProjectTag(event.target.value || null)} placeholder="例如：方法" /></label>
            <label>起始年份<input type="number" value={yearFrom ?? ""} onChange={(event) => setYearFrom(event.target.value ? Number(event.target.value) : null)} /></label>
            <label>结束年份<input type="number" value={yearTo ?? ""} onChange={(event) => setYearTo(event.target.value ? Number(event.target.value) : null)} /></label>
            <label>期刊<input value={publicationTitle} onChange={(event) => setPublicationTitle(event.target.value)} /></label>
            <label>关系类型<input value={relationType} onChange={(event) => setRelationType(event.target.value)} placeholder="如 supports" /></label>
          </div>
        ) : null}
        {preferAddToCurrentProject ? <div className="local-add-tags"><span>加入项目时附加标签（可选）</span><div>{commonTags.map((tag) => <button className={addTags.includes(tag) ? "is-selected" : ""} type="button" aria-pressed={addTags.includes(tag)} key={tag} onClick={() => setAddTags((current) => current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag])}>{tag}</button>)}</div></div> : null}
        {error ? <div className="notice is-error">{error}</div> : null}
        <div className="search-results">
          {!query.trim() ? <div className="detail-empty">输入关键词搜索本地数据库；不会搜索 PDF 正文。</div> : null}
          {query.trim() && !loading && response && !response.results.length ? <div className="detail-empty">没有匹配结果。</div> : null}
          {groups.map(([type, results]) => (
            <section className="search-result-group" key={type}>
              <h3>{ENTITY_LABELS[type]} <span>{results.length}</span></h3>
              {results.map((result) => {
                const otherProject = result.projectIds.find((id) => id !== currentProjectId) ?? null;
                const otherProjectName = projects.find((project) => project.id === otherProject)?.name;
                return (
                  <article key={`${result.entityType}:${result.entityId}`}>
                    <button className="search-result-main" type="button" onClick={() => void onOpenResult(result, result.inCurrentProject ? currentProjectId : otherProject)}>
                      <strong>{result.title || result.paperTitle}</strong>
                      {result.entityType !== "paper" && result.paperTitle ? <span>{result.paperTitle}</span> : null}
                      <p>{result.snippet || `匹配字段：${result.matchedField}`}</p>
                    </button>
                    <div>
                      {result.inCurrentProject ? <button type="button" onClick={() => void onOpenResult(result, currentProjectId)}>定位</button> : null}
                      {!result.inCurrentProject && otherProject ? <button type="button" onClick={() => void onOpenResult(result, otherProject)}>切换至 {otherProjectName ?? "其他项目"}</button> : null}
                      {!result.inCurrentProject && currentProjectId && result.paperId ? <button type="button" onClick={() => void addAndOpen(result)}>加入当前项目</button> : null}
                    </div>
                  </article>
                );
              })}
            </section>
          ))}
          {loading ? <div className="search-progress">正在搜索本地索引…</div> : null}
          {response?.hasMore ? <button className="secondary load-more" type="button" disabled={loading} onClick={() => void loadMore()}>继续加载</button> : null}
        </div>
        <footer className="local-search-footer">
          <span>{response ? `${response.results.length} 条 · ${response.elapsedMs.toFixed(1)} ms` : "首批最多 100 条"}</span>
          <span>{rebuildMessage}</span>
          <button className="secondary" type="button" onClick={() => { if (window.confirm("重建本地搜索索引？不会修改文献和笔记内容。")) void searchApi.rebuild().then((result) => setRebuildMessage(`已重建 ${result.documentCount} 条`)).catch((reason) => setError(toErrorMessage(reason))); }}>重建索引</button>
        </footer>
      </section>
    </div>
  );
}
