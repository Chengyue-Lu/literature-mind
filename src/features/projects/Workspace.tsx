import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

import type { AppPreferences, AppStatus, BackupInfo, PluginBridgeInfo, PluginCaptureEvent } from "../../types/app";
import type { ImportedPaper } from "../../types/library";
import type {
  StandaloneNote,
  StandaloneNoteTarget,
} from "../../types/knowledge";
import type { SearchResult } from "../../types/localSearch";
import type { ZoteroCollectionItem } from "../../types/sync";
import type { DetailTab } from "../knowledge/PaperDetailDialog";
import type {
  GraphNode,
  ModuleEvidenceBoard,
  Project,
  ProjectGraph,
  ResearchModule,
  WorkspaceViewState,
} from "../../types/workspace";
import { GraphCanvas } from "../graph/GraphCanvas";
import {
  addStandaloneNotesToGraph,
  projectFusionGraph,
  UNASSIGNED_MODULE_ID,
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
import { LocalSearchDialog } from "../search/LocalSearchDialog";
import {
  exportProjectJson,
  exportProjectMarkdown,
  getAppPreferences,
  getPluginBridgeInfo,
  listBackups,
  cancelPluginPairing,
  regeneratePluginBridgeToken,
  startPluginPairing,
  updateAppPreferences,
} from "../settings/appApi";
import { workspaceApi } from "./workspaceApi";
import { EvidenceBoard } from "./EvidenceBoard";
import { ModuleTree } from "../modules/ModuleTree";
import { ProjectStructureView } from "./ProjectStructureView";
import { WorkspaceHome } from "./WorkspaceHome";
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
const ResearchBoardWorkspace = lazy(() =>
  import("../boards/ResearchBoardWorkspace").then((module) => ({ default: module.ResearchBoardWorkspace })),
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

type WorkspaceMode = AppPreferences["workspaceMode"];

interface NavigationLocation {
  workspaceMode: WorkspaceMode;
  projectId: string | null;
  viewLevel: WorkspaceLevel;
  moduleId: string | null;
  paperId: string | null;
  noteId: string | null;
  detailTarget: PaperDetailTarget | null;
}

function navigationLocationKey(location: NavigationLocation) {
  return [location.workspaceMode, location.projectId, location.viewLevel, location.moduleId, location.paperId, location.noteId, location.detailTarget?.initialTab].join(":");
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
  const [evidenceBoard, setEvidenceBoard] = useState<ModuleEvidenceBoard | null>(null);
  const [viewLevel, setViewLevel] = useState<WorkspaceLevel>("universe");
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("home");
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);
  const [activePaperId, setActivePaperId] = useState<string | null>(null);
  const [standaloneNotes, setStandaloneNotes] = useState<StandaloneNote[]>([]);
  const [standaloneScopeModules, setStandaloneScopeModules] = useState<ResearchModule[]>([]);
  const [titleLanguage, setTitleLanguage] = useState<TitleLanguage>("english");
  const [motionLevel, setMotionLevel] = useState<MotionLevel>("subtle");
  const [rememberWorkspace, setRememberWorkspace] = useState(true);
  const [fontScale, setFontScale] = useState<AppPreferences["fontScale"]>("100");
  const [uiDensity, setUiDensity] = useState<AppPreferences["uiDensity"]>("balanced");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(292);
  const [navigationCounts, setNavigationCounts] = useState({ back: 0, forward: 0 });
  const [workspaceReady, setWorkspaceReady] = useState(false);
  const [workspaceViews, setWorkspaceViews] = useState<Record<string, WorkspaceViewState>>({});
  const [selection, setSelection] = useState<Selection | null>(null);
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"main" | "plugin" | "backup">("main");
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedCollection, setSelectedCollection] = useState<ZoteroCollectionItem | null>(null);
  const [collections, setCollections] = useState<ZoteroCollectionItem[]>([]);
  const [backups, setBackups] = useState<BackupInfo[]>([]);
  const [exportWithImages, setExportWithImages] = useState(false);
  const [pluginBridgeInfo, setPluginBridgeInfo] = useState<PluginBridgeInfo | null>(null);
  const [operationMessage, setOperationMessage] = useState("");
  const [localSearchOpen, setLocalSearchOpen] = useState(false);
  const [localSearchMode, setLocalSearchMode] = useState<"search" | "add">("search");
  const [detailTarget, setDetailTarget] = useState<PaperDetailTarget | null>(null);
  const [pendingPaperTarget, setPendingPaperTarget] = useState<PaperDetailTarget | null>(null);
  const [focusedStandaloneNoteId, setFocusedStandaloneNoteId] = useState<string | undefined>();
  const [standaloneNotePreset, setStandaloneNotePreset] = useState<StandaloneNoteCreationPreset | undefined>();
  const [externalDataRevision, setExternalDataRevision] = useState(0);
  const workspaceLoadRevisionRef = useRef(0);
  const [workspaceRefreshing, setWorkspaceRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const backgroundCheckedProjects = useRef(new Set<string>());
  const workspaceViewsRef = useRef<Record<string, WorkspaceViewState>>({});
  const backHistoryRef = useRef<NavigationLocation[]>([]);
  const forwardHistoryRef = useRef<NavigationLocation[]>([]);
  const currentNavigationRef = useRef<NavigationLocation | null>(null);
  const restoringNavigationRef = useRef(false);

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
  const currentLayerKey = workspaceMode === "graph" && currentProjectId
    ? workspaceLayerKey("project", currentProjectId, null)
    : workspaceLayerKey(viewLevel, currentProjectId, activeModuleId);
  const selectedModule = useMemo(
    () =>
      selection?.type === "module"
        ? modules.find((module) => module.id === selection.id) ?? null
        : null,
    [modules, selection],
  );

  const openPaperImport = (source: "library" | "zotero" = "library") => {
    setSelectedCollection(null);
    if (source === "zotero") {
      setLocalSearchOpen(false);
      setSearchOpen(true);
      return;
    }
    setSearchOpen(false);
    setLocalSearchMode("add");
    setLocalSearchOpen(true);
  };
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
  const selectedStandaloneNote = useMemo(
    () => selection?.type === "standalone_note"
      ? standaloneNotes.find((note) => note.id === selection.id) ?? null
      : null,
    [selection, standaloneNotes],
  );
  const displayGraph = useMemo(() => {
    if (!workspaceReady || workspaceMode !== "graph" || !graph || !currentProjectId) return null;
    const fused = projectFusionGraph(graph);
    const layered = addStandaloneNotesToGraph(fused, "project", standaloneNotes, currentProjectId, null);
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
  }, [currentLayerKey, currentProjectId, graph, standaloneNotes, workspaceMode, workspaceReady, workspaceViews]);
  const focusedPaperNode = useMemo(
    () => activePaperId ? graph?.nodes.find((node) => node.nodeType === "paper" && node.refId === activePaperId) ?? null : null,
    [activePaperId, graph],
  );
  const focusedPaperTitle = titleLanguage === "chinese" && focusedPaperNode?.translatedTitle.trim()
    ? focusedPaperNode.translatedTitle.trim()
    : focusedPaperNode?.title || "";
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
        translatedLabel: targetType === "paper" ? node.translatedTitle : undefined,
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
  const boardTargets = useMemo(
    () => standaloneTargets.filter((target) => target.targetType !== "standalone_note"
      || standaloneNotes.some((note) => note.id === target.targetRefId && (!note.projectId || note.projectId === currentProjectId))),
    [currentProjectId, standaloneNotes, standaloneTargets],
  );

  const preferences = useMemo<AppPreferences>(() => ({
    titleLanguage,
    motionLevel,
    rememberWorkspace,
    fontScale,
    uiDensity,
    sidebarCollapsed,
    inspectorCollapsed,
    inspectorWidth,
    workspaceMode,
  }), [fontScale, inspectorCollapsed, inspectorWidth, motionLevel, rememberWorkspace, sidebarCollapsed, titleLanguage, uiDensity, workspaceMode]);

  const applyPreferences = useCallback((next: AppPreferences) => {
    setTitleLanguage(next.titleLanguage);
    setMotionLevel(next.motionLevel);
    setRememberWorkspace(next.rememberWorkspace);
    setFontScale(next.fontScale);
    setUiDensity(next.uiDensity);
    setSidebarCollapsed(next.sidebarCollapsed);
    setInspectorCollapsed(next.inspectorCollapsed);
    setInspectorWidth(next.inspectorWidth);
    setWorkspaceMode(next.workspaceMode);
  }, []);

  const persistPreferences = useCallback(async (patch: Partial<AppPreferences>) => {
    const next = { ...preferences, ...patch };
    applyPreferences(next);
    try {
      applyPreferences(await updateAppPreferences(next));
    } catch (reason) {
      setError(String(reason));
    }
  }, [applyPreferences, preferences]);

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
    const loadRevision = ++workspaceLoadRevisionRef.current;
    if (!currentProjectId) {
      setModules([]);
      setGraph(null);
      setSelection(null);
      return;
    }
    const [loadedModules, loadedGraph] = await Promise.all([
      workspaceApi.listModules(currentProjectId),
      workspaceApi.getProjectGraph(currentProjectId),
    ]);
    if (loadRevision !== workspaceLoadRevisionRef.current || loadedGraph.projectId !== currentProjectId) {
      return;
    }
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
  }, [currentProjectId]);

  const refreshEvidenceBoard = useCallback(async () => {
    if (!activeModuleId || activeModuleId === UNASSIGNED_MODULE_ID) {
      setEvidenceBoard(null);
      return;
    }
    setEvidenceBoard(await workspaceApi.getModuleEvidenceBoard(activeModuleId));
  }, [activeModuleId]);

  const reloadWorkspaceData = useCallback(async () => {
    const reloads: Promise<unknown>[] = [
      refreshProjects(currentProjectId ?? undefined),
      refreshCurrentWorkspace(),
      refreshStandaloneNotes(),
    ];
    if (workspaceMode === "evidence") {
      reloads.push(refreshEvidenceBoard());
    }
    await Promise.all(reloads);
    setExternalDataRevision((revision) => revision + 1);
  }, [
    currentProjectId,
    refreshCurrentWorkspace,
    refreshEvidenceBoard,
    refreshProjects,
    refreshStandaloneNotes,
    workspaceMode,
  ]);

  const manuallyReloadWorkspaceData = useCallback(async () => {
    setWorkspaceRefreshing(true);
    setError("");
    try {
      await reloadWorkspaceData();
      setOperationMessage("已重新读取本地科研数据库。");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWorkspaceRefreshing(false);
    }
  }, [reloadWorkspaceData]);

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
        setFontScale(preferences.fontScale);
        setUiDensity(preferences.uiDensity);
        setSidebarCollapsed(preferences.sidebarCollapsed);
        setInspectorCollapsed(preferences.inspectorCollapsed);
        setInspectorWidth(preferences.inspectorWidth);
        setCurrentProjectId(projectId);
        setViewLevel(level);
        setActiveModuleId(level === "module" || level === "paper" ? session.moduleId : null);
        setActivePaperId(level === "paper" ? session.paperId : null);
        setWorkspaceMode(
          !preferences.rememberWorkspace
            ? "home"
            : preferences.workspaceMode === "paper" && level !== "paper"
            ? "home"
            : preferences.workspaceMode,
        );
        setDetailTarget(level === "paper" && session.paperId ? { paperId: session.paperId, initialTab: "overview" } : null);
        setWorkspaceReady(true);
      })
      .catch((reason: unknown) => setError(String(reason)));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    void refreshStandaloneNotes().catch((reason: unknown) => setError(String(reason)));
  }, [refreshStandaloneNotes]);

  useEffect(() => {
    if (workspaceMode !== "notes") return;
    void Promise.all(projects.map((project) => workspaceApi.listModules(project.id)))
      .then((groups) => setStandaloneScopeModules(groups.flat()))
      .catch((reason) => setError(String(reason)));
  }, [projects, workspaceMode]);

  useEffect(() => {
    if (!workspaceReady) return;
    void refreshCurrentWorkspace().catch((reason: unknown) => setError(String(reason)));
  }, [refreshCurrentWorkspace, workspaceReady]);

  useEffect(() => {
    if (!workspaceReady) return;
    let disposed = false;
    let unlisten: UnlistenFn | undefined;
    void listen<PluginCaptureEvent>("plugin-capture-completed", (event) => {
      void getPluginBridgeInfo().then(setPluginBridgeInfo).catch(() => {});
      void reloadWorkspaceData()
        .then(() => setOperationMessage(`已接收“${event.payload.paperTitle}”，界面已更新。`))
        .catch((reason: unknown) => setError(String(reason)));
    })
      .then((stopListening) => {
        if (disposed) stopListening();
        else unlisten = stopListening;
      })
      .catch((reason: unknown) => setError(String(reason)));
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [reloadWorkspaceData, workspaceReady]);

  useEffect(() => {
    if (!workspaceReady || workspaceMode !== "evidence") return;
    setEvidenceBoard(null);
    void refreshEvidenceBoard().catch((reason: unknown) => setError(String(reason)));
  }, [refreshEvidenceBoard, workspaceMode, workspaceReady]);

  useEffect(() => {
    if (!pendingPaperTarget || !graph || graph.projectId !== currentProjectId) return;
    const paper = graph.nodes.find((node) => node.nodeType === "paper" && node.refId === pendingPaperTarget.paperId);
    if (!paper) {
      setPendingPaperTarget(null);
      setError("最近文献已不在所选项目中。");
      return;
    }
    setActiveModuleId(paper.moduleIds[0] ?? UNASSIGNED_MODULE_ID);
    setActivePaperId(paper.refId);
    setDetailTarget(pendingPaperTarget);
    setViewLevel("paper");
    setWorkspaceMode("paper");
    setSelection(null);
    setPendingPaperTarget(null);
  }, [currentProjectId, graph, pendingPaperTarget]);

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
    if (!workspaceReady) return;
    const next: NavigationLocation = {
      workspaceMode,
      projectId: currentProjectId,
      viewLevel,
      moduleId: activeModuleId,
      paperId: activePaperId,
      noteId: focusedStandaloneNoteId ?? null,
      detailTarget,
    };
    const previous = currentNavigationRef.current;
    if (!previous) {
      currentNavigationRef.current = next;
      return;
    }
    if (navigationLocationKey(previous) === navigationLocationKey(next)) {
      currentNavigationRef.current = next;
      return;
    }
    if (restoringNavigationRef.current) {
      restoringNavigationRef.current = false;
      currentNavigationRef.current = next;
      return;
    }
    backHistoryRef.current = [...backHistoryRef.current.slice(-48), previous];
    forwardHistoryRef.current = [];
    currentNavigationRef.current = next;
    setNavigationCounts({ back: backHistoryRef.current.length, forward: 0 });
  }, [activeModuleId, activePaperId, currentProjectId, detailTarget, focusedStandaloneNoteId, viewLevel, workspaceMode, workspaceReady]);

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
    if (!workspaceReady) return;
    let disposed = false;
    const refreshBridgeStatus = () => {
      void getPluginBridgeInfo()
        .then((info) => { if (!disposed) setPluginBridgeInfo(info); })
        .catch((reason) => { if (!disposed) setError(String(reason)); });
    };
    refreshBridgeStatus();
    const timer = window.setInterval(refreshBridgeStatus, 5000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [workspaceReady]);

  useEffect(() => {
    if (settingsOpen && settingsSection === "backup") {
      void listBackups().then(setBackups).catch((reason) => setError(String(reason)));
    }
  }, [settingsOpen, settingsSection, backupMessage]);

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

  const openWorkspaceMode = (mode: WorkspaceMode) => {
    setSelection(null);
    setSettingsOpen(false);
    setWorkspaceMode(mode);
    if (mode === "home") {
      setViewLevel("universe");
      setActivePaperId(null);
      setDetailTarget(null);
    } else if (mode === "structure" || mode === "graph") {
      setViewLevel("project");
      setActivePaperId(null);
      setDetailTarget(null);
    } else if (mode === "evidence") {
      const moduleId = activeModuleId && modules.some((module) => module.id === activeModuleId)
        ? activeModuleId
        : modules[0]?.id ?? null;
      if (!moduleId) {
        setError("请先在当前项目中创建研究模块。");
        setWorkspaceMode("structure");
        setViewLevel("project");
        void persistPreferences({ workspaceMode: "structure" });
        return;
      }
      setActiveModuleId(moduleId);
      setViewLevel("module");
      setActivePaperId(null);
      setDetailTarget(null);
    }
    void persistPreferences({ workspaceMode: mode });
  };

  const openPaperWorkbench = (
    paperId: string,
    initialTab: DetailTab = "overview",
    projectId: string | null = currentProjectId,
    focusEntityId?: string,
    initialRelationTargetId?: string,
  ) => {
    const target = { paperId, initialTab, focusEntityId, initialRelationTargetId };
    if (!projectId) {
      setCurrentProjectId(null);
      setActiveModuleId(null);
      setActivePaperId(paperId);
      setDetailTarget(target);
      setViewLevel("paper");
      setWorkspaceMode("paper");
      setSelection(null);
      setSettingsOpen(false);
      void persistPreferences({ workspaceMode: "paper" });
      return;
    }
    const paper = graph?.nodes.find((node) => node.nodeType === "paper" && node.refId === paperId);
    if (projectId && (projectId !== currentProjectId || !paper)) {
      setCurrentProjectId(projectId);
      setPendingPaperTarget(target);
      setWorkspaceMode("structure");
      setViewLevel("project");
      setSelection(null);
      return;
    }
    if (!paper) {
      setError("该文献不属于当前项目，无法在当前工作台打开。");
      return;
    }
    setActiveModuleId(paper.moduleIds[0] ?? UNASSIGNED_MODULE_ID);
    setActivePaperId(paperId);
    setDetailTarget(target);
    setViewLevel("paper");
    setWorkspaceMode("paper");
    setSelection(null);
    setSettingsOpen(false);
    void persistPreferences({ workspaceMode: "paper" });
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
    setWorkspaceMode("notes");
    setSelection(null);
    setSettingsOpen(false);
    void persistPreferences({ workspaceMode: "notes" });
  };

  const createStandaloneNoteForLayer = (target?: GraphNode) => {
    openStandaloneNotes(undefined, notePresetForCurrentLayer(target, true));
  };

  const activateGraphNode = (node: GraphNode) => {
    setSettingsOpen(false);
    if (node.nodeType === "project") {
      setCurrentProjectId(node.refId);
      setViewLevel("project");
      setWorkspaceMode("structure");
      setActiveModuleId(null);
      setActivePaperId(null);
      setSelection(null);
      void persistPreferences({ workspaceMode: "structure" });
      return;
    }
    if (node.nodeType === "module") {
      setActiveModuleId(node.refId);
      setActivePaperId(null);
      setViewLevel("module");
      setWorkspaceMode("evidence");
      setSelection(null);
      void persistPreferences({ workspaceMode: "evidence" });
      return;
    }
    if (node.nodeType === "paper") {
      openPaperWorkbench(node.refId);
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
        ? await exportProjectJson(currentProjectId, exportWithImages)
        : await exportProjectMarkdown(currentProjectId, exportWithImages);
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

  const copyPluginBridgeToken = async () => {
    if (!pluginBridgeInfo) return;
    await navigator.clipboard.writeText(pluginBridgeInfo.token);
    setOperationMessage("Zotero 插件连接令牌已复制");
  };

  const beginPluginPairing = async () => {
    try {
      setBusy(true);
      setError("");
      const info = await startPluginPairing();
      setPluginBridgeInfo(info);
      setOperationMessage("配对已开启 2 分钟。现在到 Zotero 设置 → LiteratureMind 点击“自动连接”。");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const stopPluginPairing = async () => {
    try {
      setBusy(true);
      const info = await cancelPluginPairing();
      setPluginBridgeInfo(info);
      setOperationMessage("已停止插件配对");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const regenerateBridgeToken = async () => {
    if (!window.confirm("重新生成后，Zotero 中保存的旧令牌会立即失效。确定继续吗？")) return;
    try {
      setBusy(true);
      setError("");
      const info = await regeneratePluginBridgeToken();
      setPluginBridgeInfo(info);
      setOperationMessage("已生成新令牌，请重新配置 Zotero 插件");
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  };

  const applyNavigationLocation = (location: NavigationLocation) => {
    restoringNavigationRef.current = true;
    setCurrentProjectId(location.projectId);
    setWorkspaceMode(location.workspaceMode);
    setViewLevel(location.viewLevel);
    setActiveModuleId(location.moduleId);
    setActivePaperId(location.paperId);
    setFocusedStandaloneNoteId(location.noteId ?? undefined);
    setDetailTarget(location.detailTarget);
    setPendingPaperTarget(null);
    setSelection(null);
    setSettingsOpen(false);
    void persistPreferences({ workspaceMode: location.workspaceMode });
  };

  const navigateBack = () => {
    const target = backHistoryRef.current.at(-1);
    const current = currentNavigationRef.current;
    if (!target || !current) return;
    backHistoryRef.current = backHistoryRef.current.slice(0, -1);
    forwardHistoryRef.current = [current, ...forwardHistoryRef.current].slice(0, 50);
    setNavigationCounts({ back: backHistoryRef.current.length, forward: forwardHistoryRef.current.length });
    applyNavigationLocation(target);
  };

  const navigateForward = () => {
    const target = forwardHistoryRef.current[0];
    const current = currentNavigationRef.current;
    if (!target || !current) return;
    forwardHistoryRef.current = forwardHistoryRef.current.slice(1);
    backHistoryRef.current = [...backHistoryRef.current.slice(-49), current];
    setNavigationCounts({ back: backHistoryRef.current.length, forward: forwardHistoryRef.current.length });
    applyNavigationLocation(target);
  };

  const beginInspectorResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = inspectorWidth;
    let nextWidth = startWidth;
    const move = (moveEvent: PointerEvent) => {
      nextWidth = Math.max(240, Math.min(520, startWidth + startX - moveEvent.clientX));
      setInspectorWidth(nextWidth);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      void persistPreferences({ inspectorWidth: nextWidth });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  };

  return (
    <main
      className={`workspace-shell mode-${workspaceMode} density-${uiDensity}${sidebarCollapsed ? " sidebar-collapsed" : ""}${inspectorCollapsed ? " inspector-collapsed" : ""}`}
      style={{
        "--ui-font-scale": Number(fontScale) / 100,
        "--workspace-inspector-width": `${inspectorWidth}px`,
      } as CSSProperties}
    >
      <header className="workspace-topbar">
        <div className="brand-lockup">
          <span className="brand-mark">LM</span>
          <strong>LiteratureMind</strong>
        </div>
        <div className="navigation-history" aria-label="导航历史">
          <button className="secondary" type="button" title="后退" aria-label="后退" disabled={!navigationCounts.back} onClick={navigateBack}>←</button>
          <button className="secondary" type="button" title="前进" aria-label="前进" disabled={!navigationCounts.forward} onClick={navigateForward}>→</button>
        </div>
        <select
          className="project-switcher"
          value={currentProjectId ?? ""}
          onChange={(event) => {
            workspaceLoadRevisionRef.current += 1;
            setCurrentProjectId(event.target.value || null);
            setModules([]);
            setGraph(null);
            setSelection(null);
            setViewLevel(event.target.value ? "project" : "universe");
            setActiveModuleId(null);
            setActivePaperId(null);
            setSettingsOpen(false);
            setWorkspaceMode(event.target.value ? "structure" : "home");
            void persistPreferences({ workspaceMode: event.target.value ? "structure" : "home" });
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
          onClick={() => openPaperImport()}
        >
          添加文献
        </button>
        <button className="secondary topbar-search" type="button" onClick={() => { setLocalSearchMode("search"); setLocalSearchOpen(true); }}>
          本地搜索
        </button>
        <button className="secondary topbar-notes" type="button" onClick={() => openStandaloneNotes()}>
          当前层笔记
        </button>
        <button
          className="secondary topbar-refresh"
          type="button"
          title="重新读取本地科研数据库"
          aria-label="刷新 LiteratureMind 界面数据"
          disabled={!workspaceReady || workspaceRefreshing}
          onClick={() => void manuallyReloadWorkspaceData()}
        >
          {workspaceRefreshing ? "刷新中…" : "↻ 刷新"}
        </button>
        <div className="topbar-spacer" />
        <span className="autosave-state">已自动保存</span>
        <button
          className={zoteroConnected && pluginBridgeInfo?.connected ? "connection-pill is-connected topbar-connection" : "connection-pill topbar-connection"}
          type="button"
          title={`${zoteroMessage}；点击重新检测 Zotero 与插件连接`}
          onClick={() => void Promise.all([
            onRefreshZotero(),
            getPluginBridgeInfo().then(setPluginBridgeInfo),
          ]).catch((reason) => setError(String(reason)))}
        >
          <span />
          {zoteroConnected ? "Zotero 已连接" : "Zotero 未连接"}
          {` · 插件${pluginBridgeInfo?.connected ? "已连接" : "未连接"}`}
        </button>
        <button
          className="secondary topbar-settings"
          type="button"
          onClick={() => {
            setSettingsOpen((current) => !current);
            setSettingsSection("main");
            setSelection(null);
            if (inspectorCollapsed) void persistPreferences({ inspectorCollapsed: false });
          }}
        >
          设置
        </button>
        <button
          className="secondary topbar-inspector"
          type="button"
          title={inspectorCollapsed ? "展开右侧栏" : "折叠右侧栏"}
          aria-label={inspectorCollapsed ? "展开右侧栏" : "折叠右侧栏"}
          onClick={() => void persistPreferences({ inspectorCollapsed: !inspectorCollapsed })}
        >
          {inspectorCollapsed ? "展栏" : "收栏"}
        </button>
      </header>

      <div className={`workspace-main${!inspectorCollapsed && (settingsOpen || selection) ? " inspector-open" : ""}`}>
        <aside className="workspace-sidebar">
          <nav className="workspace-primary-nav" aria-label="主工作区">
            {([
              ["home", "H", "首页"],
              ["structure", "S", "项目结构"],
              ["evidence", "E", "证据板"],
              ["graph", "G", "融合图谱"],
              ["notes", "N", "独立笔记"],
              ["board", "B", "空间研究板"],
              ["paper", "P", "论文工作台"],
            ] as const).map(([mode, glyph, label]) => (
              <button
                key={mode}
                type="button"
                className={workspaceMode === mode ? "is-active" : ""}
                disabled={mode !== "home" && mode !== "notes" && (!currentProject || (mode === "paper" && !activePaperId))}
                title={label}
                onClick={() => openWorkspaceMode(mode)}
              >
                <i>{glyph}</i><span>{label}</span>
              </button>
            ))}
          </nav>
          <button
            className="sidebar-collapse-toggle"
            type="button"
            title={sidebarCollapsed ? "展开侧栏" : "收起侧栏"}
            onClick={() => void persistPreferences({ sidebarCollapsed: !sidebarCollapsed })}
          >
            {sidebarCollapsed ? "›" : "‹"}
          </button>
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
                  setWorkspaceMode("structure");
                  setActiveModuleId(null);
                  setActivePaperId(null);
                  setSelection(null);
                  setSettingsOpen(false);
                  void persistPreferences({ workspaceMode: "structure" });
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
                  setWorkspaceMode("evidence");
                  setSelection(null);
                  setSettingsOpen(false);
                  void persistPreferences({ workspaceMode: "evidence" });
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
          {workspaceMode === "home" ? (
            <WorkspaceHome
              projects={projects}
              standaloneNotes={standaloneNotes}
              refreshRevision={externalDataRevision}
              onCreateProject={() => setEditor({ kind: "new-project" })}
              onOpenProject={(projectId) => {
                setCurrentProjectId(projectId);
                setViewLevel("project");
                setWorkspaceMode("structure");
                setActiveModuleId(null);
                setActivePaperId(null);
                setSelection(null);
                void persistPreferences({ workspaceMode: "structure" });
              }}
              onOpenNote={(noteId) => openStandaloneNotes(noteId)}
              onOpenPaper={(paperId, projectId) => openPaperWorkbench(paperId, "overview", projectId)}
            />
          ) : workspaceMode === "structure" && currentProject && graph?.projectId === currentProjectId ? (
            <ProjectStructureView
              project={currentProject}
              modules={modules}
              graph={graph}
              standaloneNotes={standaloneNotes}
              titleLanguage={titleLanguage}
              onCreateModule={() => setEditor({ kind: "new-module", projectId: currentProject.id, parentId: null })}
              onEditModule={(module) => setEditor({ kind: "edit-module", module })}
              onOpenModule={(moduleId) => {
                setActiveModuleId(moduleId);
                setViewLevel("module");
                setWorkspaceMode("evidence");
                setSelection(null);
                void persistPreferences({ workspaceMode: "evidence" });
              }}
              onOpenPaper={(paper) => openPaperWorkbench(paper.refId)}
              onOpenNote={(noteId) => openStandaloneNotes(noteId)}
            />
          ) : workspaceMode === "evidence" && currentProject && graph?.projectId === currentProjectId && activeModuleId ? (
            <EvidenceBoard
              graph={graph}
              modules={modules}
              activeModuleId={activeModuleId}
              board={evidenceBoard}
              notes={standaloneNotes}
              titleLanguage={titleLanguage}
              onModuleChange={(moduleId) => {
                setActiveModuleId(moduleId);
                setViewLevel("module");
                setSelection(null);
              }}
              onOpenPaper={(paper) => openPaperWorkbench(paper.refId)}
              onOpenNote={(noteId) => openStandaloneNotes(noteId)}
              onShowGraph={() => openWorkspaceMode("graph")}
              onAddPaper={() => openPaperImport()}
              onBoardChanged={async () => {
                await refreshCurrentWorkspace();
                await refreshEvidenceBoard();
                if (currentProjectId) await refreshProjects(currentProjectId);
              }}
            />
          ) : workspaceMode === "board" && currentProjectId ? (
            <Suspense fallback={<div className="detail-empty">正在打开空间研究板…</div>}>
              <ResearchBoardWorkspace
                projectId={currentProjectId}
                projectName={currentProject?.name ?? "当前项目"}
                moduleId={activeModuleId === UNASSIGNED_MODULE_ID ? null : activeModuleId}
                modules={modules.map(({ id, name }) => ({ id, name }))}
                availableTargets={boardTargets}
                titleLanguage={titleLanguage}
                onTitleLanguageChange={(language) => void persistPreferences({ titleLanguage: language })}
                onOpenReference={(targetType, targetRefId) => {
                  if (targetType === "note") {
                    openStandaloneNotes(targetRefId);
                    return;
                  }
                  if (targetType === "paper") {
                    openPaperWorkbench(targetRefId);
                    return;
                  }
                  const knowledgeNode = graph?.nodes.find((node) => node.nodeType === "knowledge" && node.refId === targetRefId);
                  if (knowledgeNode?.parentRefId) openPaperWorkbench(knowledgeNode.parentRefId, "knowledge", currentProjectId, targetRefId);
                }}
                onNavigateUp={() => openWorkspaceMode(activeModuleId ? "evidence" : "structure")}
              />
            </Suspense>
          ) : workspaceMode === "notes" ? (
            <Suspense fallback={<div className="detail-empty">正在打开独立笔记…</div>}>
              <StandaloneNotesDialog
                embedded
                focusNoteId={focusedStandaloneNoteId}
                creationPreset={standaloneNotePreset}
                projects={projects}
                modules={standaloneScopeModules}
                availableTargets={standaloneTargets}
                onChanged={() => { void refreshStandaloneNotes().catch((reason) => setError(String(reason))); }}
                onClose={() => {
                  setFocusedStandaloneNoteId(undefined);
                  setStandaloneNotePreset(undefined);
                  if (backHistoryRef.current.length) navigateBack();
                  else openWorkspaceMode(currentProjectId ? (activeModuleId ? "evidence" : "structure") : "home");
                }}
                onOpenReference={(targetType, targetRefId) => {
                  if (targetType === "paper") {
                    openPaperWorkbench(targetRefId);
                    return;
                  }
                  if (targetType === "module") {
                    setActiveModuleId(targetRefId);
                    setViewLevel("module");
                    openWorkspaceMode("evidence");
                    return;
                  }
                  const knowledgeNode = graph?.nodes.find((node) => node.nodeType === "knowledge" && node.refId === targetRefId);
                  if (knowledgeNode?.parentRefId) openPaperWorkbench(knowledgeNode.parentRefId, "knowledge", currentProjectId, targetRefId);
                }}
              />
            </Suspense>
          ) : workspaceMode === "paper" && activePaperId && detailTarget ? (
            <Suspense fallback={<div className="detail-empty">正在打开论文工作台…</div>}>
              <PaperDetailDialog
                key={`${detailTarget.paperId}:${detailTarget.initialTab}:${detailTarget.focusEntityId ?? ""}`}
                paperId={detailTarget.paperId}
                currentProjectId={currentProjectId}
                initialTab={detailTarget.initialTab}
                focusEntityId={detailTarget.focusEntityId}
              initialRelationTargetId={detailTarget.initialRelationTargetId}
              refreshRevision={externalDataRevision}
              displayTitle={focusedPaperTitle}
                onCreateLinkedNote={() => createStandaloneNoteForLayer(focusedPaperNode ?? undefined)}
                onOpenStandaloneNote={(noteId) => openStandaloneNotes(noteId)}
                onClose={() => openWorkspaceMode(currentProjectId ? (activeModuleId ? "evidence" : "structure") : "home")}
                onGraphChanged={refreshCurrentWorkspace}
                onNavigateRelation={async (paperId, external) => {
                  if (external) {
                    setError("跨项目关系不在当前项目工作区中展开。可从本地搜索切换到文献所属项目。");
                    return;
                  }
                  openPaperWorkbench(paperId, "relations");
                }}
              />
            </Suspense>
          ) : displayGraph ? (
            <>
              <nav className="graph-breadcrumb" aria-label="融合图谱">
                <span>融合图谱</span>
                {currentProject ? <span className="is-current">{currentProject.name}</span> : null}
              </nav>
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
                void persistPreferences({ titleLanguage: language });
              }}
              onMotionLevelChange={(level) => {
                void persistPreferences({ motionLevel: level });
              }}
              onAddPaper={() => openPaperImport()}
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
                  setGraph(saved);
                  return saved;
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
                setGraph(saved);
                return saved;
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
                  setViewLevel(activeModuleId ? "module" : "project");
                }
                await refreshProjects(graph.projectId);
                await refreshCurrentWorkspace();
              }}
              onOpenDetails={(paperId) => openPaperWorkbench(paperId)}
              onCreateRelation={(paperId) => openPaperWorkbench(paperId, "relations")}
              onCreateRelationBetween={(sourcePaperId, targetPaperId) => openPaperWorkbench(sourcePaperId, "relations", currentProjectId, undefined, targetPaperId)}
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
                setGraph(saved);
              }}
            />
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

        <aside className="workspace-inspector" aria-hidden={inspectorCollapsed}>
          <div className="inspector-resize-handle" role="separator" aria-label="调整右侧栏宽度" aria-orientation="vertical" onPointerDown={beginInspectorResize} />
          <button className="inspector-collapse-button" type="button" title="折叠右侧栏" aria-label="折叠右侧栏" onClick={() => void persistPreferences({ inspectorCollapsed: true })}>›</button>
          {settingsOpen ? (
            <div className="inspector-content">
              <div className="settings-heading-row">
                {settingsSection !== "main" ? <button className="secondary" type="button" onClick={() => setSettingsSection("main")}>← 设置</button> : <span className="eyebrow">Settings</span>}
                <h2>{{ main: "设置", plugin: "插件连接", backup: "备份与恢复" }[settingsSection]}</h2>
              </div>
              {settingsSection === "main" ? (
                <>
                  <div className="settings-connection-summary">
                    <button type="button" onClick={() => void onRefreshZotero()}>
                      <span className={`connection-dot${zoteroConnected ? " is-connected" : ""}`} />
                      <strong>Zotero</strong>
                      <small>{zoteroConnected ? "已连接" : "未连接"}</small>
                    </button>
                    <button type="button" onClick={() => setSettingsSection("plugin")}>
                      <span className={`connection-dot${pluginBridgeInfo?.connected ? " is-connected" : ""}`} />
                      <strong>插件</strong>
                      <small>{pluginBridgeInfo?.connected ? "已连接" : "未连接"}</small>
                    </button>
                  </div>
                  <button className="settings-entry-button" type="button" onClick={() => setSettingsSection("backup")}>
                    <span><strong>备份与恢复</strong><small>创建备份或从已有存档恢复</small></span><span>›</span>
                  </button>
                  <h3>界面</h3>
                  <label className="inspector-field">
                    <span>全局字号</span>
                    <select value={fontScale} onChange={(event) => void persistPreferences({ fontScale: event.target.value as AppPreferences["fontScale"] })}>
                      <option value="90">90% · 较小</option>
                      <option value="100">100% · 默认</option>
                      <option value="110">110% · 放大</option>
                      <option value="120">120% · 大字</option>
                    </select>
                  </label>
                  <label className="inspector-field">
                    <span>信息密度</span>
                    <select value={uiDensity} onChange={(event) => void persistPreferences({ uiDensity: event.target.value as AppPreferences["uiDensity"] })}>
                      <option value="compact">紧凑</option>
                      <option value="balanced">均衡</option>
                      <option value="comfortable">舒展</option>
                    </select>
                  </label>
                  <label className="settings-toggle">
                    <span><strong>恢复上次工作区</strong><small>记住最后层级、缩放与视野位置。</small></span>
                    <input type="checkbox" checked={rememberWorkspace} onChange={(event) => void persistPreferences({ rememberWorkspace: event.target.checked })} />
                  </label>
                  <button className="secondary full-width" type="button" disabled={busy} onClick={() => void resetWorkspaceUiState()}>重置层级与视野位置</button>
                  <details className="settings-advanced">
                    <summary>本地数据与诊断</summary>
                    <dl><dt>数据目录</dt><dd>{appStatus.dataRoot}</dd><dt>数据库</dt><dd>Schema v{appStatus.schemaVersion} · {appStatus.databaseStatus}</dd></dl>
                    <button className="secondary full-width" type="button" onClick={onOpenProbe}>打开只读 Zotero 技术探针</button>
                  </details>
                </>
              ) : null}
              {settingsSection === "plugin" ? (
                <>
                  <div className={`plugin-status-card${pluginBridgeInfo?.connected ? " is-connected" : ""}`}>
                    <span className={`connection-dot${pluginBridgeInfo?.connected ? " is-connected" : ""}`} />
                    <div><strong>{pluginBridgeInfo?.connected ? "Zotero 插件已连接" : "尚未检测到插件连接"}</strong><small>{pluginBridgeInfo?.lastSeenAt ? `最近通信 ${new Date(pluginBridgeInfo.lastSeenAt).toLocaleTimeString()}` : ""}</small></div>
                  </div>
                  <p className="muted">开启配对后，到 Zotero 设置 → LiteratureMind 点击“自动连接”。无需复制令牌。</p>
                  <div className="button-row">
                    {pluginBridgeInfo?.pairingActive ? <button type="button" disabled={busy} onClick={() => void stopPluginPairing()}>停止配对</button> : <button type="button" disabled={busy} onClick={() => void beginPluginPairing()}>开始配对</button>}
                    <button className="secondary" type="button" onClick={() => void getPluginBridgeInfo().then(setPluginBridgeInfo).catch((reason) => setError(String(reason)))}>重新检测</button>
                  </div>
                  {pluginBridgeInfo?.pairingActive ? <div className="notice is-success">正在等待 Zotero 插件，配对窗口将在 2 分钟后关闭。</div> : null}
                  <details className="settings-advanced">
                    <summary>高级与故障排查</summary>
                    <div className="plugin-bridge-card">
                      <div><span>本机接收地址</span><code>{pluginBridgeInfo ? `${pluginBridgeInfo.host}:${pluginBridgeInfo.port}` : "读取中…"}</code></div>
                      <div><span>连接令牌</span><code>{pluginBridgeInfo ? `${pluginBridgeInfo.token.slice(0, 8)}••••••••${pluginBridgeInfo.token.slice(-6)}` : "读取中…"}</code></div>
                      <div className="button-row">
                        <button type="button" disabled={!pluginBridgeInfo} onClick={() => void copyPluginBridgeToken()}>复制令牌</button>
                        <button className="secondary" type="button" disabled={busy || !pluginBridgeInfo} onClick={() => void regenerateBridgeToken()}>重置令牌</button>
                      </div>
                    </div>
                  </details>
                </>
              ) : null}
              {settingsSection === "backup" ? (
                <>
                  <h3>当前项目导出</h3>
                  <div className="button-row">
                    <button type="button" disabled={busy || !currentProjectId} onClick={() => void exportCurrentProject("json")}>导出 JSON</button>
                    <button className="secondary" type="button" disabled={busy || !currentProjectId} onClick={() => void exportCurrentProject("md")}>导出 Markdown</button>
                  </div>
                  <label className="settings-toggle">
                    <span><strong>包含研究板图片</strong><small>勾选后仅复制当前项目研究板实际使用的图片，并在导出文档中写入相对路径。</small></span>
                    <input type="checkbox" checked={exportWithImages} onChange={(event) => setExportWithImages(event.target.checked)} />
                  </label>
                  <h3>数据库备份</h3>
                  <button type="button" disabled={busy} onClick={() => void onManualBackup()}>创建手动备份</button>
                  {backupMessage ? <div className="notice is-success">{backupMessage}</div> : null}
                  <p className="muted">恢复前会自动保存当前数据库，并要求两次确认。</p>
                  <div className="backup-list">
                    {backups.map((backup) => (
                      <article key={`${backup.kind}-${backup.name}`}>
                        <div><strong>{backup.name}</strong><small>{backup.kind} · {(backup.sizeBytes / 1024).toFixed(1)} KB</small></div>
                        <button className="secondary" type="button" disabled={busy} onClick={() => void restoreSelectedBackup(backup)}>恢复</button>
                      </article>
                    ))}
                    {!backups.length ? <span className="muted">暂无可恢复备份</span> : null}
                  </div>
                </>
              ) : null}
              {operationMessage ? <div className="notice is-success">{operationMessage}</div> : null}
            </div>
          ) : !selection ? (
            <div className="inspector-content level-overview">
              <span className="eyebrow">Current level overview</span>
              <h2>{{ home: "工作区首页", structure: currentProject?.name ?? "项目结构", evidence: activeModule?.name ?? "模块证据板", graph: "项目融合图谱", notes: "独立笔记", paper: focusedPaperTitle || "论文工作台", board: "空间研究板" }[workspaceMode]}</h2>
              <dl>
                <dt>当前项目</dt><dd>{currentProject?.name ?? "未选择"}</dd>
                <dt>模块</dt><dd>{modules.length}</dd>
                <dt>文献</dt><dd>{currentProject?.paperCount ?? 0}</dd>
                <dt>标题语言</dt><dd>{titleLanguage === "chinese" ? "中文译名（缺省回退英文）" : "英文"}</dd>
              </dl>
              {workspaceMode !== "home" && currentProject?.status !== "archived" ? (
                <div className="overview-actions">
                  <button type="button" onClick={() => openPaperImport()}>添加文献</button>
                </div>
              ) : null}
              <button className="secondary full-width" type="button" onClick={() => createStandaloneNoteForLayer(workspaceMode === "paper" ? focusedPaperNode ?? undefined : undefined)}>在当前层新建独立笔记</button>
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
          ) : selectedKnowledge ? (
            <div className="inspector-content">
              <span className="eyebrow">Promoted knowledge</span>
              <h2>{selectedKnowledge.label}</h2>
              <p>该节点来自文献关键条目。编辑或撤销提升请打开所属文献详情。</p>
              <button
                type="button"
                disabled={!selectedKnowledge.parentRefId}
                onClick={() => selectedKnowledge.parentRefId && openPaperWorkbench(selectedKnowledge.parentRefId, "knowledge")}
              >
                打开所属论文工作台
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
                  setGraph(saved);
                }}>
                  {[1,2,3,4,5].map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
              <label className="inspector-field">
                <span>阅读等级</span>
                <select value={selectedPaper.readingLevel ?? 0} onChange={async (event) => {
                  if (!currentProjectId) return;
                  const saved = await libraryApi.updateVisualAttributes(currentProjectId, selectedPaper.refId, selectedPaper.importance ?? 3, Number(event.target.value));
                  setGraph(saved);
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
                        setGraph(saved);
                      }}
                    />
                    <span>{module.name}</span>
                  </label>
                )) : <span className="muted">当前项目没有模块</span>}
              </fieldset>
              <button type="button" onClick={() => openPaperWorkbench(selectedPaper.refId)}>
                打开论文工作台
              </button>
              <button className="secondary full-width" type="button" disabled={busy} onClick={() => void refreshPaper(selectedPaper.refId)}>
                刷新 Zotero 元数据
              </button>
              {selectedPaper.sourceState === "missing" ? (
                <p className="notice is-error">Zotero 源条目缺失，本地研究数据未删除。请在论文工作台的来源栏目中人工重新绑定。</p>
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
                setWorkspaceMode("structure");
                setActiveModuleId(null);
                setActivePaperId(null);
                setSelection(null);
                void persistPreferences({ workspaceMode: "structure" });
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
        <span>{zoteroConnected ? "Zotero 已连接" : "Zotero 离线"} · 插件{pluginBridgeInfo?.connected ? "已连接" : "未连接"}</span>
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
          onOpenLibrary={() => openPaperImport("library")}
          onClose={() => {
            setSearchOpen(false);
            setSelectedCollection(null);
          }}
          onImported={async (paper: ImportedPaper) => {
            await refreshProjects(currentProject.id);
            await refreshCurrentWorkspace();
            openPaperWorkbench(paper.paperId, "overview", currentProject.id);
          }}
        />
      ) : null}

      {localSearchOpen ? (
        <LocalSearchDialog
          preferAddToCurrentProject={localSearchMode === "add"}
          currentProjectId={currentProjectId}
          currentPaperId={selectedPaper?.refId ?? activePaperId}
          projects={projects}
          modules={modules}
          onOpenZotero={localSearchMode === "add" ? () => openPaperImport("zotero") : undefined}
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
            }
            if (!result.paperId) return;
            if (result.entityType === "paper" && (result.inCurrentProject || targetProjectId)) {
              openPaperWorkbench(result.paperId, "overview", targetProjectId ?? currentProjectId);
              return;
            }
            const tab: DetailTab = result.entityType === "knowledge_entry"
              ? "knowledge"
              : result.entityType === "relation"
                ? "relations"
                : result.entityType === "note" || result.entityType === "zotero_note"
                  ? "notes"
                  : "overview";
            openPaperWorkbench(result.paperId, tab, targetProjectId ?? currentProjectId, result.entityId);
          }}
        />
      ) : null}
    </main>
  );
}
