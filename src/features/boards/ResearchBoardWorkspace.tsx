import { open } from "@tauri-apps/plugin-dialog";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { LocalReferenceTargetType, StandaloneNoteTarget } from "../../types/knowledge";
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
import { boardApi } from "./boardApi";

interface ResearchBoardWorkspaceProps {
  projectId: string;
  projectName: string;
  moduleId: string | null;
  modules: Array<{ id: string; name: string }>;
  availableTargets: StandaloneNoteTarget[];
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

export function ResearchBoardWorkspace({ projectId, projectName, moduleId, modules, availableTargets, onOpenReference, onNavigateUp }: ResearchBoardWorkspaceProps) {
  const [summaries, setSummaries] = useState<ResearchBoardSummary[]>([]);
  const [board, setBoard] = useState<ResearchBoard | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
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
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const assetUrlsRef = useRef(new Map<string, string>());
  const panDragRef = useRef<{ pointerId: number; startX: number; startY: number; panX: number; panY: number } | null>(null);
  const itemDragRef = useRef<{ pointerId: number; id: string; startX: number; startY: number; x: number; y: number; moved: boolean } | null>(null);
  const resizeRef = useRef<{ pointerId: number; id: string; startX: number; startY: number; width: number; height: number } | null>(null);
  const lastPointerWorldRef = useRef<{ x: number; y: number } | null>(null);

  const showBoard = useCallback((loadedBoard: ResearchBoard) => {
    setBoard(loadedBoard);
    setPan({ x: loadedBoard.panX, y: loadedBoard.panY });
    setZoom(loadedBoard.zoom);
    setBoardNameDraft(loadedBoard.name);
    setBoardDescriptionDraft(loadedBoard.description);
    setBoardModuleIdDraft(loadedBoard.moduleId);
    setSelectedItemId(null);
    setConnectSourceId(null);
    setBoardSettingsOpen(true);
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
    setStatus("保存视野中…");
    const timer = window.setTimeout(() => {
      void boardApi.saveViewport(board.id, pan.x, pan.y, zoom)
        .then(() => setStatus("研究板已保存"))
        .catch((reason) => setError(toErrorMessage(reason)));
    }, 450);
    return () => window.clearTimeout(timer);
  }, [board?.id, pan.x, pan.y, zoom]);

  const selectedItem = useMemo(() => board?.items.find((item) => item.id === selectedItemId) ?? null, [board, selectedItemId]);
  const boardModuleName = board?.moduleId ? modules.find((module) => module.id === board.moduleId)?.name ?? "模块已移除" : "整个项目";
  const targetResults = useMemo(() => {
    const query = pickerQuery.trim().toLocaleLowerCase();
    return availableTargets.filter((target) => targetItemType(target) && (!query || `${target.label} ${target.groupLabel}`.toLocaleLowerCase().includes(query))).slice(0, 100);
  }, [availableTargets, pickerQuery]);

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
    const center = worldCenter();
    try {
      await appendItem({
        boardId: board.id, itemType, refId: target.targetRefId, assetId: null,
        title: target.label, bodyMd: target.groupLabel, x: center.x, y: center.y,
        width: itemType === "paper" ? 300 : 270, height: itemType === "paper" ? 158 : 142,
      });
      setPickerOpen(false);
      setError("");
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const addText = async () => {
    if (!board) return;
    const center = worldCenter();
    try {
      await appendItem({ boardId: board.id, itemType: "text", refId: null, assetId: null, title: "临时想法", bodyMd: "双击或在右侧编辑", x: center.x, y: center.y, width: 260, height: 140 });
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
    await addPastedText(text);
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
      setStatus("内容已附加到文献卡");
      setError("");
    } catch (reason) { setError(toErrorMessage(reason)); }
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

  const removeItemSource = async (sourceId: string) => {
    if (!board || !window.confirm("从研究板移除此内容引用？论文工作台中的原内容不会被删除。")) return;
    try {
      await boardApi.deleteSource(sourceId);
      const updated = await boardApi.getBoard(board.id);
      setBoard(updated);
      if (!updated.items.some((item) => item.id === selectedItemId)) {
        setSelectedItemId(null);
        setBoardSettingsOpen(true);
      }
      await reloadSummaryCounts();
    } catch (reason) { setError(toErrorMessage(reason)); }
  };

  const selectOrConnect = async (item: ResearchBoardItem) => {
    if (!connectSourceId) {
      setSelectedItemId(item.id);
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
    if (!board?.items.length) { setPan({ x: 30, y: 30 }); setZoom(1); return; }
    const rect = viewportRef.current?.getBoundingClientRect();
    const minX = Math.min(...board.items.map((item) => item.x));
    const minY = Math.min(...board.items.map((item) => item.y));
    const maxX = Math.max(...board.items.map((item) => item.x + item.width));
    const maxY = Math.max(...board.items.map((item) => item.y + item.height));
    const nextZoom = Math.max(.2, Math.min(1.25, Math.min(((rect?.width ?? 900) - 80) / Math.max(1, maxX - minX), ((rect?.height ?? 650) - 80) / Math.max(1, maxY - minY))));
    setZoom(nextZoom);
    setPan({ x: 40 - minX * nextZoom, y: 40 - minY * nextZoom });
  };

  const edgeLines = useMemo(() => {
    if (!board) return [];
    const items = new Map(board.items.map((item) => [item.id, item]));
    return board.edges.flatMap((edge) => {
      const source = items.get(edge.sourceItemId);
      const target = items.get(edge.targetItemId);
      return source && target ? [{ edge, x1: source.x + source.width / 2, y1: source.y + source.height / 2, x2: target.x + target.width / 2, y2: target.y + target.height / 2 }] : [];
    });
  }, [board]);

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
      <button className={boardSettingsOpen || !selectedItem ? "is-active" : "secondary"} type="button" onClick={() => { setBoardSettingsOpen(true); setSelectedItemId(null); setInspectorCollapsed(false); }}>研究板设置</button>
      <button className="secondary" type="button" onClick={() => { setNewName("新研究板"); setNewModuleId(moduleId); setCreateOpen(true); }}>+ 新研究板</button>
      <button type="button" onClick={() => setPickerOpen((current) => !current)}>放入研究对象</button>
      <button className="secondary" type="button" onClick={() => void addText()}>+ 文本</button>
      <button className="secondary" type="button" onClick={() => void chooseImage()}>+ 图片</button>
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
      <button className="secondary" type="button" onClick={() => setZoom((current) => Math.max(.2, current - .12))}>−</button><span>{Math.round(zoom * 100)}%</span><button className="secondary" type="button" onClick={() => setZoom((current) => Math.min(3, current + .12))}>+</button>
      <button className="secondary" type="button" onClick={fitBoard}>适应内容</button>
      <button className={inspectorCollapsed ? "secondary" : "is-active"} type="button" aria-pressed={!inspectorCollapsed} onClick={() => setInspectorCollapsed((current) => !current)}>侧栏</button>
      <small>{status}</small>
      {pickerOpen ? <div className="board-object-picker"><input autoFocus type="search" value={pickerQuery} placeholder="搜索当前项目文献、笔记或关键条目" onChange={(event) => setPickerQuery(event.target.value)} /><div>{targetResults.map((target) => <button type="button" key={`${target.targetType}:${target.targetRefId}`} onClick={() => void addTarget(target)}><small>{target.groupLabel}</small><strong>{target.label}</strong></button>)}</div></div> : null}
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
        onKeyDown={(event) => {
          if (isEditingTarget(event.target)) return;
          if (event.key === "Escape") {
            event.preventDefault();
            if (pickerOpen) { setPickerOpen(false); return; }
            if (connectSourceId) { setConnectSourceId(null); return; }
            if (selectedItemId) {
              setSelectedItemId(null);
              setBoardSettingsOpen(true);
              return;
            }
            onNavigateUp?.();
            return;
          }
          if ((event.key === "Delete" || event.key === "Backspace") && selectedItemId) {
            event.preventDefault();
            void deleteSelectedItem();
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
          setBoardSettingsOpen(true);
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
            {edgeLines.map(({ edge, x1, y1, x2, y2 }) => <g key={edge.id} className={`is-${edge.relationType}`}><line x1={x1} y1={y1} x2={x2} y2={y2} markerEnd="url(#board-arrow)" /><text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 7}>{edge.label || RELATION_LABELS[edge.relationType]}</text></g>)}
          </svg>
          {board.items.map((item) => <article
            className={`research-board-item is-${item.itemType}${selectedItemId === item.id ? " is-selected" : ""}${connectSourceId === item.id ? " is-connect-source" : ""}${item.referenceMissing ? " is-reference-missing" : ""}`}
            key={item.id}
            style={{ left: item.x, top: item.y, width: item.width, height: item.height, zIndex: item.zIndex }}
            onDoubleClick={() => { const type = targetReferenceType(item); if (type && item.refId && !item.referenceMissing) onOpenReference(type, item.refId); }}
            onPointerDown={(event) => {
              if (event.button !== 0 || (event.target as HTMLElement).closest("button, input, textarea, .board-resize-handle")) return;
              event.stopPropagation();
              viewportRef.current?.focus();
              void selectOrConnect(item);
              itemDragRef.current = { pointerId: event.pointerId, id: item.id, startX: event.clientX, startY: event.clientY, x: item.x, y: item.y, moved: false };
              event.currentTarget.setPointerCapture?.(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = itemDragRef.current;
              if (!drag || drag.pointerId !== event.pointerId || drag.id !== item.id) return;
              const x = drag.x + (event.clientX - drag.startX) / zoom;
              const y = drag.y + (event.clientY - drag.startY) / zoom;
              drag.moved = drag.moved || Math.abs(x - drag.x) + Math.abs(y - drag.y) > 2;
              setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === item.id ? { ...candidate, x, y } : candidate) } : current);
            }}
            onPointerUp={(event) => {
              const drag = itemDragRef.current;
              if (!drag || drag.pointerId !== event.pointerId || drag.id !== item.id) return;
              itemDragRef.current = null;
              const latest = board.items.find((candidate) => candidate.id === item.id);
              if (drag.moved && latest) void saveItem(latest);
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
                <div className="board-item-meta"><small>{ITEM_TYPE_LABELS[item.itemType]}{item.sources.some((source) => source.isFrozen) ? " · 快照" : ""}{item.referenceMissing ? " · 来源失效" : ""}</small>{item.sources.length ? <span>{item.sources.length} 条内容</span> : null}</div>
                <strong title={item.referenceTitle || item.title || "未命名"}>{item.referenceTitle || item.title || "未命名"}</strong>
              </header>
              {item.sources.length ? <div className="board-item-sources">{item.sources.map((source) => <section className={source.isMissing ? "is-missing" : ""} key={source.id}><span>{source.sourceType === "knowledge" ? "关键条目" : "论文笔记"}{source.isFrozen ? " · 快照" : " · 跟随来源"}{source.isMissing ? " · 来源失效" : ""}</span><strong>{source.title || "未命名内容"}</strong><p>{source.bodyMd || "暂无正文"}</p></section>)}</div> : <p>{item.referenceBodyMd || item.bodyMd || (item.itemType === "section" ? "拖入卡片到此分区" : item.referenceMissing ? "原始对象已删除；卡片保留以便诊断。" : "双击打开来源")}</p>}
            </>}
            {item.itemType !== "section" ? <span className="board-resize-handle" onPointerDown={(event) => { event.stopPropagation(); resizeRef.current = { pointerId: event.pointerId, id: item.id, startX: event.clientX, startY: event.clientY, width: item.width, height: item.height }; event.currentTarget.setPointerCapture?.(event.pointerId); }} onPointerMove={(event) => { const resize = resizeRef.current; if (!resize || resize.pointerId !== event.pointerId || resize.id !== item.id) return; const width = Math.max(120, resize.width + (event.clientX - resize.startX) / zoom); const height = Math.max(80, resize.height + (event.clientY - resize.startY) / zoom); setBoard((current) => current ? { ...current, items: current.items.map((candidate) => candidate.id === item.id ? { ...candidate, width, height } : candidate) } : current); }} onPointerUp={(event) => { if (resizeRef.current?.pointerId !== event.pointerId) return; resizeRef.current = null; const latest = board.items.find((candidate) => candidate.id === item.id); if (latest) void saveItem(latest); }} /> : null}
          </article>)}
        </div>
        {draggingImages ? <div className="board-drop-overlay"><strong>放入研究图片</strong><span>松开鼠标即可保存到当前研究板</span></div> : null}
        <div className="board-paste-hint">Ctrl+V 粘贴文字或图片 · 也可拖入图片 · Esc 返回 · Delete 移除</div>
      </div>
      <aside className="research-board-inspector" aria-hidden={inspectorCollapsed}>
        {selectedItem && !boardSettingsOpen ? <>
          <span className="eyebrow">Selected board item</span><h2>{selectedItem.title || "未命名条目"}</h2>
          <label>标题<input value={selectedItem.title} onChange={(event) => setBoard((current) => current ? { ...current, items: current.items.map((item) => item.id === selectedItem.id ? { ...item, title: event.target.value } : item) } : current)} /></label>
          <label>内容<textarea value={selectedItem.bodyMd} onChange={(event) => setBoard((current) => current ? { ...current, items: current.items.map((item) => item.id === selectedItem.id ? { ...item, bodyMd: event.target.value } : item) } : current)} /></label>
          {selectedItem.referenceMissing ? <div className="notice is-error">原始对象已删除或不再可用。研究板卡片仍保留；你可以移除卡片，原始快照文字不会被静默改写。</div> : null}
          <dl><dt>类型</dt><dd>{selectedItem.itemType}</dd><dt>位置</dt><dd>{Math.round(selectedItem.x)}, {Math.round(selectedItem.y)}</dd><dt>尺寸</dt><dd>{Math.round(selectedItem.width)} × {Math.round(selectedItem.height)}</dd></dl>
          <button type="button" onClick={() => void saveItem(selectedItem)}>保存条目</button>
          {selectedItem.refId && targetReferenceType(selectedItem) && !selectedItem.referenceMissing ? <button className="secondary" type="button" onClick={() => onOpenReference(targetReferenceType(selectedItem)!, selectedItem.refId!)}>打开来源</button> : null}
          {selectedItem.itemType === "paper" ? <section className="board-source-picker">
            <h3>文献内容</h3>
            <p>选择已写好的结论、条目或论文笔记附加到这张文献卡。</p>
            <div>{sourceOptions.map((option) => {
              const attached = board.items.some((item) => item.sources.some((source) => source.sourceType === option.sourceType && source.sourceId === option.sourceId));
              return <button className="secondary" type="button" disabled={attached} key={`${option.sourceType}:${option.sourceId}`} onClick={() => void deliverOptionToPaper(option)}><span>{option.kindLabel}</span><strong>{option.title}</strong><p>{option.bodyMd || "暂无正文"}</p><small>{attached ? "已在研究板中" : "附加"}</small></button>;
            })}</div>
            {!sourceOptions.length ? <small>该文献尚未写入关键条目或论文笔记。</small> : null}
          </section> : null}
          {selectedItem.sources.length ? <section className="board-attached-sources">
            <h3>已投递内容</h3>
            {selectedItem.sources.map((source) => <article className={source.isMissing ? "is-missing" : ""} key={source.id}>
              <div><span>{source.sourceType === "knowledge" ? "关键条目" : "论文笔记"}</span><strong>{source.title}</strong><small>{source.isMissing ? "来源已删除，可保留当前快照或移除引用" : source.isFrozen ? "冻结快照" : "跟随来源"}</small></div>
              <div>{!source.isMissing ? <button className="secondary" type="button" onClick={() => void toggleSourceSnapshot(source.id, !source.isFrozen)}>{source.isFrozen ? "恢复跟随" : "冻结快照"}</button> : null}<button className="danger" type="button" onClick={() => void removeItemSource(source.id)}>移除</button></div>
            </article>)}
          </section> : null}
          <button className="danger" type="button" onClick={() => void deleteSelectedItem()}>从研究板移除</button>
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
