import { useEffect, useMemo, useState } from "react";

import type { ImportedPaper, PaperAttachment, ZoteroSearchResult } from "../../types/library";
import type { Project, ResearchModule } from "../../types/workspace";
import type { ZoteroCollectionItem } from "../../types/sync";
import { toErrorMessage } from "../zotero/probeApi";
import { knowledgeApi } from "../knowledge/knowledgeApi";
import { libraryApi } from "./libraryApi";

const DEFAULT_PROJECT_TAGS = ["核心", "综述", "方法", "数据", "验证", "比较", "候选"];

interface ZoteroSearchDialogProps {
  project: Project;
  modules: ResearchModule[];
  onClose: () => void;
  onOpenLibrary?: () => void;
  onImported: (paper: ImportedPaper) => Promise<void>;
  initialCollection?: ZoteroCollectionItem | null;
}

export function ZoteroSearchDialog({
  project,
  modules,
  onClose,
  onOpenLibrary,
  onImported,
  initialCollection = null,
}: ZoteroSearchDialogProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ZoteroSearchResult[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [importance, setImportance] = useState(3);
  const [tags, setTags] = useState<string[]>([]);
  const [commonTags, setCommonTags] = useState<string[]>(DEFAULT_PROJECT_TAGS);
  const [attachments, setAttachments] = useState<PaperAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selected = useMemo(
    () => results.find((result) => result.itemKey === selectedKey) ?? null,
    [results, selectedKey],
  );

  const runSearch = async () => {
    if (!query.trim() && !initialCollection) {
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setAttachments([]);
    try {
      const found = await libraryApi.searchZotero(
        query.trim(),
        project.id,
        initialCollection?.key,
      );
      setResults(found);
      setSearched(true);
      setSelectedKey(null);
    } catch (reason) {
      setError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialCollection) {
      void runSearch();
    }
    // The selected collection is fixed for the lifetime of this dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void knowledgeApi.listProjectPaperTags(project.id)
      .then((loaded) => setCommonTags([...new Set([...loaded, ...DEFAULT_PROJECT_TAGS])].slice(0, 16)))
      .catch(() => undefined);
  }, [project.id]);

  const selectResult = async (result: ZoteroSearchResult) => {
    setSelectedKey(result.itemKey);
    setModuleIds([]);
    setTags([]);
    setAttachments([]);
    setError("");
    if (result.localPaperId) {
      try {
        setAttachments(await libraryApi.listAttachments(result.localPaperId));
      } catch (reason) {
        setError(toErrorMessage(reason));
      }
    }
  };

  const importSelected = async () => {
    if (!selected) {
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const imported = await libraryApi.importPaper({
        projectId: project.id,
        moduleIds,
        itemKey: selected.itemKey,
        importance,
        tags,
      });
      await onImported(imported);
      setResults((current) =>
        current.map((result) =>
          result.itemKey === imported.itemKey
            ? { ...result, localPaperId: imported.paperId, inCurrentProject: true }
            : result,
        ),
      );
      setAttachments(await libraryApi.listAttachments(imported.paperId));
      setMessage(
        `${imported.createdGlobal ? "已创建全局文献" : "已复用全局文献"}；` +
          `${imported.attachmentCount} 个附件，${imported.noteCount} 条 Zotero 只读笔记。`,
      );
    } catch (reason) {
      setError(toErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop zotero-search-modal" role="dialog" aria-modal="true">
      <section className="zotero-search-dialog">
        <header className="search-dialog-header">
          <div>
            <span className="eyebrow">Paper source</span>
            <h2>添加文献</h2>
            <p>搜索结果将加入“{project.name}”；Zotero 原库始终只读。</p>
          </div>
          <button className="secondary" type="button" onClick={onClose}>关闭</button>
        </header>
        <div className="paper-source-tabs" role="tablist" aria-label="文献来源">
          <button role="tab" aria-selected="false" type="button" onClick={onOpenLibrary}>总文献库</button>
          <button className="is-active" role="tab" aria-selected="true" type="button">Zotero</button>
        </div>

        <form
          className="zotero-search-form"
          onSubmit={(event) => {
            event.preventDefault();
            void runSearch();
          }}
        >
          {initialCollection ? (
            <span className="collection-filter-chip" title={initialCollection.path}>
              Collection：{initialCollection.path}
            </span>
          ) : null}
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="标题、作者或年份"
          />
          <button type="submit" disabled={busy || (!query.trim() && !initialCollection)}>
            {busy ? "正在读取…" : "搜索 Zotero"}
          </button>
        </form>

        {error ? <div className="notice is-error">{error}</div> : null}
        {message ? <div className="notice is-success">{message}</div> : null}

        <div className="search-dialog-body">
          <div className="zotero-results" aria-live="polite">
            {results.map((result) => (
              <button
                type="button"
                className={selectedKey === result.itemKey ? "zotero-result is-selected" : "zotero-result"}
                key={result.itemKey}
                onClick={() => void selectResult(result)}
              >
                <span className="result-type">{result.itemType}</span>
                <strong>{result.title || "（无标题）"}</strong>
                <span className="result-meta">
                  {[result.creators, result.year, result.publicationTitle].filter(Boolean).join(" · ")}
                </span>
                <span className="result-badges">
                  {result.pdfCount ? <i>{result.pdfCount} PDF</i> : null}
                  {result.impactFactor ? <i>IF {result.impactFactor.value}</i> : null}
                  {result.quartile ? <i>{result.quartile.value}</i> : null}
                  {result.inCurrentProject ? <i className="is-current">已在当前项目</i> : null}
                  {result.otherProjectCount ? <i>已在其他 {result.otherProjectCount} 个项目</i> : null}
                </span>
                {result.collectionPaths.length ? (
                  <span className="result-collections">{result.collectionPaths.join("；")}</span>
                ) : null}
              </button>
            ))}
            {searched && !results.length ? (
              <div className="search-empty">没有匹配的顶层书目条目。</div>
            ) : null}
            {!searched ? (
              <div className="search-empty">输入标题、作者或年份开始只读搜索。</div>
            ) : null}
          </div>

          <aside className="import-panel">
            {selected ? (
              <>
                <span className="eyebrow">Import options</span>
                <h3>{selected.title || "（无标题）"}</h3>
                <label>
                  <span>项目重要度</span>
                  <select value={importance} onChange={(event) => setImportance(Number(event.target.value))}>
                    {[1, 2, 3, 4, 5].map((value) => <option value={value} key={value}>{value}</option>)}
                  </select>
                </label>
                <fieldset className="project-tag-picker">
                  <legend>项目标签（可选）</legend>
                  <div>{commonTags.map((tag) => <button className={tags.includes(tag) ? "is-selected" : ""} type="button" aria-pressed={tags.includes(tag)} key={tag} onClick={() => setTags((current) => current.includes(tag) ? current.filter((value) => value !== tag) : [...current, tag])}>{tag}</button>)}</div>
                  <small>可以不添加；标签只用于当前项目，不改变 Zotero 原始标签。</small>
                </fieldset>
                <fieldset>
                  <legend>目标模块（可多选）</legend>
                  {modules.length ? modules.map((module) => (
                    <label className="module-choice" key={module.id}>
                      <input
                        type="checkbox"
                        checked={moduleIds.includes(module.id)}
                        onChange={(event) =>
                          setModuleIds((current) =>
                            event.target.checked
                              ? [...current, module.id]
                              : current.filter((id) => id !== module.id),
                          )
                        }
                      />
                      <span>{module.name}</span>
                    </label>
                  )) : <p className="muted">当前项目没有模块，将加入项目根级。</p>}
                </fieldset>
                <button type="button" disabled={busy} onClick={() => void importSelected()}>
                  {selected.inCurrentProject ? "刷新并更新项目属性" : "加入当前项目"}
                </button>
                {attachments.filter((attachment) => attachment.contentType === "application/pdf").map((attachment) => (
                  <button
                    className="secondary attachment-button"
                    type="button"
                    disabled={!attachment.localPathAvailable}
                    key={attachment.id}
                    onClick={() => void libraryApi.openAttachment(attachment.id).catch((reason) => setError(toErrorMessage(reason)))}
                  >
                    打开 PDF：{attachment.filename || attachment.title}
                  </button>
                ))}
              </>
            ) : (
              <div className="import-empty">选择一篇文献设置项目属性。</div>
            )}
          </aside>
        </div>
      </section>
    </div>
  );
}
