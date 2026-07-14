import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AppStatus, BackupInfo } from "../../types/app";
import type { ImportedPaper } from "../../types/library";
import type { SearchResult } from "../../types/localSearch";
import type { ZoteroCollectionItem } from "../../types/sync";
import type { DetailTab } from "../knowledge/PaperDetailDialog";
import type {
  GraphNode,
  Project,
  ProjectGraph,
  ResearchModule,
} from "../../types/workspace";
import { GraphCanvas } from "../graph/GraphCanvas";
import { ZoteroSearchDialog } from "../library/ZoteroSearchDialog";
import { libraryApi } from "../library/libraryApi";
import { syncApi } from "../library/syncApi";
import { ModuleTree } from "../modules/ModuleTree";
import { relationApi } from "../relations/relationApi";
import { LocalSearchDialog } from "../search/LocalSearchDialog";
import {
  exportProjectJson,
  exportProjectMarkdown,
  listBackups,
} from "../settings/appApi";
import { workspaceApi } from "./workspaceApi";
import {
  WorkspaceEditor,
  type EditorTarget,
  type EditorValue,
} from "./WorkspaceEditor";

interface WorkspaceProps {
  appStatus: AppStatus;
  zoteroConnected: boolean;
  zoteroMessage: string;
  backupMessage: string;
  onRefreshZotero: () => Promise<void>;
  onOpenProbe: () => void;
  onManualBackup: () => Promise<void>;
  onRestoreBackup: (backupName: string) => Promise<void>;
}

const PaperDetailDialog = lazy(() =>
  import("../knowledge/PaperDetailDialog").then((module) => ({ default: module.PaperDetailDialog })),
);

interface Selection {
  type: "project" | "module" | "paper" | "knowledge" | "external_paper";
  id: string;
}

interface PaperDetailTarget {
  paperId: string;
  initialTab: DetailTab;
  focusEntityId?: string;
  initialRelationTargetId?: string;
}

export function Workspace({
  appStatus,
  zoteroConnected,
  zoteroMessage,
  backupMessage,
  onRefreshZotero,
  onOpenProbe,
  onManualBackup,
  onRestoreBackup,
}: WorkspaceProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [modules, setModules] = useState<ResearchModule[]>([]);
  const [graph, setGraph] = useState<ProjectGraph | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState<ZoteroCollectionItem | null>(null);
  const [collections, setCollections] = useState<ZoteroCollectionItem[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [operationMessage, setOperationMessage] = useState("");
  const [localSearchOpen, setLocalSearchOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<PaperDetailTarget | null>(null);
  const [externalExpanded, setExternalExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const backgroundCheckedProjects = useRef(new Set<string>());

  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId) ?? null,
    [projects, currentProjectId],
  );
  const selectedModule = useMemo(
    () =>
      selection?.type === "module"
        ? modules.find((module) => module.id === selection.id) ?? null
        : null,
    [modules, selection],
  );
  const selectedPaper = useMemo(
    () =>
      selection?.type === "paper"
        ? graph?.nodes.find((node) => node.nodeType === "paper" && node.refId === selection.id) ?? null
        : null,
    [graph, selection],
  );
  const selectedKnowledge = useMemo(
    () =>
      selection?.type === "knowledge"
        ? graph?.nodes.find((node) => node.nodeType === "knowledge" && node.refId === selection.id) ?? null
        : null,
    [graph, selection],
  );
  const selectedExternal = useMemo(
    () => selection?.type === "external_paper"
      ? graph?.nodes.find((node) => node.nodeType === "external_paper" && node.refId === selection.id) ?? null
      : null,
    [graph, selection],
  );

  const refreshProjects = useCallback(async (preferredId?: string) => {
    const loaded = await workspaceApi.listProjects();
    setProjects(loaded);
    setCurrentProjectId((current) => {
      const requested = preferredId ?? current;
      if (requested && loaded.some((project) => project.id === requested)) {
        return requested;
      }
      return loaded.find((project) => project.status === "active")?.id ?? loaded[0]?.id ?? null;
    });
  }, []);

  const refreshCurrentWorkspace = useCallback(async () => {
    if (!currentProjectId) {
      setModules([]);
      setGraph(null);
      setSelection(null);
      return;
    }
    const [loadedModules, loadedGraph] = await Promise.all([
      workspaceApi.listModules(currentProjectId),
      externalExpanded
        ? relationApi.getExpandedGraph(currentProjectId)
        : workspaceApi.getProjectGraph(currentProjectId),
    ]);
    setModules(loadedModules);
    setGraph(loadedGraph);
    setSelection((current) => {
      if (
        current?.type === "module" &&
        !loadedModules.some((module) => module.id === current.id)
      ) {
        return { type: "project", id: currentProjectId };
      }
      return current ?? { type: "project", id: currentProjectId };
    });
  }, [currentProjectId, externalExpanded]);

  useEffect(() => {
    void refreshProjects().catch((reason: unknown) => setError(String(reason)));
  }, [refreshProjects]);

  useEffect(() => {
    void refreshCurrentWorkspace().catch((reason: unknown) => setError(String(reason)));
  }, [refreshCurrentWorkspace]);

  useEffect(() => {
    if (!zoteroConnected) {
      setCollections([]);
      return;
    }
    void syncApi.listCollections().then(setCollections).catch((reason) => setError(String(reason)));
  }, [zoteroConnected]);

  useEffect(() => {
    if (settingsOpen) {
      void listBackups().then(setBackups).catch((reason) => setError(String(reason)));
    }
  }, [settingsOpen, backupMessage]);

  useEffect(() => {
    if (!zoteroConnected || !currentProjectId || backgroundCheckedProjects.current.has(currentProjectId)) return;
    backgroundCheckedProjects.current.add(currentProjectId);
    const projectId = currentProjectId;
    const timer = window.setTimeout(() => {
      void syncApi.refreshProject(projectId)
        .then(() => refreshCurrentWorkspace())
        .catch(() => {
          // Background freshness checks never block the local-first workspace.
        });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [currentProjectId, refreshCurrentWorkspace, zoteroConnected]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setLocalSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const submitEditor = async (value: EditorValue) => {
    if (!editor) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (editor.kind === "new-project") {
        const created = await workspaceApi.createProject(value.name, value.description);
        await refreshProjects(created.id);
      } else if (editor.kind === "edit-project") {
        await workspaceApi.updateProject(
          editor.project.id,
          value.name,
          value.description,
        );
        await refreshProjects(editor.project.id);
      } else if (editor.kind === "new-module") {
        await workspaceApi.createModule(
          editor.projectId,
          value.parentId,
          value.name,
          value.description,
          value.colorKey,
        );
        await refreshCurrentWorkspace();
        await refreshProjects(editor.projectId);
      } else {
        await workspaceApi.updateModule(
          editor.module.id,
          value.name,
          value.description,
          value.colorKey,
        );
        if (value.parentId !== editor.module.parentId) {
          await workspaceApi.moveModule(editor.module.id, value.parentId);
        }
        await refreshCurrentWorkspace();
      }
      setEditor(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const archiveCurrentProject = async () => {
    if (!currentProject) {
      return;
    }
    setBusy(true);
    try {
      await workspaceApi.archiveProject(currentProject.id);
      await refreshProjects();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const deleteCurrentProject = async () => {
    if (
      !currentProject ||
      !window.confirm("确定删除该项目吗？项目关联和图谱位置将删除，全局文献不会因项目删除而删除。")
    ) {
      return;
    }
    setBusy(true);
    try {
      await workspaceApi.deleteProject(currentProject.id);
      await refreshProjects();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const deleteSelectedModule = async () => {
    if (
      !selectedModule ||
      !window.confirm("确定删除该模块及其子模块吗？文献全局记录不会删除。")
    ) {
      return;
    }
    setBusy(true);
    try {
      await workspaceApi.deleteModule(selectedModule.id);
      await refreshCurrentWorkspace();
      if (currentProjectId) {
        await refreshProjects(currentProjectId);
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const selectGraphNode = (node: GraphNode) => {
    setSettingsOpen(false);
    setSelection({
      type: node.nodeType,
      id: node.refId,
    });
  };

  const refreshPaper = async (paperId: string) => {
    setBusy(true);
    setError("");
    try {
      const result = await syncApi.refreshPaper(paperId);
      setOperationMessage(result.message);
      await refreshCurrentWorkspace();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const refreshProject = async () => {
    if (!currentProjectId) return;
    setBusy(true);
    setError("");
    try {
      const report = await syncApi.refreshProject(currentProjectId);
      setOperationMessage(
        `刷新完成：${report.refreshed} 篇成功，${report.missing} 篇源缺失，${report.failed} 篇失败。`,
      );
      await refreshCurrentWorkspace();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const exportCurrentProject = async (format: "json" | "md") => {
    if (!currentProjectId) return;
    setBusy(true);
    setError("");
    try {
      const exported = format === "json"
        ? await exportProjectJson(currentProjectId)
        : await exportProjectMarkdown(currentProjectId);
      setOperationMessage(`已导出 ${exported.format.toUpperCase()}：${exported.path}`);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const restoreSelectedBackup = async (backup: BackupInfo) => {
    if (!window.confirm(`恢复备份“${backup.name}”？当前数据库会先生成一份恢复前安全备份。`)) return;
    if (!window.confirm("请再次确认：恢复会把当前数据库内容替换为所选时间点，应用将在完成后重新读取工作区。")) return;
    setBusy(true);
    setError("");
    try {
      await onRestoreBackup(backup.name);
      setOperationMessage(`已恢复 ${backup.name}`);
      await refreshProjects();
      await refreshCurrentWorkspace();
      setBackups(await listBackups());
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="workspace-shell">
      <header className="workspace-topbar">
        <div className="brand-lockup">
          <span className="brand-mark">LM</span>
          <strong>LiteratureMind</strong>
        </div>
        <select
          className="project-switcher"
          value={currentProjectId ?? ""}
          onChange={(event) => {
            setCurrentProjectId(event.target.value || null);
            setSelection(null);
            setExternalExpanded(false);
            setSettingsOpen(false);
          }}
        >
          <option value="">选择项目</option>
          {projects.map((project) => (
            <option value={project.id} key={project.id}>
              {project.status === "archived" ? "[已归档] " : ""}
              {project.name}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setEditor({ kind: "new-project" })}>
          新建项目
        </button>
        <button
          type="button"
          disabled={!currentProject || currentProject.status === "archived"}
          title={!zoteroConnected ? "Zotero 当前显示为离线；仍可点击后查看明确错误" : undefined}
          onClick={() => {
            setSelectedCollection(null);
            setSearchOpen(true);
          }}
        >
          添加 Zotero 文献
        </button>
        <button className="secondary" type="button" onClick={() => setLocalSearchOpen(true)}>
          本地搜索
        </button>
        <div className="topbar-spacer" />
        <span className="autosave-state">已自动保存</span>
        <button
          className={zoteroConnected ? "connection-pill is-connected" : "connection-pill"}
          type="button"
          title={zoteroMessage}
          onClick={() => void onRefreshZotero()}
        >
          <span />
          {zoteroConnected ? "Zotero 已连接" : "Zotero 未连接"}
        </button>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            setSettingsOpen((current) => !current);
            setSelection(null);
          }}
        >
          设置
        </button>
      </header>

      <div className="workspace-main">
        <aside className="workspace-sidebar">
          <div className="sidebar-heading">
            <div>
              <span className="eyebrow">Research structure</span>
              <h2>项目与模块</h2>
            </div>
            <button
              className="icon-button"
              type="button"
              disabled={!currentProject}
              title="新建根模块"
              onClick={() =>
                currentProject &&
                setEditor({
                  kind: "new-module",
                  projectId: currentProject.id,
                  parentId: null,
                })
              }
            >
              +
            </button>
          </div>

          {currentProject ? (
            <>
              <button
                type="button"
                className={
                  selection?.type === "project"
                    ? "project-tree-root is-selected"
                    : "project-tree-root"
                }
                onClick={() => {
                  setSelection({ type: "project", id: currentProject.id });
                  setSettingsOpen(false);
                }}
              >
                <span>P</span>
                <div>
                  <strong>{currentProject.name}</strong>
                  <small>
                    {currentProject.moduleCount} 模块 · {currentProject.paperCount} 文献
                  </small>
                </div>
              </button>
              <ModuleTree
                modules={modules}
                selectedId={selection?.type === "module" ? selection.id : null}
                onSelect={(module) => {
                  setSelection({ type: "module", id: module.id });
                  setSettingsOpen(false);
                }}
              />
            </>
          ) : (
            <div className="sidebar-empty large">
              <strong>还没有科研项目</strong>
              <span>创建第一个项目开始组织文献。</span>
            </div>
          )}

          <div className="sidebar-secondary">
            <span className="eyebrow">Zotero collections</span>
            {collections.length ? (
              <div className="collection-tree" aria-label="Zotero Collection 只读树">
                {collections.map((collection) => (
                  <button
                    type="button"
                    key={collection.key}
                    title={collection.path}
                    style={{ paddingLeft: `${12 + (collection.path.split(" / ").length - 1) * 14}px` }}
                    onClick={() => {
                      setSelectedCollection(collection);
                      setSearchOpen(true);
                    }}
                  >
                    {collection.name}
                  </button>
                ))}
              </div>
            ) : (
              <p>{zoteroConnected ? "正在读取 Collection…" : "连接 Zotero 后显示只读 Collection 树。"}</p>
            )}
          </div>
        </aside>

        <section className="workspace-canvas">
          {error ? <div className="workspace-error">{error}</div> : null}
          {graph ? (
            <GraphCanvas
              graph={graph}
              selectedRefId={selection?.id ?? null}
              onSelect={selectGraphNode}
              onSavePosition={async (position) => {
                try {
                  const saved = await workspaceApi.saveNodePositions(graph.projectId, [
                    position,
                  ]);
                  const displayed = externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved;
                  setGraph(displayed);
                  return displayed;
                } catch (reason) {
                  setError(String(reason));
                  return graph;
                }
              }}
              onSavePositions={async (positions) => {
                const saved = await workspaceApi.saveNodePositions(graph.projectId, positions);
                const displayed = externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved;
                setGraph(displayed);
                return displayed;
              }}
              onSaveView={async (view) => {
                try {
                  const saved = await workspaceApi.saveGraphView(graph.projectId, view);
                  const displayed = externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved;
                  setGraph(displayed);
                  return displayed;
                } catch (reason) {
                  setError(String(reason));
                  return graph;
                }
              }}
              onAutoArrange={async () => {
                const saved = await workspaceApi.autoArrangeGraph(graph.projectId);
                setGraph(saved);
                return saved;
              }}
              onRemovePaper={async (paperId) => {
                if (!window.confirm("从当前项目移除该文献？全局文献及其他项目数据不会删除。")) return;
                await libraryApi.removeFromProject(graph.projectId, paperId);
                setSelection({ type: "project", id: graph.projectId });
                await refreshProjects(graph.projectId);
                await refreshCurrentWorkspace();
              }}
              externalExpanded={externalExpanded}
              onToggleExternal={async (expanded) => {
                setExternalExpanded(expanded);
                setGraph(expanded
                  ? await relationApi.getExpandedGraph(graph.projectId)
                  : await workspaceApi.getProjectGraph(graph.projectId));
                if (!expanded && selection?.type === "external_paper") {
                  setSelection({ type: "project", id: graph.projectId });
                }
              }}
              onOpenDetails={(paperId) => setDetailTarget({ paperId, initialTab: "info" })}
              onCreateRelation={(paperId) => setDetailTarget({ paperId, initialTab: "relations" })}
              onCreateRelationBetween={(sourcePaperId, targetPaperId) => setDetailTarget({
                paperId: sourcePaperId,
                initialTab: "relations",
                initialRelationTargetId: targetPaperId,
              })}
              onRefreshPaper={refreshPaper}
              onOpenPdf={async (paperId) => {
                try {
                  const attachments = await libraryApi.listAttachments(paperId);
                  const pdf = attachments.find((attachment) => attachment.contentType === "application/pdf" && attachment.localPathAvailable);
                  if (!pdf) throw new Error("该文献没有可用的本地 PDF 路径");
                  await libraryApi.openAttachment(pdf.id);
                } catch (reason) {
                  setError(String(reason));
                }
              }}
              onSetHidden={async (node, hidden) => {
                const saved = await workspaceApi.setNodeHidden(graph.projectId, node.nodeType, node.refId, hidden);
                setGraph(externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved);
              }}
            />
          ) : (
            <div className="workspace-welcome">
              <span>PROJECT / MODULE / PAPER</span>
              <h1>把研究问题放在中心。</h1>
              <p>创建项目后，固定项目节点和可拖拽模块节点会出现在这里。</p>
              <button type="button" onClick={() => setEditor({ kind: "new-project" })}>
                创建第一个项目
              </button>
            </div>
          )}
        </section>

        <aside className="workspace-inspector">
          {settingsOpen ? (
            <div className="inspector-content">
              <span className="eyebrow">Settings</span>
              <h2>本地数据</h2>
              <dl>
                <dt>数据目录</dt>
                <dd>{appStatus.dataRoot}</dd>
                <dt>数据库</dt>
                <dd>Schema v{appStatus.schemaVersion} · {appStatus.databaseStatus}</dd>
                <dt>实例</dt>
                <dd>{appStatus.instanceUuid}</dd>
              </dl>
              <button type="button" disabled={busy} onClick={() => void onManualBackup()}>
                创建手动备份
              </button>
              {backupMessage ? <div className="notice is-success">{backupMessage}</div> : null}
              {operationMessage ? <div className="notice is-success">{operationMessage}</div> : null}
              <h3>项目导出</h3>
              <div className="button-row">
                <button type="button" disabled={busy || !currentProjectId} onClick={() => void exportCurrentProject("json")}>导出 JSON</button>
                <button className="secondary" type="button" disabled={busy || !currentProjectId} onClick={() => void exportCurrentProject("md")}>导出 Markdown</button>
              </div>
              <h3>恢复备份</h3>
              <p className="muted">恢复前会自动保存当前数据库，且需要两次确认。</p>
              <div className="backup-list">
                {backups.map((backup) => (
                  <article key={`${backup.kind}-${backup.name}`}>
                    <div>
                      <strong>{backup.name}</strong>
                      <small>{backup.kind} · {(backup.sizeBytes / 1024).toFixed(1)} KB</small>
                    </div>
                    <button className="secondary" type="button" disabled={busy} onClick={() => void restoreSelectedBackup(backup)}>恢复</button>
                  </article>
                ))}
                {!backups.length ? <span className="muted">暂无可恢复备份</span> : null}
              </div>
              <button className="secondary full-width" type="button" onClick={onOpenProbe}>
                打开只读 Zotero 技术探针
              </button>
            </div>
          ) : selectedExternal ? (
            <div className="inspector-content">
              <span className="eyebrow">External relation</span>
              <h2>{selectedExternal.label}</h2>
              <p>这是临时展开的外部关联节点，不是当前项目成员。</p>
              <button type="button" onClick={() => setDetailTarget({ paperId: selectedExternal.refId, initialTab: "relations" })}>打开关系详情</button>
              {currentProjectId ? <button type="button" onClick={() => void relationApi.addPaperToProject(currentProjectId, selectedExternal.refId).then(async (loaded) => { setExternalExpanded(false); setGraph(loaded); setSelection({ type: "paper", id: selectedExternal.refId }); await refreshProjects(currentProjectId); }).catch((reason) => setError(String(reason)))}>加入当前项目</button> : null}
            </div>
          ) : selectedKnowledge ? (
            <div className="inspector-content">
              <span className="eyebrow">Promoted knowledge</span>
              <h2>{selectedKnowledge.label}</h2>
              <p>该节点来自文献关键条目。编辑或撤销提升请打开所属文献详情。</p>
              <button
                type="button"
                disabled={!selectedKnowledge.parentRefId}
                onClick={() => selectedKnowledge.parentRefId && setDetailTarget({ paperId: selectedKnowledge.parentRefId, initialTab: "knowledge" })}
              >
                打开所属文献详情
              </button>
            </div>
          ) : selectedPaper ? (
            <div className="inspector-content">
              <span className="eyebrow">Literature bubble</span>
              <h2>{selectedPaper.label}</h2>
              <dl>
                <dt>项目重要度</dt>
                <dd>{selectedPaper.importance ?? 3} / 5（控制气泡大小）</dd>
                <dt>阅读等级</dt>
                <dd>{selectedPaper.readingLevel ?? 0} / 4（控制边框层级）</dd>
                <dt>来源</dt>
                <dd>{selectedPaper.sourceState === "available" ? "Zotero 可用" : "Zotero 源缺失"}</dd>
                <dt>标记</dt>
                <dd>{[selectedPaper.hasPdf ? "PDF" : "", selectedPaper.inMultipleProjects ? "多项目" : ""].filter(Boolean).join(" · ") || "无"}</dd>
              </dl>
              <label className="inspector-field">
                <span>重要度</span>
                <select value={selectedPaper.importance ?? 3} onChange={async (event) => {
                  if (!currentProjectId) return;
                  const saved = await libraryApi.updateVisualAttributes(currentProjectId, selectedPaper.refId, Number(event.target.value), selectedPaper.readingLevel ?? 0);
                  setGraph(externalExpanded ? await relationApi.getExpandedGraph(currentProjectId) : saved);
                }}>
                  {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="inspector-field">
                <span>阅读等级</span>
                <select value={selectedPaper.readingLevel ?? 0} onChange={async (event) => {
                  if (!currentProjectId) return;
                  const saved = await libraryApi.updateVisualAttributes(currentProjectId, selectedPaper.refId, selectedPaper.importance ?? 3, Number(event.target.value));
                  setGraph(externalExpanded ? await relationApi.getExpandedGraph(currentProjectId) : saved);
                }}>
                  {[0,1,2,3,4].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <fieldset className="inspector-modules">
                <legend>所属模块</legend>
                {modules.length ? modules.map((module) => (
                  <label key={module.id}>
                    <input
                      type="checkbox"
                      checked={selectedPaper.moduleIds.includes(module.id)}
                      onChange={async (event) => {
                        if (!currentProjectId) return;
                        const next = event.target.checked
                          ? [...selectedPaper.moduleIds, module.id]
                          : selectedPaper.moduleIds.filter((id) => id !== module.id);
                        const saved = await libraryApi.movePaperToModules(currentProjectId, selectedPaper.refId, next);
                        setGraph(externalExpanded ? await relationApi.getExpandedGraph(currentProjectId) : saved);
                      }}
                    />
                    <span>{module.name}</span>
                  </label>
                )) : <span className="muted">当前项目没有模块</span>}
              </fieldset>
              <button type="button" onClick={() => setDetailTarget({ paperId: selectedPaper.refId, initialTab: "info" })}>
                打开文献详情
              </button>
              <button className="secondary full-width" type="button" disabled={busy} onClick={() => void refreshPaper(selectedPaper.refId)}>
                刷新 Zotero 元数据
              </button>
              {selectedPaper.sourceState === "missing" ? (
                <p className="notice is-error">Zotero 源条目缺失，本地研究数据未删除。请在文献详情中人工重新绑定。</p>
              ) : null}
            </div>
          ) : selectedModule ? (
            <div className="inspector-content">
              <span className="eyebrow">Research module</span>
              <h2>{selectedModule.name}</h2>
              <p>{selectedModule.description || "暂无模块说明。"}</p>
              <dl>
                <dt>颜色</dt>
                <dd>{selectedModule.colorKey}</dd>
                <dt>层级</dt>
                <dd>{selectedModule.parentId ? "子模块" : "根模块"}</dd>
              </dl>
              <button
                type="button"
                onClick={() =>
                  setEditor({ kind: "edit-module", module: selectedModule })
                }
              >
                编辑 / 移动
              </button>
              <button
                className="secondary full-width"
                type="button"
                onClick={() =>
                  currentProject &&
                  setEditor({
                    kind: "new-module",
                    projectId: currentProject.id,
                    parentId: selectedModule.id,
                  })
                }
              >
                新建子模块
              </button>
              <button
                className="danger full-width"
                type="button"
                disabled={busy}
                onClick={() => void deleteSelectedModule()}
              >
                删除模块树
              </button>
            </div>
          ) : currentProject ? (
            <div className="inspector-content">
              <span className="eyebrow">Research project</span>
              <h2>{currentProject.name}</h2>
              <p>{currentProject.description || "暂无项目说明。"}</p>
              <dl>
                <dt>状态</dt>
                <dd>{currentProject.status === "active" ? "进行中" : "已归档"}</dd>
                <dt>模块</dt>
                <dd>{currentProject.moduleCount}</dd>
                <dt>文献</dt>
                <dd>{currentProject.paperCount}</dd>
              </dl>
              <button
                type="button"
                onClick={() =>
                  setEditor({ kind: "edit-project", project: currentProject })
                }
              >
                编辑项目
              </button>
              <button
                className="secondary full-width"
                type="button"
                disabled={busy || !zoteroConnected}
                onClick={() => void refreshProject()}
              >
                刷新当前项目的 Zotero 元数据
              </button>
              {operationMessage ? <div className="notice is-success">{operationMessage}</div> : null}
              <button
                className="secondary full-width"
                type="button"
                disabled={busy || currentProject.status === "archived"}
                onClick={() => void archiveCurrentProject()}
              >
                归档项目
              </button>
              <button
                className="danger full-width"
                type="button"
                disabled={busy}
                onClick={() => void deleteCurrentProject()}
              >
                删除项目
              </button>
            </div>
          ) : (
            <div className="inspector-empty">选择项目或模块查看详情</div>
          )}
        </aside>
      </div>

      <footer className="workspace-statusbar">
        <span>{projects.length} 个项目</span>
        <span>{modules.length} 个模块</span>
        <span>{currentProject?.paperCount ?? 0} 篇文献</span>
        <span>{localSearchOpen ? "本地搜索已打开" : "搜索空闲"}</span>
        <span className="statusbar-spacer" />
        <span>数据库 {appStatus.databaseStatus}</span>
        <span>{zoteroConnected ? "Zotero 已连接" : "Zotero 离线"}</span>
      </footer>

      {editor ? (
        <WorkspaceEditor
          target={editor}
          modules={modules}
          busy={busy}
          error={error}
          onClose={() => setEditor(null)}
          onSubmit={submitEditor}
        />
      ) : null}

      {searchOpen && currentProject ? (
        <ZoteroSearchDialog
          project={currentProject}
          modules={modules}
          initialCollection={selectedCollection}
          onClose={() => {
            setSearchOpen(false);
            setSelectedCollection(null);
          }}
          onImported={async (paper: ImportedPaper) => {
            await refreshProjects(currentProject.id);
            await refreshCurrentWorkspace();
            setSelection({ type: "paper", id: paper.paperId });
          }}
        />
      ) : null}

      {detailTarget ? (
        <Suspense fallback={<div className="modal-backdrop"><div className="detail-empty">正在打开文献详情…</div></div>}>
          <PaperDetailDialog
            paperId={detailTarget.paperId}
            currentProjectId={currentProjectId}
            initialTab={detailTarget.initialTab}
            focusEntityId={detailTarget.focusEntityId}
            initialRelationTargetId={detailTarget.initialRelationTargetId}
            onClose={() => setDetailTarget(null)}
            onGraphChanged={refreshCurrentWorkspace}
            onNavigateRelation={async (paperId, external) => {
              setDetailTarget(null);
              if (external && currentProjectId) {
                setExternalExpanded(true);
                setGraph(await relationApi.getExpandedGraph(currentProjectId));
                setSelection({ type: "external_paper", id: paperId });
              } else {
                setSelection({ type: "paper", id: paperId });
              }
            }}
          />
        </Suspense>
      ) : null}

      {localSearchOpen ? (
        <LocalSearchDialog
          currentProjectId={currentProjectId}
          currentPaperId={selectedPaper?.refId ?? selectedExternal?.refId ?? null}
          projects={projects}
          modules={modules}
          onClose={() => setLocalSearchOpen(false)}
          onProjectChanged={async () => {
            await refreshProjects(currentProjectId ?? undefined);
            await refreshCurrentWorkspace();
          }}
          onOpenResult={async (result: SearchResult, targetProjectId: string | null) => {
            setLocalSearchOpen(false);
            if (targetProjectId && targetProjectId !== currentProjectId) {
              setCurrentProjectId(targetProjectId);
              setExternalExpanded(false);
            }
            if (!result.paperId) return;
            if (result.entityType === "paper" && (result.inCurrentProject || targetProjectId)) {
              setSelection({ type: "paper", id: result.paperId });
              return;
            }
            const tab: DetailTab = result.entityType === "knowledge_entry"
              ? "knowledge"
              : result.entityType === "relation"
                ? "relations"
                : result.entityType === "note" || result.entityType === "zotero_note"
                  ? "notes"
                  : "info";
            setDetailTarget({ paperId: result.paperId, initialTab: tab, focusEntityId: result.entityId });
          }}
        />
      ) : null}
    </main>
  );
}
