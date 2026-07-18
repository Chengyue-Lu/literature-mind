import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { AppStatus, BackupInfo } from "../../types/app";
import type { ImportedPaper } from "../../types/library";
import type {
  KnowledgeEntry,
  Note,
  PaperInfo,
  StandaloneNote,
  StandaloneNoteTarget,
} from "../../types/knowledge";
import type { SearchResult } from "../../types/localSearch";
import type { ZoteroCollectionItem } from "../../types/sync";
import type { DetailTab } from "../knowledge/PaperDetailDialog";
import type {
  GraphNode,
  Project,
  ProjectGraph,
  ResearchModule,
  WorkspaceViewState,
} from "../../types/workspace";
import { GraphCanvas } from "../graph/GraphCanvas";
import { PaperFocusView } from "../graph/PaperFocusView";
import {
  addStandaloneNotesToGraph,
  graphForHierarchy,
  projectUniverseGraph,
  UNASSIGNED_MODULE_ID,
  type PaperFocusFact,
  type MotionLevel,
  type TitleLanguage,
  type WorkspaceLevel,
  workspaceLayerKey,
} from "../graph/graphModel";
import { knowledgeApi } from "../knowledge/knowledgeApi";
import type { StandaloneNoteCreationPreset } from "../knowledge/StandaloneNotesDialog";
import { ZoteroSearchDialog } from "../library/ZoteroSearchDialog";
import { libraryApi } from "../library/libraryApi";
import { syncApi } from "../library/syncApi";
import { ModuleTree } from "../modules/ModuleTree";
import { relationApi } from "../relations/relationApi";
import { LocalSearchDialog } from "../search/LocalSearchDialog";
import {
  exportProjectJson,
  exportProjectMarkdown,
  getAppPreferences,
  listBackups,
  updateAppPreferences,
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
const StandaloneNotesDialog = lazy(() =>
  import("../knowledge/StandaloneNotesDialog").then((module) => ({ default: module.StandaloneNotesDialog })),
);

interface Selection {
  type: "project" | "module" | "paper" | "knowledge" | "standalone_note" | "external_paper";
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
  const [viewLevel, setViewLevel] = useState<WorkspaceLevel>("universe");
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const [paperFocusInfo, setPaperFocusInfo] = useState<PaperInfo | null>(null);
  const [paperFocusEntries, setPaperFocusEntries] = useState<KnowledgeEntry[]>([]);
  const [paperFocusNotes, setPaperFocusNotes] = useState<Note[]>([]);
  const [standaloneNotes, setStandaloneNotes] = useState<StandaloneNote[]>([]);
  const [standaloneScopeModules, setStandaloneScopeModules] = useState<ResearchModule[]>([]);
  const [titleLanguage, setTitleLanguage] = useState<TitleLanguage>("english");
  const [motionLevel, setMotionLevel] = useState<MotionLevel>("subtle");
  const [rememberWorkspace, setRememberWorkspace] = useState(true);
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceViews, setWorkspaceViews] = useState<Record<string, WorkspaceViewState>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState<ZoteroCollectionItem | null>(null);
  const [collections, setCollections] = useState<ZoteroCollectionItem[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [operationMessage, setOperationMessage] = useState("");
  const [localSearchOpen, setLocalSearchOpen] = useState(false);
  const [localSearchMode, setLocalSearchMode] = useState<"search" | "add">("search");
  const [detailTarget, setDetailTarget] = useState<PaperDetailTarget | null>(null);
  const [standaloneNotesOpen, setStandaloneNotesOpen] = useState(false);
  const [focusedStandaloneNoteId, setFocusedStandaloneNoteId] = useState<string | undefined>();
  const [standaloneNotePreset, setStandaloneNotePreset] = useState<StandaloneNoteCreationPreset | undefined>();
  const [externalExpanded, setExternalExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const backgroundCheckedProjects = useRef(new Set<string>());
  const workspaceViewsRef = useRef<Record<string, WorkspaceViewState>>({});

  const currentProject = useMemo(
    () => projects.find((project) => project.id === currentProjectId) ?? null,
    [projects, currentProjectId],
  );
  const selectedProject = useMemo(
    () => selection?.type === "project"
      ? projects.find((project) => project.id === selection.id) ?? null
      : null,
    [projects, selection],
  );
  const activeModule = useMemo(
    () => activeModuleId === UNASSIGNED_MODULE_ID
      ? null
      : modules.find((module) => module.id === activeModuleId) ?? null,
    [activeModuleId, modules],
  );
  const currentLayerKey = workspaceLayerKey(viewLevel, currentProjectId, activeModuleId);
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
  const selectedStandaloneNote = useMemo(
    () => selection?.type === "standalone_note"
      ? standaloneNotes.find((note) => note.id === selection.id) ?? null
      : null,
    [selection, standaloneNotes],
  );
  const paperFocusFacts = useMemo<PaperFocusFact[]>(() => {
    if (!paperFocusInfo) return [];
    return [
      paperFocusInfo.creatorsDisplay ? { key: "authors", label: `作者\n${paperFocusInfo.creatorsDisplay}` } : null,
      paperFocusInfo.year ? { key: "year", label: `年份\n${paperFocusInfo.year}` } : null,
      paperFocusInfo.publicationTitle ? { key: "venue", label: `期刊\n${paperFocusInfo.publicationTitle}` } : null,
      paperFocusInfo.doi ? { key: "doi", label: `DOI\n${paperFocusInfo.doi}` } : null,
      paperFocusInfo.impactFactorValue ? { key: "if", label: `IF\n${paperFocusInfo.impactFactorValue}${paperFocusInfo.impactFactorYear ? ` (${paperFocusInfo.impactFactorYear})` : ""}` } : null,
      paperFocusInfo.journalQuartile ? { key: "quartile", label: `分区\n${paperFocusInfo.journalQuartile}` } : null,
    ].filter((fact): fact is PaperFocusFact => Boolean(fact));
  }, [paperFocusInfo]);
  const displayGraph = useMemo(() => {
    if (!workspaceReady) return null;
    const hierarchical = viewLevel === "universe"
      ? projectUniverseGraph(projects)
      : graph
        ? graphForHierarchy(graph, viewLevel, activeModuleId, activePaperId, paperFocusFacts)
        : null;
    const layered = hierarchical
      ? addStandaloneNotesToGraph(hierarchical, viewLevel, standaloneNotes, currentProjectId, activeModuleId)
      : null;
    const persistedView = currentLayerKey ? workspaceViewsRef.current[currentLayerKey] : null;
    return layered && persistedView
      ? {
        ...layered,
        view: {
          viewportX: persistedView.viewportX,
          viewportY: persistedView.viewportY,
          zoom: persistedView.zoom,
          showMembershipEdges: persistedView.showMembershipEdges,
          showRelationLabels: persistedView.showRelationLabels,
        },
      }
      : layered;
  }, [activeModuleId, activePaperId, currentLayerKey, currentProjectId, graph, paperFocusFacts, projects, standaloneNotes, viewLevel, workspaceReady, workspaceViews]);
  const focusedPaperNode = useMemo(
    () => activePaperId ? graph?.nodes.find((node) => node.nodeType === "paper" && node.refId === activePaperId) ?? null : null,
    [activePaperId, graph],
  );
  const focusedPaperTitle = titleLanguage === "chinese" && focusedPaperNode?.translatedTitle.trim()
    ? focusedPaperNode.translatedTitle.trim()
    : focusedPaperNode?.title || paperFocusInfo?.title || "";
  const linkedStandaloneNotes = useMemo(
    () => activePaperId
      ? standaloneNotes.filter((note) => note.links.some((link) => link.targetType === "paper" && link.targetRefId === activePaperId))
      : [],
    [activePaperId, standaloneNotes],
  );
  const standaloneTargets = useMemo<StandaloneNoteTarget[]>(() => {
    const targets = new Map<string, StandaloneNoteTarget>();
    for (const project of projects) {
      const target = { targetType: "project" as const, targetRefId: project.id, label: project.name, groupLabel: "项目" };
      targets.set(`project:${project.id}`, target);
    }
    for (const node of graph?.nodes ?? []) {
      if (!(["project", "module", "paper", "knowledge"] as const).includes(node.nodeType as "project" | "module" | "paper" | "knowledge")) continue;
      const targetType = node.nodeType as "project" | "module" | "paper" | "knowledge";
      targets.set(`${targetType}:${node.refId}`, {
        targetType,
        targetRefId: node.refId,
        label: node.title || node.label,
        groupLabel: targetType === "module" ? "模块" : targetType === "paper" ? "论文" : targetType === "knowledge" ? "关键条目" : "项目",
      });
    }
    for (const module of standaloneScopeModules) {
      targets.set(`module:${module.id}`, { targetType: "module", targetRefId: module.id, label: module.name, groupLabel: "模块" });
    }
    for (const note of standaloneNotes) {
      targets.set(`standalone_note:${note.id}`, { targetType: "standalone_note", targetRefId: note.id, label: note.title, groupLabel: "独立笔记" });
    }
    return [...targets.values()];
  }, [graph, projects, standaloneNotes, standaloneScopeModules]);
  const visiblePaperCount = useMemo(
    () => displayGraph?.nodes.filter((node) => node.nodeType === "paper").length ?? 0,
    [displayGraph],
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

  const refreshStandaloneNotes = useCallback(async () => {
    setStandaloneNotes(await knowledgeApi.listStandaloneNotes());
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
        return null;
      }
      return current;
    });
  }, [currentProjectId, externalExpanded]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      workspaceApi.listProjects(),
      getAppPreferences(),
      workspaceApi.getWorkspaceSession(),
      workspaceApi.listWorkspaceViews(),
    ])
      .then(([loadedProjects, preferences, session, savedViews]) => {
        if (cancelled) return;
        const viewMap = preferences.rememberWorkspace
          ? Object.fromEntries(savedViews.map((view) => [view.layerKey, view]))
          : {};
        const fallbackProjectId = loadedProjects.find((project) => project.status === "active")?.id
          ?? loadedProjects[0]?.id
          ?? null;
        const rememberedProjectIsValid = Boolean(
          preferences.rememberWorkspace
          && session.projectId
          && loadedProjects.some((project) => project.id === session.projectId),
        );
        const projectId = rememberedProjectIsValid ? session.projectId : fallbackProjectId;
        const requestedLevel = preferences.rememberWorkspace ? session.level : "universe";
        const level = requestedLevel === "universe" || rememberedProjectIsValid
          ? requestedLevel
          : "universe";

        workspaceViewsRef.current = viewMap;
        setWorkspaceViews(viewMap);
        setProjects(loadedProjects);
        setTitleLanguage(preferences.titleLanguage);
        setMotionLevel(preferences.motionLevel);
        setRememberWorkspace(preferences.rememberWorkspace);
        setCurrentProjectId(projectId);
        setViewLevel(level);
        setActiveModuleId(level === "module" || level === "paper" ? session.moduleId : null);
        setActivePaperId(level === "paper" ? session.paperId : null);
        setWorkspaceReady(true);
      })
      .catch((reason: unknown) => setError(String(reason)));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    void refreshStandaloneNotes().catch((reason: unknown) => setError(String(reason)));
  }, [refreshStandaloneNotes]);

  useEffect(() => {
    if (!standaloneNotesOpen) return;
    void Promise.all(projects.map((project) => workspaceApi.listModules(project.id)))
      .then((groups) => setStandaloneScopeModules(groups.flat()))
      .catch((reason) => setError(String(reason)));
  }, [projects, standaloneNotesOpen]);

  useEffect(() => {
    if (!workspaceReady) return;
    void refreshCurrentWorkspace().catch((reason: unknown) => setError(String(reason)));
  }, [refreshCurrentWorkspace, workspaceReady]);

  useEffect(() => {
    if (!workspaceReady || !rememberWorkspace) return;
    const timer = window.setTimeout(() => {
      void workspaceApi.saveWorkspaceSession({
        level: viewLevel,
        projectId: currentProjectId,
        moduleId: viewLevel === "module" || viewLevel === "paper" ? activeModuleId : null,
        paperId: viewLevel === "paper" ? activePaperId : null,
      }).catch((reason) => setError(String(reason)));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [activeModuleId, activePaperId, currentProjectId, rememberWorkspace, viewLevel, workspaceReady]);

  useEffect(() => {
    if (!workspaceReady || !graph || graph.projectId !== currentProjectId) return;
    if (viewLevel === "module" || viewLevel === "paper") {
      const moduleExists = activeModuleId === UNASSIGNED_MODULE_ID
        || Boolean(activeModuleId && modules.some((module) => module.id === activeModuleId));
      if (!moduleExists) {
        setViewLevel("project");
        setActiveModuleId(null);
        setActivePaperId(null);
        setSelection(null);
        return;
      }
    }
    if (viewLevel === "paper") {
      const paperExists = Boolean(activePaperId && graph.nodes.some(
        (node) => node.nodeType === "paper" && node.refId === activePaperId,
      ));
      if (!paperExists) {
        setViewLevel(activeModuleId ? "module" : "project");
        setActivePaperId(null);
        setSelection(null);
      }
    }
  }, [activeModuleId, activePaperId, currentProjectId, graph, modules, viewLevel, workspaceReady]);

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
    if (viewLevel !== "paper" || !activePaperId) {
      setPaperFocusInfo(null);
      setPaperFocusEntries([]);
      setPaperFocusNotes([]);
      return;
    }
    let cancelled = false;
    void Promise.all([
      knowledgeApi.getPaperInfo(activePaperId),
      knowledgeApi.listEntries(activePaperId),
      knowledgeApi.listNotes(activePaperId),
    ])
      .then(([info, entries, notes]) => {
        if (cancelled) return;
        setPaperFocusInfo(info);
        setPaperFocusEntries(entries);
        setPaperFocusNotes(notes);
      })
      .catch((reason) => { if (!cancelled) setError(String(reason)); });
    return () => { cancelled = true; };
  }, [activePaperId, viewLevel]);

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
    if (node.nodeType === "project") setCurrentProjectId(node.refId);
    setSelection({
      type: node.nodeType,
      id: node.refId,
    });
  };

  const clearGraphSelection = () => {
    setSelection(null);
    setSettingsOpen(false);
  };

  const notePresetForCurrentLayer = (target?: GraphNode, autoCreate = false): StandaloneNoteCreationPreset => {
    const targetType = target && ["project", "module", "paper", "knowledge", "standalone_note"].includes(target.nodeType)
      && target.refId !== UNASSIGNED_MODULE_ID
      ? target.nodeType as StandaloneNoteTarget["targetType"]
      : null;
    return {
      projectId: viewLevel === "universe" ? null : currentProjectId,
      moduleId: (viewLevel === "module" || viewLevel === "paper") && activeModuleId !== UNASSIGNED_MODULE_ID
        ? activeModuleId
        : null,
      initialTarget: targetType && target ? {
        targetType,
        targetRefId: target.refId,
        label: target.title || target.label,
        groupLabel: "当前块",
      } : undefined,
      autoCreate,
    };
  };

  const openStandaloneNotes = (focusNoteId?: string, preset = notePresetForCurrentLayer()) => {
    setFocusedStandaloneNoteId(focusNoteId);
    setStandaloneNotePreset(preset);
    setStandaloneNotesOpen(true);
  };

  const createStandaloneNoteForLayer = (target?: GraphNode) => {
    openStandaloneNotes(undefined, notePresetForCurrentLayer(target, true));
  };

  const activateGraphNode = (node: GraphNode) => {
    setSettingsOpen(false);
    if (node.nodeType === "project") {
      setCurrentProjectId(node.refId);
      setViewLevel("project");
      setActiveModuleId(null);
      setActivePaperId(null);
      setExternalExpanded(false);
      setSelection(null);
      return;
    }
    if (node.nodeType === "module") {
      setActiveModuleId(node.refId);
      setActivePaperId(null);
      setViewLevel("module");
      setSelection(null);
      return;
    }
    if (node.nodeType === "paper") {
      setActivePaperId(node.refId);
      setViewLevel("paper");
      setSelection({ type: "paper", id: node.refId });
      return;
    }
    if (node.nodeType === "standalone_note") {
      openStandaloneNotes(node.refId);
      return;
    }
    selectGraphNode(node);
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

  const resetWorkspaceUiState = async () => {
    setBusy(true);
    setError("");
    try {
      await workspaceApi.resetWorkspacePersistence();
      workspaceViewsRef.current = {};
      setWorkspaceViews({});
      setViewLevel("universe");
      setActiveModuleId(null);
      setActivePaperId(null);
      setSelection(null);
      setOperationMessage("已重置上次层级、缩放比例和各层视野位置。");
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
        <button
          className={viewLevel === "universe" ? "secondary is-active topbar-universe" : "secondary topbar-universe"}
          type="button"
          onClick={() => {
            setViewLevel("universe");
            setActiveModuleId(null);
            setActivePaperId(null);
            setSelection(null);
            setSettingsOpen(false);
          }}
        >
          项目总层
        </button>
        <select
          className="project-switcher"
          value={currentProjectId ?? ""}
          onChange={(event) => {
            setCurrentProjectId(event.target.value || null);
            setSelection(null);
            setViewLevel(event.target.value ? "project" : "universe");
            setActiveModuleId(null);
            setActivePaperId(null);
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
        <button className="topbar-create-project" type="button" onClick={() => setEditor({ kind: "new-project" })}>
          新建项目
        </button>
        <button
          className="topbar-add-paper"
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
        <button className="secondary topbar-search" type="button" onClick={() => { setLocalSearchMode("search"); setLocalSearchOpen(true); }}>
          本地搜索
        </button>
        <button className="secondary topbar-notes" type="button" onClick={() => openStandaloneNotes()}>
          当前层笔记
        </button>
        <div className="topbar-spacer" />
        <span className="autosave-state">已自动保存</span>
        <button
          className={zoteroConnected ? "connection-pill is-connected topbar-connection" : "connection-pill topbar-connection"}
          type="button"
          title={zoteroMessage}
          onClick={() => void onRefreshZotero()}
        >
          <span />
          {zoteroConnected ? "Zotero 已连接" : "Zotero 未连接"}
        </button>
        <button
          className="secondary topbar-settings"
          type="button"
          onClick={() => {
            setSettingsOpen((current) => !current);
            setSelection(null);
          }}
        >
          设置
        </button>
      </header>

      <div className={`workspace-main${settingsOpen || selection ? " inspector-open" : ""}`}>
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
                  setViewLevel("project");
                  setActiveModuleId(null);
                  setActivePaperId(null);
                  setSelection(null);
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
                  setActiveModuleId(module.id);
                  setActivePaperId(null);
                  setViewLevel("module");
                  setSelection(null);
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

        <section className={`workspace-canvas motion-${motionLevel}`}>
          {error ? <div className="workspace-error">{error}</div> : null}
          {displayGraph ? (
            <>
              <nav className="graph-breadcrumb" aria-label="图谱层级">
                <button type="button" className={viewLevel === "universe" ? "is-current" : ""} onClick={() => { setViewLevel("universe"); setActiveModuleId(null); setActivePaperId(null); setSelection(null); }}>项目总层</button>
                {viewLevel !== "universe" && currentProject ? (
                  <button type="button" className={viewLevel === "project" ? "is-current" : ""} onClick={() => { setViewLevel("project"); setActiveModuleId(null); setActivePaperId(null); setSelection(null); }}>{currentProject.name}</button>
                ) : null}
                {(viewLevel === "module" || viewLevel === "paper") && activeModuleId ? (
                  <button type="button" className={viewLevel === "module" ? "is-current" : ""} onClick={() => { setViewLevel("module"); setActivePaperId(null); setSelection(null); }}>{activeModule?.name ?? "未分类文献"}</button>
                ) : null}
                {viewLevel === "paper" && activePaperId ? <span className="is-current">论文聚焦</span> : null}
              </nav>
              {viewLevel === "paper" && activePaperId ? (
                <PaperFocusView
                  title={focusedPaperTitle}
                  info={paperFocusInfo}
                  entries={paperFocusEntries}
                  notes={paperFocusNotes}
                  linkedStandaloneNotes={linkedStandaloneNotes}
                  hasPdf={Boolean(focusedPaperNode?.hasPdf)}
                  onOpenDetails={() => setDetailTarget({ paperId: activePaperId, initialTab: "info" })}
                  onOpenPdf={() => {
                    void libraryApi.listAttachments(activePaperId).then(async (attachments) => {
                      const pdf = attachments.find((attachment) => attachment.contentType === "application/pdf" && attachment.localPathAvailable);
                      if (!pdf) throw new Error("该文献没有可用的本地 PDF 路径");
                      await libraryApi.openAttachment(pdf.id);
                    }).catch((reason) => setError(String(reason)));
                  }}
                  onCreateLinkedNote={() => createStandaloneNoteForLayer(focusedPaperNode ?? undefined)}
                  onOpenStandaloneNote={(id) => openStandaloneNotes(id)}
                  onClearSelection={clearGraphSelection}
                />
              ) : (
              <GraphCanvas
              graph={displayGraph}
              levelKey={`${viewLevel}:${currentProjectId ?? "none"}:${activeModuleId ?? "none"}:${activePaperId ?? "none"}`}
              hasSavedView={Boolean(currentLayerKey && workspaceViewsRef.current[currentLayerKey])}
              titleLanguage={titleLanguage}
              motionLevel={motionLevel}
              selectedRefId={selection?.id ?? null}
              onSelect={selectGraphNode}
              onClearSelection={clearGraphSelection}
              onActivateNode={activateGraphNode}
              onTitleLanguageChange={(language) => {
                setTitleLanguage(language);
                void updateAppPreferences({ titleLanguage: language, motionLevel, rememberWorkspace })
                  .then((preferences) => {
                    setTitleLanguage(preferences.titleLanguage);
                    setMotionLevel(preferences.motionLevel);
                    setRememberWorkspace(preferences.rememberWorkspace);
                  })
                  .catch((reason) => setError(String(reason)));
              }}
              onMotionLevelChange={(level) => {
                setMotionLevel(level);
                void updateAppPreferences({ titleLanguage, motionLevel: level, rememberWorkspace })
                  .then((preferences) => {
                    setTitleLanguage(preferences.titleLanguage);
                    setMotionLevel(preferences.motionLevel);
                    setRememberWorkspace(preferences.rememberWorkspace);
                  })
                  .catch((reason) => setError(String(reason)));
              }}
              onAddZoteroPaper={() => { setSelectedCollection(null); setSearchOpen(true); }}
              onAddFromLibrary={() => { setLocalSearchMode("add"); setLocalSearchOpen(true); }}
              onCreateStandaloneNote={createStandaloneNoteForLayer}
              onOpenStandaloneNote={(id) => openStandaloneNotes(id)}
              canAddPaper={Boolean(currentProject && currentProject.status !== "archived")}
              onSavePosition={async (position) => {
                if (position.nodeType === "standalone_note") {
                  const layerKey = workspaceLayerKey(viewLevel, currentProjectId, activeModuleId);
                  if (!layerKey) return displayGraph;
                  try {
                    const saved = await knowledgeApi.saveStandaloneNotePosition(position.refId, layerKey, position.x, position.y);
                    setStandaloneNotes((current) => current.map((note) => note.id === saved.id ? saved : note));
                    return {
                      ...displayGraph,
                      nodes: displayGraph.nodes.map((node) => node.refId === position.refId
                        ? { ...node, x: position.x, y: position.y }
                        : node),
                    };
                  } catch (reason) {
                    setError(String(reason));
                    return displayGraph;
                  }
                }
                if (!graph || position.refId.startsWith("paper-fact:") || position.refId === UNASSIGNED_MODULE_ID || viewLevel === "universe") return displayGraph;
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
                if (!graph || viewLevel === "universe") return displayGraph;
                const persistent = positions.filter((position) => position.nodeType !== "standalone_note" && !position.refId.startsWith("paper-fact:") && position.refId !== UNASSIGNED_MODULE_ID);
                if (!persistent.length) return displayGraph;
                const saved = await workspaceApi.saveNodePositions(graph.projectId, persistent);
                const displayed = externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved;
                setGraph(displayed);
                return displayed;
              }}
              onSaveView={async (view) => {
                if (!currentLayerKey) return displayGraph;
                const savedView: WorkspaceViewState = { layerKey: currentLayerKey, ...view };
                const renderedFlagsChanged = view.showMembershipEdges !== displayGraph.view.showMembershipEdges
                  || view.showRelationLabels !== displayGraph.view.showRelationLabels;
                const nextViews = { ...workspaceViewsRef.current, [currentLayerKey]: savedView };
                workspaceViewsRef.current = nextViews;
                if (renderedFlagsChanged) setWorkspaceViews(nextViews);
                try {
                  if (rememberWorkspace) await workspaceApi.saveWorkspaceView(savedView);
                  return { ...displayGraph, view };
                } catch (reason) {
                  setError(String(reason));
                  return displayGraph;
                }
              }}
              onAutoArrange={async () => {
                if (!graph || viewLevel === "universe") return displayGraph;
                const saved = await workspaceApi.autoArrangeGraph(graph.projectId);
                setGraph(saved);
                return saved;
              }}
              onRemovePaper={async (paperId) => {
                if (!graph) return;
                if (!window.confirm("从当前项目移除该文献？全局文献及其他项目数据不会删除。")) return;
                await libraryApi.removeFromProject(graph.projectId, paperId);
                setSelection(null);
                if (activePaperId === paperId) {
                  setActivePaperId(null);
                  setPaperFocusInfo(null);
                  setViewLevel(activeModuleId ? "module" : "project");
                }
                await refreshProjects(graph.projectId);
                await refreshCurrentWorkspace();
              }}
              externalExpanded={externalExpanded}
              onToggleExternal={async (expanded) => {
                if (!graph) return;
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
                if (!graph || node.nodeType === "standalone_note" || node.refId.startsWith("paper-fact:") || node.refId === UNASSIGNED_MODULE_ID) return;
                const saved = await workspaceApi.setNodeHidden(graph.projectId, node.nodeType, node.refId, hidden);
                setGraph(externalExpanded ? await relationApi.getExpandedGraph(graph.projectId) : saved);
              }}
            />
              )}
            </>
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
              <h3>界面状态</h3>
              <label className="settings-toggle">
                <span>
                  <strong>恢复上次工作区</strong>
                  <small>默认记住最后层级，以及各层的缩放和视野位置。</small>
                </span>
                <input
                  type="checkbox"
                  checked={rememberWorkspace}
                  onChange={(event) => {
                    const enabled = event.target.checked;
                    setRememberWorkspace(enabled);
                    void updateAppPreferences({ titleLanguage, motionLevel, rememberWorkspace: enabled })
                      .then((preferences) => setRememberWorkspace(preferences.rememberWorkspace))
                      .catch((reason) => setError(String(reason)));
                  }}
                />
              </label>
              <button className="secondary full-width" type="button" disabled={busy} onClick={() => void resetWorkspaceUiState()}>
                重置层级与视野位置
              </button>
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
          ) : !selection ? (
            <div className="inspector-content level-overview">
              <span className="eyebrow">Current level overview</span>
              <h2>{viewLevel === "universe" ? "项目总层" : viewLevel === "project" ? currentProject?.name ?? "项目层" : viewLevel === "module" ? activeModule?.name ?? "未分类文献" : paperFocusInfo?.title ?? "论文聚焦层"}</h2>
              {viewLevel === "universe" ? (
                <>
                  <p>这里只显示项目星体。双击项目进入其模块层级，空白处可自由拖动视野。</p>
                  <dl><dt>项目</dt><dd>{projects.length}</dd><dt>活动项目</dt><dd>{projects.filter((project) => project.status === "active").length}</dd></dl>
                </>
              ) : viewLevel === "project" ? (
                <>
                  <p>当前层只展示项目及模块。双击模块进入论文层。</p>
                  <dl><dt>模块</dt><dd>{modules.length}</dd><dt>项目文献</dt><dd>{currentProject?.paperCount ?? 0}</dd></dl>
                </>
              ) : viewLevel === "module" ? (
                <>
                  <p>当前层展示模块及其子树中的论文。双击论文进入关键信息聚焦层。</p>
                  <dl><dt>当前可见论文</dt><dd>{visiblePaperCount}</dd><dt>模块</dt><dd>{activeModule?.name ?? "未分类文献"}</dd></dl>
                </>
              ) : (
                <>
                  <p>论文聚焦层按信息、摘要、结论、方法、局限和笔记分区展开，空分区也会保留结构位置。</p>
                  <dl><dt>关键条目</dt><dd>{paperFocusEntries.length}</dd><dt>论文笔记</dt><dd>{paperFocusNotes.length}</dd><dt>关联独立笔记</dt><dd>{linkedStandaloneNotes.length}</dd><dt>标题语言</dt><dd>{titleLanguage === "chinese" ? "中文译名（缺省回退英文）" : "英文"}</dd></dl>
                  {activePaperId ? <button type="button" onClick={() => setDetailTarget({ paperId: activePaperId, initialTab: "info" })}>打开完整文献详情</button> : null}
                </>
              )}
              {viewLevel !== "universe" && currentProject?.status !== "archived" ? (
                <div className="overview-actions">
                  <button type="button" onClick={() => { setSelectedCollection(null); setSearchOpen(true); }}>添加 Zotero 文献</button>
                  <button className="secondary" type="button" onClick={() => { setLocalSearchMode("add"); setLocalSearchOpen(true); }}>从总文献库添加</button>
                </div>
              ) : null}
              <button className="secondary full-width" type="button" onClick={() => createStandaloneNoteForLayer(viewLevel === "paper" ? focusedPaperNode ?? undefined : undefined)}>在当前层新建独立笔记</button>
              <p className="muted">在图谱空白处右键也可添加文献或笔记；“居中”按钮可随时找回当前层级。</p>
            </div>
          ) : selectedStandaloneNote ? (
            <div className="inspector-content">
              <span className="eyebrow">Layered standalone note</span>
              <h2>{selectedStandaloneNote.title}</h2>
              <p>{selectedStandaloneNote.contentMd || "这条笔记目前没有正文。"}</p>
              <dl>
                <dt>归属</dt><dd>{selectedStandaloneNote.moduleId ? standaloneScopeModules.find((module) => module.id === selectedStandaloneNote.moduleId)?.name ?? "模块" : selectedStandaloneNote.projectId ? projects.find((project) => project.id === selectedStandaloneNote.projectId)?.name ?? "项目" : "全局"}</dd>
                <dt>连接</dt><dd>{selectedStandaloneNote.links.length}</dd>
              </dl>
              <button type="button" onClick={() => openStandaloneNotes(selectedStandaloneNote.id)}>打开并编辑</button>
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
              <span className="eyebrow">Literature node</span>
              <h2>{selectedPaper.label}</h2>
              <dl>
                <dt>项目重要度</dt>
                <dd>{selectedPaper.importance ?? 3} / 5（控制论文块大小）</dd>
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
          ) : selectedProject ? (
            <div className="inspector-content">
              <span className="eyebrow">Research project</span>
              <h2>{selectedProject.name}</h2>
              <p>{selectedProject.description || "暂无项目说明。"}</p>
              <dl>
                <dt>状态</dt>
                <dd>{selectedProject.status === "active" ? "进行中" : "已归档"}</dd>
                <dt>模块</dt>
                <dd>{selectedProject.moduleCount}</dd>
                <dt>文献</dt>
                <dd>{selectedProject.paperCount}</dd>
              </dl>
              <button type="button" onClick={() => {
                setCurrentProjectId(selectedProject.id);
                setViewLevel("project");
                setActiveModuleId(null);
                setActivePaperId(null);
                setSelection(null);
              }}>进入项目层</button>
              <button
                type="button"
                onClick={() =>
                  setEditor({ kind: "edit-project", project: selectedProject })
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
                disabled={busy || selectedProject.status === "archived"}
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
            setActivePaperId(paper.paperId);
            setViewLevel("paper");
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

      {standaloneNotesOpen ? (
        <Suspense fallback={<div className="modal-backdrop"><div className="detail-empty">正在打开独立笔记…</div></div>}>
          <StandaloneNotesDialog
            focusNoteId={focusedStandaloneNoteId}
            creationPreset={standaloneNotePreset}
            projects={projects}
            modules={standaloneScopeModules}
            availableTargets={standaloneTargets}
            onChanged={() => { void refreshStandaloneNotes().catch((reason) => setError(String(reason))); }}
            onClose={() => { setStandaloneNotesOpen(false); setFocusedStandaloneNoteId(undefined); setStandaloneNotePreset(undefined); }}
          />
        </Suspense>
      ) : null}

      {localSearchOpen ? (
        <LocalSearchDialog
          preferAddToCurrentProject={localSearchMode === "add"}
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
            if (result.entityType === "standalone_note") {
              openStandaloneNotes(result.entityId);
              return;
            }
            if (targetProjectId && targetProjectId !== currentProjectId) {
              setCurrentProjectId(targetProjectId);
              setExternalExpanded(false);
            }
            if (!result.paperId) return;
            if (result.entityType === "paper" && (result.inCurrentProject || targetProjectId)) {
              setActivePaperId(result.paperId);
              setViewLevel("paper");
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
