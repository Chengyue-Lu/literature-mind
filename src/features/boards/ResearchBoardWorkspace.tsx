import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { KnowledgeEntryType, LocalReferenceTargetType, StandaloneNoteTarget } from "../../types/knowledge";
import type {
  ResearchAsset,
  ResearchBoard,
  ResearchBoardItem,
  ResearchBoardRelationType,
  ResearchBoardSourceOption,
  ResearchBoardSummary,
  ResearchBoardTemplate,
} from "../../types/board";
import { toErrorMessage } from "../zotero/probeApi";
import { knowledgeApi } from "../knowledge/knowledgeApi";
import { boardApi } from "./boardApi";

interface ResearchBoardWorkspaceProps {
  projectId: string;
  projectName: string;
  moduleId: string | null;
  modules: Array<{ id: string; name: string }>;
  availableTargets: StandaloneNoteTarget[];
  titleLanguage?: "english" | "chinese";
  onTitleLanguageChange?: (language: "english" | "chinese") => void;
  onOpenReference: (targetType: LocalReferenceTargetType, targetRefId: string) => void;
  onNavigateUp?: () => void;
}

const TEMPLATE_LABELS: Record<ResearchBoardTemplate, string> = {
  blank: "空白研究板",
  claim_evidence: "主张—证据",
  literature_compare: "文献比较",
  method_design: "方法与实验设计",
};

const RELATION_LABELS: Record<ResearchBoardRelationType, string> = {
  related: "关联",
  supports: "支持",
  opposes: "反驳",
  source: "来源",
  method: "采用方法",
  custom: "自定义",
};

const ITEM_TYPE_LABELS: Record<ResearchBoardItem["itemType"], string> = {
  paper: "文献",
  note: "独立笔记",
  knowledge: "关键条目",
  image: "图片",
  text: "研究文字",
  section: "分区",
};

const BOARD_WIDTH = 4200;
const BOARD_HEIGHT = 3000;
const SUPPORTED_IMAGE_EXTENSIONS = /\.(png|jpe?g|webp)$/i;
const DOCK_GAP = 12;
const DOCK_TOP_GAP = 16;
const DETACH_THRESHOLD_PX = 42;

const SOURCE_KIND_LABELS: Record<ResearchBoardItem["sources"][number]["sourceKind"], string> = {
  conclusion: "核心结论",
  reference_idea: "参考思想",
  method: "方法",
  data: "数据与证据",
  limitation: "局限与待解决问题",
  question: "研究问题",
  paper_note: "论文笔记",
};

const CONTENT_CREATION_TYPES: Array<{ value: KnowledgeEntryType | "paper_note"; label: string }> = [
  { value: "conclusion", label: "核心结论" },
  { value: "reference_idea", label: "参考思想" },
  { value: "method", label: "方法" },
  { value: "data", label: "数据与证据" },
  { value: "limitation", label: "局限与待解决问题" },
  { value: "question", label: "研究问题" },
  { value: "paper_note", label: "论文笔记" },
];

interface BoardEdgeGeometry {
  path: string;
  labelX: number;
  labelY: number;
}

function boardEdgeGeometry(source: ResearchBoardItem, target: ResearchBoardItem): BoardEdgeGeometry {
  const sourceCenter = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const dx = targetCenter.x - sourceCenter.x;
  const dy = targetCenter.y - sourceCenter.y;
  let start = sourceCenter;
  let end = targetCenter;
  let control1 = sourceCenter;
  let control2 = targetCenter;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const direction = dx >= 0 ? 1 : -1;
    start = { x: sourceCenter.x + direction * source.width / 2, y: sourceCenter.y };
    end = { x: targetCenter.x - direction * target.width / 2, y: targetCenter.y };
    const bend = Math.max(54, Math.abs(end.x - start.x) * .42);
    control1 = { x: start.x + direction * bend, y: start.y };
    control2 = { x: end.x - direction * bend, y: end.y };
  } else {
    const direction = dy >= 0 ? 1 : -1;
    start = { x: sourceCenter.x, y: sourceCenter.y + direction * source.height / 2 };
    end = { x: targetCenter.x, y: targetCenter.y - direction * target.height / 2 };
    const bend = Math.max(54, Math.abs(end.y - start.y) * .42);
    control1 = { x: start.x, y: start.y + direction * bend };
    control2 = { x: end.x, y: end.y - direction * bend };
  }
  return {
    path: `M ${start.x} ${start.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${end.x} ${end.y}`,
    labelX: (start.x + 3 * control1.x + 3 * control2.x + end.x) / 8,
    labelY: (start.y + 3 * control1.y + 3 * control2.y + end.y) / 8,
  };
}

export function layoutDockedBoardItems(items: ResearchBoardItem[]): ResearchBoardItem[] {
  const rendered = items.map((item) => ({ ...item }));
  for (const parent of rendered.filter((item) => item.itemType === "paper")) {
    const children = rendered
      .filter((item) => item.parentItemId === parent.id && item.layoutMode === "docked")
      .sort((a, b) => a.dockOrder - b.dockOrder || a.createdAt.localeCompare(b.createdAt));
    let nextY = parent.y + parent.height + DOCK_TOP_GAP;
    for (const child of children) {
      child.x = parent.x + Math.max(0, (parent.width - child.width) / 2);
      child.y = nextY;
      nextY = child.y + child.height + DOCK_GAP;
    }
  }
  return rendered;
}

function targetItemType(target: StandaloneNoteTarget): "paper" | "note" | "knowledge" | null {
  if (target.targetType === "standalone_note") return "note";
  if (target.targetType === "paper" || target.targetType === "knowledge") return target.targetType;
  return null;
}

function targetReferenceType(item: ResearchBoardItem): LocalReferenceTargetType | null {
  if (item.itemType === "note") return "note";
  if (item.itemType === "paper" || item.itemType === "knowledge") return item.itemType;
  return null;
}

function imageMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  return "image/webp";
}

function isEditingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function isSupportedImage(file: File): boolean {
  return /^image\/(png|jpeg|webp)$/i.test(file.type) || SUPPORTED_IMAGE_EXTENSIONS.test(file.name);
}

export function ResearchBoardWorkspace({ projectId, projectName, moduleId, modules, availableTargets, titleLanguage = "english", onTitleLanguageChange, onOpenReference, onNavigateUp }: ResearchBoardWorkspaceProps) {
  const [summaries, setSummaries] = useState<ResearchBoardSummary[]>([]);
  const [board, setBoard] = useState<ResearchBoard | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("新研究板");
  const [newModuleId, setNewModuleId] = useState<string | null>(moduleId);
  const [newTemplate, setNewTemplate] = useState<ResearchBoardTemplate>("blank");
  const [boardSettingsOpen, setBoardSettingsOpen] = useState(false);
  const [boardNameDraft, setBoardNameDraft] = useState("");
  const [boardDescriptionDraft, setBoardDescriptionDraft] = useState("");
  const [boardModuleIdDraft, setBoardModuleIdDraft] = useState<string | null>(null);
  const [relationType, setRelationType] = useState<ResearchBoardRelationType>("related");
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const [sourceOptions, setSourceOptions] = useState<ResearchBoardSourceOption[]>([]);
  const [status, setStatus] = useState("研究板已保存");
  const [error, setError] = useState("");
  const [draggingImages, setDraggingImages] = useState(false);
  const [imageFailures, setImageFailures] = useState<Record<string, string>>({});
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; itemId: string | null } | null>(null);
  const [contentComposer, setContentComposer] = useState<{ paperItemId: string; kind: KnowledgeEntryType | "paper_note" } | null>(null);
  const [contentTitle, setContentTitle] = useState("");
  const [contentBody, setContentBody] = useState("");
  const [dockPreviewParentId, setDockPreviewParentId] = useState<string | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<ResearchBoard | null>(null);
  const assetUrlsRef = useRef(new Map<string, string>());
  const panDragRef = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number } | null>(null);
  const itemDragRef = useRef<{
    pointerId: number; id: string; startX: number; startY: number; x: number; y: number;
    currentX: number; currentY: number; moved: boolean; startedDocked: boolean; detached: boolean;
  } | null>(null);
  const resizeRef = useRef<{
    pointerId: number; id: string; startX: number; startY: number; width: number; height: number;
    currentWidth: number; currentHeight: number;
  } | null>(null);
  const dockPreviewParentRef = useRef<string | null>(null);
  const lastPointerWorldRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => { boardRef.current = board; }, [board]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".board-context-menu")) setContextMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [contextMenu]);

  const showBoard = useCallback((loadedBoard: ResearchBoard) => {
    setBoard(loadedBoard);
    setPan({ x: loadedBoard.panX, y: loadedBoard.panY });
    setZoom(loadedBoard.zoom);
    setBoardNameDraft(loadedBoard.name);
    setBoardDescriptionDraft(loadedBoard.description);
    setBoardModuleIdDraft(loadedBoard.moduleId);
    setSelectedItemId(null);
    setSelectedEdgeId(null);
    setConnectSourceId(null);
    setBoardSettingsOpen(true);
    setContextMenu(null);
    setContentComposer(null);
  }, []);

  const reloadSummaries = useCallback(async (preferId?: string) => {
    const loaded = await boardApi.listBoards(projectId);
    setSummaries(loaded);
    const nextId = preferId && loaded.some((candidate) => candidate.id === preferId) ? preferId : loaded[0]?.id;
    if (!nextId) {
      setBoard(null);
      setNewModuleId(moduleId);
      setCreateOpen(true);
      return;
    }
    const loadedBoard = await boardApi.getBoard(nextId);
    showBoard(loadedBoard);
  }, [moduleId, projectId, showBoard]);

  useEffect(() => {
    void reloadSummaries().catch((reason) => setError(toErrorMessage(reason)));
  }, [reloadSummaries]);

  useEffect(() => () => {
    for (const url of assetUrlsRef.current.values()) URL.revokeObjectURL(url);
  }, []);

  useEffect(() => {
    if (!board) return;
    const missing = [...new Set(board.items.filter((item) => item.assetId).map((item) => item.assetId as string))]
      .filter((assetId) => !assetUrlsRef.current.has(assetId));
    for (const assetId of missing) {
      void boardApi.getAssetBytes(assetId).then((raw) => {
        const bytes = Uint8Array.from(raw);
        const url = URL.createObjectURL(new Blob([bytes], { type: imageMime(bytes) }));
        assetUrlsRef.current.set(assetId, url);
        setAssetUrls(Object.fromEntries(assetUrlsRef.current));
      }).catch((reason) => setError(toErrorMessage(reason)));
    }
  }, [board]);

  useEffect(() => {
    if (!board) return;
    const timer = window.setTimeout(() => {
      void boardApi.saveViewport(board.id, pan.x, pan.y, zoom)
        .catch((reason) => setError(toErrorMessage(reason)));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [board?.id, pan.x, pan.y, zoom]);

  const displayItems = useMemo(() => layoutDockedBoardItems(board?.items ?? []), [board?.items]);
  const displayItemsById = useMemo(() => new Map(displayItems.map((item) => [item.id, item])), [displayItems]);
  const selectedItem = useMemo(() => board?.items.find((item) => item.id === selectedItemId) ?? null, [board, selectedItemId]);
  const selectedEdge = useMemo(() => board?.edges.find((edge) => edge.id === selectedEdgeId) ?? null, [board, selectedEdgeId]);
  const selectedDisplayItem = selectedItemId ? displayItemsById.get(selectedItemId) ?? null : null;
  const selectedEdgeSource = selectedEdge ? displayItemsById.get(selectedEdge.sourceItemId) ?? null : null;
  const selectedEdgeTarget = selectedEdge ? displayItemsById.get(selectedEdge.targetItemId) ?? null : null;
  const boardModuleName = board?.moduleId ? modules.find((module) => module.id === board.moduleId)?.name ?? "模块已移除" : "整个项目";
  const targetResults = useMemo(() => {
    const query = pickerQuery.trim().toLocaleLowerCase();
    return availableTargets.filter((target) => targetItemType(target) && (!query || `${target.label} ${target.groupLabel}`.toLocaleLowerCase().includes(query))).slice(0, 100);
  }, [availableTargets, pickerQuery]);

  const paperTargetById = useMemo(() => new Map(
    availableTargets.filter((target) => target.targetType === "paper").map((target) => [target.targetRefId, target]),
  ), [availableTargets]);

  useEffect(() => {
    if (selectedItem?.itemType !== "paper" || !selectedItem.refId) {
      setSourceOptions([]);
      return;
    }
    let active = true;
    void boardApi.listSourceOptions(selectedItem.refId)
      .then((options) => { if (active) setSourceOptions(options); })
      .catch((reason) => setError(toErrorMessage(reason)));
    return () => { active = false; };
  }, [selectedItem?.id, selectedItem?.itemType, selectedItem?.refId]);

  const worldCenter = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    return {
      x: Math.max(20, ((rect?.width ?? 800) / 2 - pan.x) / zoom - 140),
      y: Math.max(20, ((rect?.height ?? 600) / 2 - pan.y) / zoom - 80),
    };
  };

  const insertionPoint = () => lastPointerWorldRef.current ?? worldCenter();

  const centerOnItem = (item: ResearchBoardItem) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    setPan({
      x: (rect?.width ?? 900) / 2 - (item.x + item.width / 2) * zoom,
      y: (rect?.height ?? 650) / 2 - (item.y + item.height / 2) * zoom,
    });
  };

  const paperSourceTitle = (item: ResearchBoardItem) => {
    const target = item.refId ? paperTargetById.get(item.refId) : null;
    if (titleLanguage === "chinese" && target?.translatedLabel?.trim()) return target.translatedLabel.trim();
    return item.referenceTitle?.trim() || target?.label.trim() || "未命名文献";
  };

  const customItemTitle = (item: ResearchBoardItem) => {
    const title = item.title.trim();
    return title && title !== item.referenceTitle?.trim() ? title : "";
  };

  const itemHeading = (item: ResearchBoardItem) => item.sources[0]?.title || (item.itemType === "paper"
    ? customItemTitle(item) || paperSourceTitle(item)
    : item.referenceTitle || item.title || "未命名");

  const itemTypeLabel = (item: ResearchBoardItem) => item.sources[0]
    ? SOURCE_KIND_LABELS[item.sources[0].sourceKind]
    : item.resourceKind === "link"
    ? "网页链接"
    : item.resourceKind === "file" ? "本地文件" : ITEM_TYPE_LABELS[item.itemType];

  const pointFromClient = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return insertionPoint();
    return {
      x: Math.max(0, (clientX - rect.left - pan.x) / zoom),
      y: Math.max(0, (clientY - rect.top - pan.y) / zoom),
    };
  };

  const appendItem = async (input: Parameters<typeof boardApi.createItem>[0]) => {
    const item = await boardApi.createItem(input);
    setBoard((current) => current ? { ...current, items: [...current.items, item] } : current);
    setSelectedItemId(item.id);
    setBoardSettingsOpen(false);
    await reloadSummaryCounts();
    return item;
  };

  const reloadSummaryCounts = async () => {
    setSummaries(await boardApi.listBoards(projectId));
  };

  const saveBoardSettings = async () => {
    if (!board) return;
    try {
      setStatus("保存研究板设置中…");
      const saved = await boardApi.updateBoard({
        id: board.id,
        moduleId: boardModuleIdDraft,
        name: boardNameDraft,
        description: boardDescriptionDraft,
      });
      setBoard(saved);
      setBoardNameDraft(saved.name);
      setBoardDescriptionDraft(saved.description);
      setBoardModuleIdDraft(saved.moduleId);
      await reloadSummaryCounts();
      setStatus("研究板设置已保存");
      setError("");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const deleteCurrentBoard = async () => {
    if (!board || !window.confirm(`删除研究板“${board.name}”？\n\n板内排布、文字、分区和连接会被删除；原文献、独立笔记、关键条目及图片原件不会被删除。`)) return;
    try {
      const deletedId = board.id;
      setBoard(null);
      setSelectedItemId(null);
      setConnectSourceId(null);
      await boardApi.deleteBoard(deletedId);
      await reloadSummaries();
      setStatus("研究板已删除");
      setError("");
    } catch (reason) {
      await reloadSummaries(board.id).catch(() => undefined);
      setError(toErrorMessage(reason));
    }
  };

  const addTarget = async (target: StandaloneNoteTarget) => {
    if (!board) return;
    const itemType = targetItemType(target);
    if (!itemType) return;
    const existing = board.items.find((item) => item.itemType === itemType && item.refId === target.targetRefId);
    if (existing) {
      setSelectedItemId(existing.id);
      setBoardSettingsOpen(false);
      setInspectorCollapsed(false);
      setPickerOpen(false);
      setAddMenuOpen(false);
      centerOnItem(existing);
      setStatus("该研究对象已在研究板中，已定位到现有卡片");
      setError("");
      return;
    }
    const center = worldCenter();
    try {
      await appendItem({
        boardId: board.id, itemType, refId: target.targetRefId, assetId: null,
        title: itemType === "paper" ? "" : target.label, bodyMd: target.groupLabel, x: center.x, y: center.y,
        width: itemType === "paper" ? 300 : 270, height: itemType === "paper" ? 158 : 142,
      });
      setPickerOpen(false);
      setAddMenuOpen(false);
      setError("");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addText = async () => {
    if (!board) return;
    const center = worldCenter();
    try {
      await appendItem({ boardId: board.id, itemType: "text", refId: null, assetId: null, title: "临时想法", bodyMd: "双击或在右侧编辑", x: center.x, y: center.y, width: 260, height: 140 });
      setAddMenuOpen(false);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addPastedText = async (text: string) => {
    if (!board || !text.trim()) return;
    const point = insertionPoint();
    const firstLine = text.trim().split(/\r?\n/, 1)[0] ?? "";
    try {
      await appendItem({
        boardId: board.id,
        itemType: "text",
        refId: null,
        assetId: null,
        title: firstLine.slice(0, 48) || "剪贴板文字",
        bodyMd: text.trim(),
        x: point.x,
        y: point.y,
        width: 300,
        height: 170,
      });
      setStatus("已粘贴文字");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addImageAsset = async (asset: ResearchAsset, x?: number, y?: number) => {
    if (!board) return;
    const center = worldCenter();
    const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1.5;
    const width = ratio >= 1.25 ? 380 : ratio < .8 ? 280 : 320;
    const height = Math.max(170, Math.min(420, width / ratio));
    await appendItem({ boardId: board.id, itemType: "image", refId: null, assetId: asset.id, title: asset.originalName || "研究图片", bodyMd: "", x: x ?? center.x, y: y ?? center.y, width, height });
  };

  const importImageFile = async (file: File, x: number, y: number) => {
    if (!isSupportedImage(file)) throw new Error(`不支持图片“${file.name || "未命名文件"}”；请选择 PNG、JPEG 或 WebP。`);
    if (file.size > 20 * 1024 * 1024) throw new Error(`图片“${file.name || "未命名文件"}”超过 20 MB。`);
    const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
    const asset = await boardApi.importAsset(file.name || "clipboard-image", file.type, bytes);
    await addImageAsset(asset, x, y);
  };

  const chooseImage = async () => {
    try {
      const selected = await open({ multiple: false, filters: [{ name: "研究图片", extensions: ["png", "jpg", "jpeg", "webp"] }] });
      const path = typeof selected === "string" ? selected : Array.isArray(selected) ? selected[0] : null;
      if (!path) return;
      await addImageAsset(await boardApi.importAssetFromPath(path));
      setAddMenuOpen(false);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const appendLink = async (raw: string, requestedTitle?: string) => {
    if (!board) return;
    let parsed: URL;
    try {
      parsed = new URL(raw.trim());
      if (!(["http:", "https:"] as string[]).includes(parsed.protocol)) throw new Error("unsupported protocol");
    } catch {
      setError("请输入有效的 http:// 或 https:// 链接");
      return;
    }
    const title = requestedTitle ?? parsed.hostname;
    const center = insertionPoint();
    try {
      await appendItem({
        boardId: board.id, itemType: "text", refId: null, assetId: null,
        resourceKind: "link", resourceUri: parsed.toString(), title: title.trim() || parsed.hostname,
        bodyMd: parsed.toString(), x: center.x, y: center.y, width: 300, height: 138,
      });
      setAddMenuOpen(false);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addLink = async () => {
    const raw = window.prompt("输入网页链接（http:// 或 https://）", "https://");
    if (!raw?.trim()) return;
    let suggested = "网页链接";
    try { suggested = new URL(raw.trim()).hostname || suggested; } catch { /* validation is handled by appendLink */ }
    const title = window.prompt("链接标题", suggested) ?? suggested;
    await appendLink(raw, title);
  };

  const addFileReference = async () => {
    if (!board) return;
    try {
      const selected = await open({ multiple: false });
      const path = typeof selected === "string" ? selected : Array.isArray(selected) ? selected[0] : null;
      if (!path) return;
      const center = insertionPoint();
      const fileName = path.split(/[\\/]/).filter(Boolean).at(-1) || "本地文件";
      await appendItem({
        boardId: board.id, itemType: "text", refId: null, assetId: null,
        resourceKind: "file", resourceUri: path, title: fileName, bodyMd: path,
        x: center.x, y: center.y, width: 300, height: 138,
      });
      setAddMenuOpen(false);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addSection = async () => {
    if (!board) return;
    const center = insertionPoint();
    try {
      await appendItem({
        boardId: board.id, itemType: "section", refId: null, assetId: null,
        title: "研究分区", bodyMd: "", x: center.x, y: center.y, width: 520, height: 340,
      });
      setAddMenuOpen(false);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const pasteClipboard = async (event: React.ClipboardEvent<HTMLElement>) => {
    if (!board) return;
    const file = [...event.clipboardData.items].find((item) => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (file) {
      event.preventDefault();
      try {
        const point = insertionPoint();
        await importImageFile(file, point.x, point.y);
        setStatus("已粘贴图片");
        setError("");
      } catch (reason) { setError(toErrorMessage(reason)); }
      return;
    }
    const text = event.clipboardData.getData("text/plain");
    if (!text.trim()) return;
    event.preventDefault();
    if (/^https?:\/\/\S+$/i.test(text.trim())) await appendLink(text.trim());
    else await addPastedText(text);
  };

  const dropImages = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDraggingImages(false);
    if (!board) return;
    const files = [...event.dataTransfer.files].filter(isSupportedImage);
    if (!files.length) {
      setError("这里只接收 PNG、JPEG 或 WebP 图片。");
      return;
    }
    const point = pointFromClient(event.clientX, event.clientY);
    try {
      for (const [index, file] of files.slice(0, 12).entries()) {
        await importImageFile(file, point.x + index * 24, point.y + index * 24);
      }
      setStatus(files.length > 1 ? `已放入 ${Math.min(files.length, 12)} 张图片` : "已放入图片");
      setError(files.length > 12 ? "一次最多放入 12 张图片，其余文件未处理。" : "");
    } catch (reason) {
      setError(toErrorMessage(reason));
    }
  };

  const saveItem = async (item: ResearchBoardItem) => {
    try {
      const saved = await boardApi.updateItem(item);
      setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === saved.id ? saved : candidate) } : current);
      setStatus("研究板已保存");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const deleteSelectedItem = async () => {
    if (!selectedItem || !board) return;
    if (!window.confirm("从当前研究板移除此条目？原文献、笔记、关键条目或图片资产不会被删除。")) return;
    try {
      await boardApi.deleteItem(selectedItem.id);
      setBoard({
        ...board,
        items: board.items.filter((item) => item.id !== selectedItem.id),
        edges: board.edges.filter((edge) => edge.sourceItemId !== selectedItem.id && edge.targetItemId !== selectedItem.id),
      });
      setSelectedItemId(null);
      setBoardSettingsOpen(true);
      await reloadSummaryCounts();
      setStatus("已从研究板移除条目");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const deliverOptionToPaper = async (option: ResearchBoardSourceOption) => {
    if (!board || selectedItem?.itemType !== "paper" || !selectedItem.refId) return;
    try {
      const updated = await boardApi.deliverSource({
        boardId: board.id,
        paperId: selectedItem.refId,
        sourceType: option.sourceType,
        sourceId: option.sourceId,
        targetItemId: selectedItem.id,
        x: selectedItem.x,
        y: selectedItem.y,
      });
      setBoard(updated);
      const created = updated.items.find((item) => item.sources.some((source) => source.sourceId === option.sourceId));
      if (created) setSelectedItemId(created.id);
      setStatus("内容卡已挂载到文献下方");
      setError("");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const deleteSelectedEdge = async () => {
    if (!selectedEdge || !board) return;
    if (!window.confirm("删除这条连接？两端卡片不会被删除。")) return;
    try {
      await boardApi.deleteEdge(selectedEdge.id);
      setBoard({ ...board, edges: board.edges.filter((edge) => edge.id !== selectedEdge.id) });
      setSelectedEdgeId(null);
      setBoardSettingsOpen(true);
      setStatus("连接已删除");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const openContentComposer = (paperItemId: string, kind: KnowledgeEntryType | "paper_note") => {
    setContentComposer({ paperItemId, kind });
    setContentTitle(SOURCE_KIND_LABELS[kind]);
    setContentBody("");
    setContextMenu(null);
  };

  const createChildContent = async () => {
    if (!board || !contentComposer || !contentBody.trim()) return;
    const paper = board.items.find((item) => item.id === contentComposer.paperItemId && item.itemType === "paper");
    if (!paper?.refId) return;
    try {
      setStatus("创建论文条目中…");
      const source = contentComposer.kind === "paper_note"
        ? await knowledgeApi.createNote(paper.refId, null, contentTitle.trim() || "论文笔记", contentBody.trim())
        : await knowledgeApi.createEntry(paper.refId, contentComposer.kind, contentTitle.trim(), contentBody.trim());
      const updated = await boardApi.deliverSource({
        boardId: board.id,
        paperId: paper.refId,
        sourceType: contentComposer.kind === "paper_note" ? "paper_note" : "knowledge",
        sourceId: source.id,
        targetItemId: paper.id,
        x: paper.x,
        y: paper.y + paper.height + DOCK_TOP_GAP,
      });
      setBoard(updated);
      const created = updated.items.find((item) => item.sources.some((candidate) => candidate.sourceId === source.id));
      setSelectedItemId(created?.id ?? paper.id);
      setBoardSettingsOpen(false);
      setContentComposer(null);
      setContentTitle("");
      setContentBody("");
      setStatus("条目已同步到论文并挂载到研究板");
      setError("");
      await reloadSummaryCounts();
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const setContentLayout = async (item: ResearchBoardItem, layoutMode: "free" | "docked") => {
    if (!board || !item.parentItemId) return;
    const shown = displayItemsById.get(item.id) ?? item;
    const dockOrder = layoutMode === "docked"
      ? Math.max(-1, ...board.items.filter((candidate) => candidate.parentItemId === item.parentItemId && candidate.layoutMode === "docked" && candidate.id !== item.id).map((candidate) => candidate.dockOrder)) + 1
      : item.dockOrder;
    const updated = { ...item, x: shown.x, y: shown.y, layoutMode, dockOrder };
    setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === item.id ? updated : candidate) } : current);
    setContextMenu(null);
    await saveItem(updated);
    setStatus(layoutMode === "docked" ? "内容卡已重新挂载" : "内容卡已切换为自由排布");
  };

  const dockZoneContains = (item: ResearchBoardItem, x: number, y: number) => {
    if (!item.parentItemId) return false;
    const parent = displayItemsById.get(item.parentItemId);
    if (!parent) return false;
    const siblings = displayItems.filter((candidate) => candidate.parentItemId === parent.id && candidate.layoutMode === "docked");
    const bottom = Math.max(parent.y + parent.height, ...siblings.map((candidate) => candidate.y + candidate.height));
    const centerX = x + item.width / 2;
    const centerY = y + Math.min(item.height / 2, 54);
    return centerX >= parent.x - 64
      && centerX <= parent.x + parent.width + 64
      && centerY >= parent.y + parent.height - 18
      && centerY <= bottom + 96;
  };

  const toggleSourceSnapshot = async (sourceId: string, isFrozen: boolean) => {
    if (!board) return;
    try {
      const saved = await boardApi.freezeSource(sourceId, isFrozen);
      setBoard({
        ...board,
        items: board.items.map((item) => ({
          ...item,
          sources: item.sources.map((source) => source.id === saved.id ? saved : source),
        })),
      });
      setStatus(isFrozen ? "内容已冻结为快照" : "内容已恢复跟随来源");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const patchSource = (sourceId: string, patch: Partial<ResearchBoardItem["sources"][number]>) => {
    setBoard((current) => current ? {
      ...current,
      items: current.items.map((item) => ({
        ...item,
        sources: item.sources.map((source) => source.id === sourceId ? {
          ...source,
          ...patch,
          isFrozen: true,
        } : source),
      })),
    } : current);
  };

  const saveSourceDisplay = async (sourceId: string) => {
    const source = board?.items.flatMap((item) => item.sources).find((candidate) => candidate.id === sourceId);
    if (!source) return;
    try {
      const saved = await boardApi.updateSource(source);
      setBoard((current) => current ? {
        ...current,
        items: current.items.map((item) => ({
          ...item,
          sources: item.sources.map((candidate) => candidate.id === saved.id ? saved : candidate),
        })),
      } : current);
      setStatus("研究板展示内容已保存");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const selectOrConnect = async (item: ResearchBoardItem) => {
    if (!connectSourceId) {
      setSelectedItemId(item.id);
      setSelectedEdgeId(null);
      setBoardSettingsOpen(false);
      setInspectorCollapsed(false);
      return;
    }
    if (connectSourceId === item.id || !board) return;
    try {
      const edge = await boardApi.createEdge(board.id, connectSourceId, item.id, relationType, "");
      setBoard((current) => current ? { ...current, edges: [...current.edges, edge] } : current);
      setConnectSourceId(null);
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const fitBoard = () => {
    if (!displayItems.length) { setPan({ x: 30, y: 30 }); setZoom(1); return; }
    const rect = viewportRef.current?.getBoundingClientRect();
    const minX = Math.min(...displayItems.map((item) => item.x));
    const minY = Math.min(...displayItems.map((item) => item.y));
    const maxX = Math.max(...displayItems.map((item) => item.x + item.width));
    const maxY = Math.max(...displayItems.map((item) => item.y + item.height));
    const nextZoom = Math.max(.2, Math.min(1.25, Math.min(((rect?.width ?? 900) - 80) / Math.max(1, maxX - minX), ((rect?.height ?? 650) - 80) / Math.max(1, maxY - minY))));
    setZoom(nextZoom);
    setPan({ x: 40 - minX * nextZoom, y: 40 - minY * nextZoom });
  };

  const edgePaths = useMemo(() => {
    if (!board) return [];
    const items = new Map(displayItems.map((item) => [item.id, item]));
    return board.edges.flatMap((edge) => {
      const source = items.get(edge.sourceItemId);
      const target = items.get(edge.targetItemId);
      return source && target ? [{ edge, geometry: boardEdgeGeometry(source, target) }] : [];
    });
  }, [board, displayItems]);

  const structuralPaths = useMemo(() => displayItems.flatMap((item) => {
    if (!item.parentItemId || item.layoutMode !== "free") return [];
    const parent = displayItemsById.get(item.parentItemId);
    return parent ? [{ item, geometry: boardEdgeGeometry(parent, item) }] : [];
  }), [displayItems, displayItemsById]);
  const contextItem = contextMenu?.itemId ? displayItemsById.get(contextMenu.itemId) ?? null : null;

  if (createOpen || !board) {
    return <section className="research-board-empty">
      <span className="eyebrow">Spatial research board / beta</span><h1>创建空间研究板</h1><p>研究板是主动排布的创作空间，不会改写融合图谱位置或自动生成正式关系。</p>
      {error ? <div className="notice is-error">{error}</div> : null}
      <div className="board-create-scope"><span>保存到项目</span><strong>{projectName}</strong><small>研究板不会跨项目保存</small></div>
      <label>名称<input value={newName} maxLength={120} onChange={(event) => setNewName(event.target.value)} /></label>
      <label>研究范围<select aria-label="新研究板范围" value={newModuleId ?? ""} onChange={(event) => setNewModuleId(event.target.value || null)}><option value="">整个项目</option>{modules.map((module) => <option value={module.id} key={module.id}>模块 · {module.name}</option>)}</select></label>
      <div className="board-template-grid">{(Object.entries(TEMPLATE_LABELS) as [ResearchBoardTemplate, string][]).map(([value, label]) => <button className={newTemplate === value ? "is-active" : ""} type="button" key={value} onClick={() => setNewTemplate(value)}><strong>{label}</strong><span>{value === "blank" ? "完全自由排布" : "预置可删除、可移动的分区"}</span></button>)}</div>
      <div className="button-row"><button type="button" onClick={() => void boardApi.createBoard({ projectId, moduleId: newModuleId, name: newName, description: "", templateType: newTemplate }).then(async (created) => { setCreateOpen(false); await reloadSummaries(created.id); }).catch((reason) => setError(toErrorMessage(reason)))}>创建并进入</button>{summaries.length ? <button className="secondary" type="button" onClick={() => { setCreateOpen(false); void reloadSummaries(summaries[0]?.id); }}>取消</button> : null}</div>
    </section>;
  }

  return <section
    className="research-board-workspace"
    onPaste={(event) => {
      if (isEditingTarget(event.target)) return;
      void pasteClipboard(event);
    }}
  >
    <header className="research-board-toolbar">
      <div><span className="eyebrow">Research board / beta</span><select aria-label="选择研究板" value={board.id} onChange={(event) => void reloadSummaries(event.target.value)}>{summaries.map((summary) => <option value={summary.id} key={summary.id}>{summary.name} · {summary.itemCount}</option>)}</select></div>
      <div className="board-context-badge" title={`项目：${projectName} / 范围：${boardModuleName}`}><span>项目</span><strong>{projectName}</strong><i>／ {boardModuleName}</i></div>
      <button className={boardSettingsOpen || (!selectedItem && !selectedEdge) ? "is-active" : "secondary"} type="button" onClick={() => { setBoardSettingsOpen(true); setSelectedItemId(null); setSelectedEdgeId(null); setInspectorCollapsed(false); }}>研究板设置</button>
      <button className="secondary" type="button" onClick={() => { setNewName("新研究板"); setNewModuleId(moduleId); setCreateOpen(true); }}>+ 新研究板</button>
      <button className={addMenuOpen ? "is-active" : "secondary"} type="button" onClick={() => { setAddMenuOpen((current) => !current); setPickerOpen(false); }}>+ 添加</button>
      <button className={connectSourceId ? "is-active" : "secondary"} type="button" onClick={() => {
        if (connectSourceId) {
          setConnectSourceId(null);
          return;
        }
        if (!selectedItemId) {
          setError("请先选择连接起点，再点击“连接”。");
          return;
        }
        setError("");
        setConnectSourceId(selectedItemId);
      }}>连接{connectSourceId ? "：选择目标" : ""}</button>
      <select aria-label="连接类型" value={relationType} onChange={(event) => setRelationType(event.target.value as ResearchBoardRelationType)}>{(Object.entries(RELATION_LABELS) as [ResearchBoardRelationType, string][]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
      <span className="board-toolbar-spacer" />
      <div className="board-language-toggle" role="group" aria-label="文献标题语言"><button className={titleLanguage === "chinese" ? "is-active" : "secondary"} type="button" onClick={() => onTitleLanguageChange?.("chinese")}>中</button><button className={titleLanguage === "english" ? "is-active" : "secondary"} type="button" onClick={() => onTitleLanguageChange?.("english")}>EN</button></div>
      <button className="secondary" type="button" onClick={() => setZoom((current) => Math.max(.2, current - .12))}>−</button><span>{Math.round(zoom * 100)}%</span><button className="secondary" type="button" onClick={() => setZoom((current) => Math.min(3, current + .12))}>+</button>
      <button className="secondary" type="button" onClick={fitBoard}>适应内容</button>
      <button className={inspectorCollapsed ? "secondary" : "is-active"} type="button" aria-pressed={!inspectorCollapsed} onClick={() => setInspectorCollapsed((current) => !current)}>侧栏</button>
      <small>{status}</small>
      {addMenuOpen ? <div className="board-add-menu" role="menu"><button type="button" onClick={() => { setPickerOpen(true); setAddMenuOpen(false); }}>研究对象<span>文献、笔记、关键条目</span></button><button type="button" onClick={() => void addText()}>文字<span>研究想法或临时段落</span></button><button type="button" onClick={() => void chooseImage()}>图片<span>复制到便携数据目录</span></button><button type="button" onClick={() => void addLink()}>网页链接<span>保存标题和 URL</span></button><button type="button" onClick={() => void addFileReference()}>本地文件<span>引用当前位置，不复制文件</span></button><button type="button" onClick={() => void addSection()}>分区<span>组织一组研究内容</span></button></div> : null}
      {pickerOpen ? <div className="board-object-picker"><input autoFocus type="search" value={pickerQuery} placeholder="搜索当前项目文献、笔记或关键条目" onChange={(event) => setPickerQuery(event.target.value)} /><div>{targetResults.map((target) => <button type="button" key={`${target.targetType}:${target.targetRefId}`} onClick={() => void addTarget(target)}><small>{target.groupLabel}</small><strong>{titleLanguage === "chinese" && target.translatedLabel?.trim() ? target.translatedLabel : target.label}</strong></button>)}</div></div> : null}
    </header>
    {error ? <div className="workspace-error board-workspace-error">{error}</div> : null}
    <div className={`research-board-body${inspectorCollapsed ? " is-inspector-collapsed" : ""}`}>
      <div
        className={`research-board-viewport${draggingImages ? " is-drop-target" : ""}`}
        ref={viewportRef}
        tabIndex={0}
        onDragEnter={(event) => {
          if ([...event.dataTransfer.items].some((item) => item.kind === "file")) setDraggingImages(true);
        }}
        onDragOver={(event) => {
          if (![...event.dataTransfer.items].some((item) => item.kind === "file")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
          setDraggingImages(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraggingImages(false);
        }}
        onDrop={(event) => void dropImages(event)}
        onContextMenu={(event) => {
          const target = event.target as Element;
          if (!(event.target === event.currentTarget || target.classList.contains("research-board-world") || target.classList.contains("research-board-edges"))) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          lastPointerWorldRef.current = pointFromClient(event.clientX, event.clientY);
          setContextMenu({
            x: Math.max(8, Math.min(event.clientX - rect.left, rect.width - 250)),
            y: Math.max(8, Math.min(event.clientY - rect.top, rect.height - 430)),
            itemId: null,
          });
        }}
        onKeyDown={(event) => {
          if (isEditingTarget(event.target)) return;
          if (event.key === "Escape") {
            event.preventDefault();
            if (contextMenu) { setContextMenu(null); return; }
            if (addMenuOpen) { setAddMenuOpen(false); return; }
            if (pickerOpen) { setPickerOpen(false); return; }
            if (connectSourceId) { setConnectSourceId(null); return; }
            if (selectedItemId) {
              setSelectedItemId(null);
              setBoardSettingsOpen(true);
              return;
            }
            if (selectedEdgeId) {
              setSelectedEdgeId(null);
              setBoardSettingsOpen(true);
              return;
            }
            onNavigateUp?.();
            return;
          }
          if ((event.key === "Delete" || event.key === "Backspace") && selectedItemId) {
            event.preventDefault();
            void deleteSelectedItem();
            return;
          }
          if ((event.key === "Delete" || event.key === "Backspace") && selectedEdgeId) {
            event.preventDefault();
            void deleteSelectedEdge();
          }
        }}
        onWheel={(event) => {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          const pointerX = event.clientX - rect.left;
          const pointerY = event.clientY - rect.top;
          const nextZoom = Math.max(.2, Math.min(3, zoom * (event.deltaY > 0 ? .88 : 1.12)));
          const worldX = (pointerX - pan.x) / zoom;
          const worldY = (pointerY - pan.y) / zoom;
          setZoom(nextZoom);
          setPan({ x: pointerX - worldX * nextZoom, y: pointerY - worldY * nextZoom });
        }}
        onPointerDown={(event) => {
          const target = event.target as Element;
          if (event.button !== 0 || !(event.target === event.currentTarget || target.classList.contains("research-board-world") || target.classList.contains("research-board-edges"))) return;
          event.currentTarget.focus();
          setSelectedItemId(null);
          setSelectedEdgeId(null);
          setBoardSettingsOpen(true);
          setAddMenuOpen(false);
          setPickerOpen(false);
          setContextMenu(null);
          panDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, panX: pan.x, panY: pan.y };
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          lastPointerWorldRef.current = {
            x: Math.max(0, (event.clientX - rect.left - pan.x) / zoom),
            y: Math.max(0, (event.clientY - rect.top - pan.y) / zoom),
          };
          const drag = panDragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          setPan({ x: drag.panX + event.clientX - drag.startX, y: drag.panY + event.clientY - drag.startY });
        }}
        onPointerLeave={() => {
          if (!panDragRef.current && !itemDragRef.current && !resizeRef.current) lastPointerWorldRef.current = null;
        }}
        onPointerUp={(event) => { if (panDragRef.current?.pointerId === event.pointerId) panDragRef.current = null; }}
      >
        <div className="research-board-world" style={{ width: BOARD_WIDTH, height: BOARD_HEIGHT, transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg className="research-board-edges" viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}>
            <defs><marker id="board-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" /></marker></defs>
            {structuralPaths.map(({ item, geometry }) => <g key={`parent-${item.id}`} className="is-structural"><path d={geometry.path} /></g>)}
            {edgePaths.map(({ edge, geometry }) => <g
              key={edge.id}
              className={`board-semantic-edge is-${edge.relationType}${selectedEdgeId === edge.id ? " is-selected" : ""}`}
              role="button"
              tabIndex={0}
              aria-label={`连接：${edge.label || RELATION_LABELS[edge.relationType]}`}
              onPointerDown={(event) => {
                event.preventDefault();
                event.stopPropagation();
                viewportRef.current?.focus();
                setSelectedEdgeId(edge.id);
                setSelectedItemId(null);
                setBoardSettingsOpen(false);
                setInspectorCollapsed(false);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setSelectedEdgeId(edge.id);
                setSelectedItemId(null);
                setBoardSettingsOpen(false);
                setInspectorCollapsed(false);
              }}
            ><title>点击选择连接，按 Delete 删除</title><path className="board-edge-hit-area" d={geometry.path} /><path className="board-edge-line" d={geometry.path} markerEnd="url(#board-arrow)" /><text x={geometry.labelX} y={geometry.labelY - 7}>{edge.label || RELATION_LABELS[edge.relationType]}</text></g>)}
          </svg>
          {displayItems.map((item) => <article
            className={`research-board-item is-${item.itemType}${item.sources.length ? ` is-source-card is-source-${item.sources[0]?.sourceKind ?? "paper_note"}` : ""}${item.layoutMode === "docked" ? " is-docked" : ""}${item.resourceKind ? ` is-resource-${item.resourceKind}` : ""}${selectedItemId === item.id ? " is-selected" : ""}${connectSourceId === item.id ? " is-connect-source" : ""}${dockPreviewParentId === item.id ? " is-dock-target" : ""}${item.referenceMissing ? " is-reference-missing" : ""}`}
            key={item.id}
            style={{ left: item.x, top: item.y, width: item.width, height: item.height, zIndex: item.zIndex }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const rect = viewportRef.current?.getBoundingClientRect();
              setSelectedItemId(item.id);
              setBoardSettingsOpen(false);
              setContextMenu({
                x: Math.max(8, Math.min(event.clientX - (rect?.left ?? 0), (rect?.width ?? 800) - 250)),
                y: Math.max(8, Math.min(event.clientY - (rect?.top ?? 0), (rect?.height ?? 600) - 430)),
                itemId: item.id,
              });
            }}
            onDoubleClick={() => {
              if (item.resourceKind && item.resourceUri) {
                void boardApi.openResource(item.resourceKind, item.resourceUri).catch((reason) => setError(toErrorMessage(reason)));
                return;
              }
              const type = targetReferenceType(item);
              if (type && item.refId && !item.referenceMissing) onOpenReference(type, item.refId);
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || (event.target as HTMLElement).closest("button, input, textarea, .board-resize-handle")) return;
              event.stopPropagation();
              viewportRef.current?.focus();
              void selectOrConnect(item);
              setContextMenu(null);
              itemDragRef.current = {
                pointerId: event.pointerId, id: item.id, startX: event.clientX, startY: event.clientY,
                x: item.x, y: item.y, currentX: item.x, currentY: item.y, moved: false,
                startedDocked: item.layoutMode === "docked", detached: false,
              };
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = itemDragRef.current;
              if (!drag || drag.pointerId !== event.pointerId || drag.id !== item.id) return;
              const screenDistance = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
              if (drag.startedDocked && !drag.detached && screenDistance < DETACH_THRESHOLD_PX) return;
              if (drag.startedDocked) drag.detached = true;
              const x = drag.x + (event.clientX - drag.startX) / zoom;
              const y = drag.y + (event.clientY - drag.startY) / zoom;
              drag.currentX = x;
              drag.currentY = y;
              drag.moved = true;
              const latest = boardRef.current?.items.find((candidate) => candidate.id === item.id) ?? item;
              const nextMode = drag.detached ? "free" : latest.layoutMode;
              setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === item.id ? { ...candidate, x, y, layoutMode: nextMode } : candidate) } : current);
              const previewParentId = !drag.startedDocked && latest.parentItemId && dockZoneContains(latest, x, y) ? latest.parentItemId : null;
              dockPreviewParentRef.current = previewParentId;
              setDockPreviewParentId(previewParentId);
            }}
            onPointerUp={(event) => {
              const drag = itemDragRef.current;
              if (!drag || drag.pointerId !== event.pointerId || drag.id !== item.id) return;
              itemDragRef.current = null;
              const latest = boardRef.current?.items.find((candidate) => candidate.id === item.id) ?? item;
              if (!drag.moved) return;
              const shouldDock = !drag.startedDocked && Boolean(dockPreviewParentRef.current && latest.parentItemId === dockPreviewParentRef.current);
              const dockOrder = shouldDock
                ? Math.max(-1, ...(boardRef.current?.items ?? []).filter((candidate) => candidate.parentItemId === latest.parentItemId && candidate.layoutMode === "docked" && candidate.id !== latest.id).map((candidate) => candidate.dockOrder)) + 1
                : latest.dockOrder;
              const saved = { ...latest, x: drag.currentX, y: drag.currentY, layoutMode: shouldDock ? "docked" as const : "free" as const, dockOrder };
              setDockPreviewParentId(null);
              dockPreviewParentRef.current = null;
              setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === saved.id ? saved : candidate) } : current);
              void saveItem(saved);
            }}
          >
            {item.itemType === "image" && item.assetId ? <div className="board-image-frame">
              {assetUrls[item.assetId] && !imageFailures[item.assetId]
                ? <img src={assetUrls[item.assetId]} alt={item.title || "研究图片"} draggable={false} onError={() => {
                  setImageFailures((current) => ({ ...current, [item.assetId!]: "图片无法显示" }));
                  setError(`图片“${item.title || "未命名图片"}”无法显示；原文件仍保存在便携数据目录。`);
                }} />
                : <div className={`board-image-placeholder${imageFailures[item.assetId] ? " is-error" : ""}`}>{imageFailures[item.assetId] || "图片载入中…"}</div>}
              <span title={item.title}>{item.title || "研究图片"}</span>
            </div> : <>
              <header>
                <div className="board-item-meta"><small>{itemTypeLabel(item)}{item.referenceMissing ? " · 来源失效" : ""}</small>{item.sources[0] ? <span>{item.sources[0].isFrozen ? "板内快照" : "跟随论文"}</span> : null}</div>
                <strong title={itemHeading(item)}>{itemHeading(item)}</strong>
                {item.itemType === "paper" && customItemTitle(item) && customItemTitle(item) !== paperSourceTitle(item) ? <span className="board-paper-source-title">{paperSourceTitle(item)}</span> : null}
              </header>
              {item.resourceKind ? <div className="board-resource-content"><span aria-hidden="true">{item.resourceKind === "link" ? "↗" : "▣"}</span><p title={item.resourceUri}>{item.resourceUri}</p><button type="button" onClick={() => void boardApi.openResource(item.resourceKind as "link" | "file", item.resourceUri).catch((reason) => setError(toErrorMessage(reason)))}>打开</button></div>
                : item.sources.length ? <div className="board-source-card-content">{item.sources.map((source) => <p className={source.isMissing ? "is-missing" : ""} key={source.id}>{source.bodyMd || source.title || "暂无展示内容"}</p>)}</div>
                  : <p>{item.referenceBodyMd || item.bodyMd || (item.itemType === "section" ? "拖入卡片到此分区" : item.referenceMissing ? "原始对象已删除；卡片保留以便诊断。" : "双击打开来源")}</p>}
            </>}
            <span className="board-resize-handle" title="拖动调整大小" onPointerDown={(event) => { event.stopPropagation(); resizeRef.current = { pointerId: event.pointerId, id: item.id, startX: event.clientX, startY: event.clientY, width: item.width, height: item.height, currentWidth: item.width, currentHeight: item.height }; event.currentTarget.setPointerCapture?.(event.pointerId); }} onPointerMove={(event) => { const resize = resizeRef.current; if (!resize || resize.pointerId !== event.pointerId || resize.id !== item.id) return; const minWidth = item.itemType === "section" ? 240 : item.itemType === "image" ? 140 : 160; const minHeight = item.itemType === "section" ? 160 : item.itemType === "image" ? 100 : 90; const width = Math.max(minWidth, resize.width + (event.clientX - resize.startX) / zoom); const height = Math.max(minHeight, resize.height + (event.clientY - resize.startY) / zoom); resize.currentWidth = width; resize.currentHeight = height; setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === item.id ? { ...candidate, width, height } : candidate) } : current); }} onPointerUp={(event) => { const resize = resizeRef.current; if (!resize || resize.pointerId !== event.pointerId || resize.id !== item.id) return; resizeRef.current = null; const latest = boardRef.current?.items.find((candidate) => candidate.id === item.id) ?? item; const saved = { ...latest, width: resize.currentWidth, height: resize.currentHeight }; setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === saved.id ? saved : candidate) } : current); void saveItem(saved); }} />
          </article>)}
        </div>
        {draggingImages ? <div className="board-drop-overlay"><strong>放入研究图片</strong><span>松开鼠标即可保存到当前研究板</span></div> : null}
        <div className="board-paste-hint">Ctrl+V 粘贴文字或图片 · 也可拖入图片 · Esc 返回 · Delete 移除</div>
        {contextMenu ? <div className="board-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onPointerDown={(event) => event.stopPropagation()}>
          {contextItem?.itemType === "paper" ? <>
            <strong>新建下属条目</strong>
            <div className="board-context-kinds">{CONTENT_CREATION_TYPES.map((type) => <button type="button" key={type.value} onClick={() => openContentComposer(contextItem.id, type.value)}>{type.label}</button>)}</div>
            <button type="button" onClick={() => { setSelectedItemId(contextItem.id); setBoardSettingsOpen(false); setInspectorCollapsed(false); setContextMenu(null); }}>挂载已有条目</button>
            {contextItem.refId ? <button type="button" onClick={() => { onOpenReference("paper", contextItem.refId!); setContextMenu(null); }}>打开论文工作台</button> : null}
          </> : contextItem?.sources[0] ? <>
            <strong>{itemTypeLabel(contextItem)}</strong>
            {contextItem.layoutMode === "docked"
              ? <button type="button" onClick={() => void setContentLayout(contextItem, "free")}>切换为自由排布</button>
              : <button type="button" onClick={() => void setContentLayout(contextItem, "docked")}>重新挂载到文献下方</button>}
            {contextItem.sources[0].paperId ? <button type="button" onClick={() => { onOpenReference("paper", contextItem.sources[0]!.paperId!); setContextMenu(null); }}>打开来源论文</button> : null}
            <button className="danger" type="button" onClick={() => void deleteSelectedItem()}>仅从研究板移除</button>
          </> : contextItem ? <>
            <strong>{itemTypeLabel(contextItem)}</strong>
            {contextItem.refId && targetReferenceType(contextItem) ? <button type="button" onClick={() => { onOpenReference(targetReferenceType(contextItem)!, contextItem.refId!); setContextMenu(null); }}>打开来源</button> : null}
            <button className="danger" type="button" onClick={() => void deleteSelectedItem()}>从研究板移除</button>
          </> : <>
            <strong>添加到研究板</strong>
            <button type="button" onClick={() => { setContextMenu(null); setPickerOpen(true); }}>研究对象</button>
            <button type="button" onClick={() => { setContextMenu(null); void addText(); }}>文字</button>
            <button type="button" onClick={() => { setContextMenu(null); void chooseImage(); }}>图片</button>
            <button type="button" onClick={() => { setContextMenu(null); void addLink(); }}>网页链接</button>
            <button type="button" onClick={() => { setContextMenu(null); void addFileReference(); }}>本地文件</button>
            <button type="button" onClick={() => { setContextMenu(null); void addSection(); }}>分区</button>
          </>}
        </div> : null}
        {contentComposer ? <div className="board-content-composer-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) setContentComposer(null); }}>
          <form className="board-content-composer" onKeyDown={(event) => { if (event.key === "Escape") { event.preventDefault(); setContentComposer(null); } }} onSubmit={(event) => { event.preventDefault(); void createChildContent(); }}>
            <span>{SOURCE_KIND_LABELS[contentComposer.kind]}</span>
            <h2>新建论文下属内容</h2>
            <label>标题<input autoFocus value={contentTitle} maxLength={120} onChange={(event) => setContentTitle(event.target.value)} /></label>
            <label>内容<textarea value={contentBody} maxLength={100000} placeholder="写入后会同步到论文工作台" onChange={(event) => setContentBody(event.target.value)} /></label>
            <div><button className="secondary" type="button" onClick={() => setContentComposer(null)}>取消</button><button type="submit" disabled={!contentBody.trim()}>创建并挂载</button></div>
          </form>
        </div> : null}
      </div>
      <aside className="research-board-inspector" aria-hidden={inspectorCollapsed}>
        {selectedEdge && !boardSettingsOpen ? <>
          <span className="eyebrow">Board connection</span><h2>{selectedEdge.label || RELATION_LABELS[selectedEdge.relationType]}</h2>
          <section className="board-edge-inspector">
            <dl>
              <dt>起点</dt><dd>{selectedEdgeSource ? itemHeading(selectedEdgeSource) : "已失效"}</dd>
              <dt>终点</dt><dd>{selectedEdgeTarget ? itemHeading(selectedEdgeTarget) : "已失效"}</dd>
              <dt>类型</dt><dd>{RELATION_LABELS[selectedEdge.relationType]}</dd>
            </dl>
            <p>这条连接只属于当前研究板，删除不会影响两端卡片或项目级关系。</p>
            <button className="danger" type="button" onClick={() => void deleteSelectedEdge()}>删除连接</button>
            <small>也可以选中连接后按 Delete。</small>
          </section>
        </> : selectedItem && !boardSettingsOpen ? <>
          <span className="eyebrow">{selectedItem.sources[0] ? itemTypeLabel(selectedItem) : "Board item"}</span><h2>{itemHeading(selectedDisplayItem ?? selectedItem)}</h2>
          {selectedItem.sources[0] ? <section className="board-source-editor">
            {selectedItem.sources.map((source) => <div key={source.id}>
              <div className="board-source-state"><span>{source.isFrozen ? "板内快照" : "跟随论文"}</span>{selectedItem.layoutMode === "docked" ? <i>已挂载</i> : <i>自由排布</i>}</div>
              <label>标题<input value={source.title} onChange={(event) => patchSource(source.id, { title: event.target.value, snapshotTitle: event.target.value })} onBlur={() => void saveSourceDisplay(source.id)} /></label>
              <label>展示内容<textarea value={source.bodyMd} onChange={(event) => patchSource(source.id, { bodyMd: event.target.value, snapshotBodyMd: event.target.value })} onBlur={() => void saveSourceDisplay(source.id)} /></label>
              {source.isMissing ? <div className="notice is-error">来源已删除，当前快照仍会保留。</div> : null}
              <div className="button-row">
                {source.isFrozen && !source.isMissing ? <button className="secondary" type="button" onClick={() => void toggleSourceSnapshot(source.id, false)}>恢复跟随来源</button> : !source.isMissing ? <button className="secondary" type="button" onClick={() => void toggleSourceSnapshot(source.id, true)}>冻结快照</button> : null}
                {source.paperId ? <button className="secondary" type="button" onClick={() => onOpenReference("paper", source.paperId!)}>打开论文</button> : null}
              </div>
            </div>)}
            {selectedItem.parentItemId ? <button className="secondary" type="button" onClick={() => void setContentLayout(selectedItem, selectedItem.layoutMode === "docked" ? "free" : "docked")}>{selectedItem.layoutMode === "docked" ? "切换为自由排布" : "重新挂载"}</button> : null}
            <button className="danger" type="button" onClick={() => void deleteSelectedItem()}>仅从研究板移除</button>
          </section> : <>
            <label>{selectedItem.itemType === "paper" ? "研究板标题（可选）" : "标题"}<input value={selectedItem.itemType === "paper" ? customItemTitle(selectedItem) : selectedItem.title} placeholder={selectedItem.itemType === "paper" ? paperSourceTitle(selectedItem) : undefined} onChange={(event) => setBoard((current) => current ? { ...current, items: current.items.map((item) => item.id === selectedItem.id ? { ...item, title: event.target.value } : item) } : current)} /></label>
            {selectedItem.itemType === "paper" ? <div className="board-paper-name"><span>文献名</span><strong>{paperSourceTitle(selectedItem)}</strong></div> : null}
            {!selectedItem.resourceKind ? <label>内容<textarea value={selectedItem.bodyMd} onChange={(event) => setBoard((current) => current ? { ...current, items: current.items.map((item) => item.id === selectedItem.id ? { ...item, bodyMd: event.target.value } : item) } : current)} /></label> : <div className="board-resource-inspector"><span>{selectedItem.resourceKind === "link" ? "网页地址" : "本地路径"}</span><code>{selectedItem.resourceUri}</code><button className="secondary" type="button" onClick={() => void boardApi.openResource(selectedItem.resourceKind as "link" | "file", selectedItem.resourceUri).catch((reason) => setError(toErrorMessage(reason)))}>打开资源</button></div>}
            {selectedItem.referenceMissing ? <div className="notice is-error">来源已失效，研究板卡片仍会保留。</div> : null}
            <div className="button-row"><button type="button" onClick={() => void saveItem(selectedItem)}>保存</button>{selectedItem.refId && targetReferenceType(selectedItem) && !selectedItem.referenceMissing ? <button className="secondary" type="button" onClick={() => onOpenReference(targetReferenceType(selectedItem)!, selectedItem.refId!)}>打开来源</button> : null}</div>
            {selectedItem.itemType === "paper" ? <section className="board-source-picker">
              <h3>挂载已有内容</h3>
              <div>{sourceOptions.map((option) => {
                const attached = board.items.some((item) => item.sources.some((source) => source.sourceType === option.sourceType && source.sourceId === option.sourceId));
                return <button className="secondary" type="button" disabled={attached} key={`${option.sourceType}:${option.sourceId}`} onClick={() => void deliverOptionToPaper(option)}><span>{option.kindLabel}</span><strong>{option.title}</strong><p>{option.bodyMd || "暂无正文"}</p><small>{attached ? "已挂载" : "挂载"}</small></button>;
              })}</div>
              {!sourceOptions.length ? <small>暂无可挂载内容；右键文献卡可新建。</small> : null}
            </section> : null}
            <button className="danger" type="button" onClick={() => void deleteSelectedItem()}>从研究板移除</button>
          </>}
        </> : <>
          <span className="eyebrow">Research board settings</span><h2>{board.name}</h2>
          <div className="board-ownership-card"><span>所属项目</span><strong>{projectName}</strong><small>研究板只能引用这个项目内的研究对象</small></div>
          <label>研究板名称<input aria-label="研究板名称" value={boardNameDraft} maxLength={120} onChange={(event) => setBoardNameDraft(event.target.value)} /></label>
          <label>说明<textarea aria-label="研究板说明" value={boardDescriptionDraft} maxLength={2000} placeholder="记录这张研究板关注的问题或使用方式" onChange={(event) => setBoardDescriptionDraft(event.target.value)} /></label>
          <label>研究范围<select aria-label="研究板范围" value={boardModuleIdDraft ?? ""} onChange={(event) => setBoardModuleIdDraft(event.target.value || null)}><option value="">整个项目</option>{modules.map((module) => <option value={module.id} key={module.id}>模块 · {module.name}</option>)}</select></label>
          <dl><dt>模板</dt><dd>{TEMPLATE_LABELS[board.templateType]}</dd><dt>条目</dt><dd>{board.items.length}</dd><dt>连接</dt><dd>{board.edges.length}</dd><dt>更新时间</dt><dd>{board.updatedAt.slice(0, 16).replace("T", " ")}</dd></dl>
          <button type="button" onClick={() => void saveBoardSettings()}>保存研究板设置</button>
          <p>板内连接只描述当前研究方向，不会自动提升为项目级正式关系。</p>
          <button className="danger board-delete-button" type="button" onClick={() => void deleteCurrentBoard()}>删除研究板</button>
        </>}
      </aside>
    </div>
  </section>;
}
