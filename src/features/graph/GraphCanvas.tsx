import { useEffect, useRef, useState } from "react";

import cytoscape from "cytoscape";

import type {
  GraphNode,
  GraphView,
  NodePositionInput,
  ProjectGraph,
} from "../../types/workspace";
import { graphElements, nearestPaperTarget, type MotionLevel, type TitleLanguage } from "./graphModel";

interface GraphCanvasProps {
  graph: ProjectGraph;
  levelKey: string;
  hasSavedView: boolean;
  titleLanguage: TitleLanguage;
  motionLevel: MotionLevel;
  selectedRefId: string | null;
  onSelect: (node: GraphNode) => void;
  onClearSelection: () => void;
  onActivateNode: (node: GraphNode) => void;
  onTitleLanguageChange: (language: TitleLanguage) => void;
  onMotionLevelChange: (level: MotionLevel) => void;
  onAddZoteroPaper: () => void;
  onAddFromLibrary: () => void;
  onCreateStandaloneNote: (target?: GraphNode) => void;
  onOpenStandaloneNote: (noteId: string) => void;
  canAddPaper: boolean;
  onSavePosition: (position: NodePositionInput) => Promise<ProjectGraph>;
  onSavePositions: (positions: NodePositionInput[]) => Promise<ProjectGraph>;
  onSaveView: (view: GraphView) => Promise<ProjectGraph>;
  onAutoArrange: () => Promise<ProjectGraph>;
  onRemovePaper: (paperId: string) => Promise<void>;
  onOpenDetails: (paperId: string) => void;
  onCreateRelation: (paperId: string) => void;
  onCreateRelationBetween: (sourcePaperId: string, targetPaperId: string) => void;
  onOpenPdf: (paperId: string) => Promise<void>;
  onRefreshPaper: (paperId: string) => Promise<void>;
  onSetHidden: (node: GraphNode, hidden: boolean) => Promise<void>;
}

type ContextMenuState =
  | { kind: "node"; node: GraphNode; x: number; y: number }
  | { kind: "canvas"; x: number; y: number };

function cytoscapeStyle(motionLevel: MotionLevel): cytoscape.StylesheetJson {
  const transitionDuration = motionLevel === "off" ? 0 : motionLevel === "subtle" ? 100 : 150;
  const dataNumber = (field: string) => `data(${field})` as unknown as number;
  return [
  {
    selector: "node",
    style: {
      label: "data(displayLabel)",
      "text-opacity": 0,
      color: "#d5dadd",
      "font-family": "Segoe UI, Microsoft YaHei UI, sans-serif",
      "font-size": 10,
      "text-wrap": "wrap",
      "text-max-width": "150px",
      "text-valign": "top",
      "text-halign": "center",
      "text-margin-y": -10,
      "background-color": "data(color)",
      "background-opacity": dataNumber("nodeOpacity"),
      "border-color": "#69737a",
      "border-width": 1,
      width: "data(nodeSize)",
      height: "data(nodeSize)",
      "overlay-opacity": 0,
      "overlay-shape": "round-rectangle",
      "underlay-color": "data(color)",
      "underlay-opacity": dataNumber("glowOpacity"),
      "underlay-padding": 10,
      "underlay-shape": "ellipse",
      "transition-property": "width height background-color background-opacity border-color border-width underlay-opacity underlay-padding opacity",
      "transition-duration": transitionDuration,
      "transition-timing-function": "ease-out",
    },
  },
  {
    selector: 'node[nodeType = "project"]',
    style: {
      shape: "round-rectangle",
      "background-color": "#203026",
      "border-color": "#80a28a",
      "font-size": 13,
      "font-weight": 600,
    },
  },
  {
    selector: 'node[nodeType = "module"]',
    style: {
      shape: "ellipse",
      "background-color": "#a98ad7",
      "background-opacity": dataNumber("nodeOpacity"),
      "border-color": "#d7c1ef",
      "border-width": 3,
      "border-style": "double",
    },
  },
  {
    selector: 'node[nodeType = "project"][universe = 1]',
    style: {
      shape: "ellipse",
      "background-color": "#24352a",
      "border-color": "#92b59b",
      "border-width": 3,
      "overlay-shape": "ellipse",
      "underlay-shape": "ellipse",
      "text-max-width": "118px",
      "font-size": 12,
    },
  },
  {
    selector: 'node[nodeType = "paper"]',
    style: {
      shape: "ellipse",
      "background-color": "#75c8a0",
      "border-color": "#b6e3ca",
      "border-width": dataNumber("borderWidth"),
      "font-size": 9,
      "text-max-width": "148px",
    },
  },
  {
    selector: 'node[nodeType = "knowledge"]',
    style: {
      shape: "round-tag",
      "background-color": "#594f39",
      "background-opacity": 0.72,
      "border-color": "#b7a46c",
      "border-width": 1,
      "font-size": 8,
      "text-max-width": "104px",
    },
  },
  {
    selector: 'node[nodeType = "standalone_note"]',
    style: {
      shape: "ellipse",
      "background-color": "#e0ad62",
      "background-opacity": dataNumber("nodeOpacity"),
      "border-color": "#f0d09c",
      "border-width": 1.5,
      "font-size": 9,
      "text-max-width": "148px",
    },
  },
  {
    selector: 'node[nodeType = "external_paper"]',
    style: {
      shape: "ellipse",
      "background-color": "#25282b",
      "border-color": "#9c8769",
      "border-width": 2,
      "border-style": "dashed",
      "font-size": 8,
      "text-max-width": "96px",
    },
  },
  {
    selector: 'node[nodeType = "paper"][hasPdf = 1]',
    style: { "background-color": "#243029" },
  },
  {
    selector: 'node[nodeType = "paper"][sourceMissing = 1]',
    style: { "border-color": "#d48d84", "border-style": "dashed", opacity: 0.72 },
  },
  {
    selector: "node.is-hovered",
    style: {
      width: "data(hoverWidth)",
      height: "data(hoverHeight)",
      "background-opacity": 1,
      "border-color": "#d5efdc",
      "underlay-color": "#8fd5a8",
      "underlay-opacity": 0.14,
      "underlay-padding": 11,
      "z-index": 20,
      "text-opacity": 1,
    },
  },
  {
    selector: 'node[nodeType = "project"][universe = 1].is-hovered',
    style: {
      "background-color": "#2a4334",
      "border-color": "#b9e4c6",
      "border-width": 4,
      "underlay-color": "#77d39a",
      "underlay-opacity": 0.2,
      "underlay-padding": 16,
    },
  },
  {
    selector: "node:selected",
    style: {
      "underlay-color": "#91d2a7",
      "underlay-opacity": 0.18,
      "underlay-padding": 10,
      "border-color": "#c4e0cb",
      "text-opacity": 1,
    },
  },
  { selector: "node.is-label-visible", style: { "text-opacity": 1 } },
  {
    selector: 'node[nodeType = "project"][universe = 1]:selected',
    style: {
      "background-color": "#294033",
      "border-color": "#c6ebd0",
      "border-width": 4,
      "underlay-opacity": 0.22,
      "underlay-padding": 14,
    },
  },
  {
    selector: "node:active",
    style: { "underlay-opacity": 0.24, "underlay-padding": 8 },
  },
  {
    selector: "edge",
    style: {
      width: 1,
      "line-color": "#627068",
      "line-style": "dashed",
      opacity: 0.58,
      "curve-style": "bezier",
      "target-arrow-shape": "none",
      "transition-property": "width line-color opacity",
      "transition-duration": transitionDuration,
      "transition-timing-function": "ease-out",
    },
  },
  {
    selector: "edge.is-pointer-edge",
    style: { width: 2.4, "line-color": "#a9ceb5", opacity: 0.96, "z-index": 12 },
  },
  {
    selector: 'edge[edgeType = "note_link"]',
    style: {
      width: 1.6,
      label: "data(displayLabel)",
      color: "#c9b6d7",
      "font-size": 8,
      "line-color": "#a88abd",
      "line-style": "solid",
      "target-arrow-shape": "diamond",
      "target-arrow-color": "#a88abd",
      "arrow-scale": 0.72,
      opacity: 0.84,
    },
  },
  {
    selector: 'edge[edgeType = "relation"]',
    style: {
      width: 1.8,
      label: "data(displayLabel)",
      color: "#adb6bb",
      "font-size": 8,
      "text-background-color": "#15191b",
      "text-background-opacity": 0.9,
      "text-background-padding": "3px",
      "line-color": "#8da397",
      "line-style": "solid",
      "target-arrow-shape": "triangle",
      "target-arrow-color": "#8da397",
      "arrow-scale": 0.7,
      opacity: 0.86,
    },
  },
  { selector: 'edge[relationClass = "citation"]', style: { "line-color": "#7f9eb0", "target-arrow-color": "#7f9eb0" } },
  { selector: 'edge[relationClass = "project"]', style: { "line-color": "#ad9368", "target-arrow-color": "#ad9368" } },
  { selector: 'edge[relationType = "similar_to"], edge[relationType = "compares_with"]', style: { "target-arrow-shape": "none" } },
  ];
}

export function GraphCanvas(props: GraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const graphRef = useRef(props.graph);
  const callbacksRef = useRef(props);
  const suppressViewSaveRef = useRef(false);
  const viewTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ id: string; at: number } | null>(null);
  const relationDragSourceRef = useRef<string | null>(null);
  const relationDragOriginalRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const connectionModeRef = useRef(false);
  const lastLevelKeyRef = useRef("");
  const transitionTimerRef = useRef<number | null>(null);
  const [pdfOnly, setPdfOnly] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [undoPositions, setUndoPositions] = useState<NodePositionInput[] | null>(null);
  const [connectionMode, setConnectionMode] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [renderedZoom, setRenderedZoom] = useState(props.graph.view.zoom);
  const [transitioning, setTransitioning] = useState(false);

  graphRef.current = props.graph;
  callbacksRef.current = props;
  connectionModeRef.current = connectionMode;

  useEffect(() => {
    if (!containerRef.current) {
      return;
    }
    const cy = cytoscape({
      container: containerRef.current,
      elements: graphElements(graphRef.current, callbacksRef.current.titleLanguage, callbacksRef.current.motionLevel),
      style: cytoscapeStyle(callbacksRef.current.motionLevel),
      layout: { name: "preset", fit: false },
      zoom: graphRef.current.view.zoom,
      pan: {
        x: graphRef.current.view.viewportX,
        y: graphRef.current.view.viewportY,
      },
      minZoom: 0.2,
      maxZoom: 3,
      wheelSensitivity: 0.34,
      boxSelectionEnabled: true,
      selectionType: "single",
      autoungrabify: false,
      autounselectify: false,
    });
    cyRef.current = cy;

    cy.on("tap", "node", (event) => {
      const id = event.target.id();
      const node = graphRef.current.nodes.find((candidate) => candidate.refId === id);
      if (!node) return;
      callbacksRef.current.onSelect(node);
      const now = performance.now();
      const previousTap = lastTapRef.current;
      if (previousTap && previousTap.id === id && now - previousTap.at < 320) {
        callbacksRef.current.onActivateNode(node);
      }
      lastTapRef.current = { id, at: now };
      setContextMenu(null);
    });
    cy.on("mouseover", "node", (event) => {
      event.target.addClass("is-hovered");
      event.target.connectedEdges().addClass("is-pointer-edge");
    });
    cy.on("mouseout", "node", (event) => {
      event.target.removeClass("is-hovered");
      event.target.connectedEdges().removeClass("is-pointer-edge");
    });
    cy.on("tap", (event) => {
      if (event.target === cy) {
        cy.$(":selected").unselect();
        callbacksRef.current.onClearSelection();
        setContextMenu(null);
      }
    });
    cy.on("dragfree", "node", (event) => {
      const id = event.target.id();
      const relationOrigin = relationDragOriginalRef.current;
      if (connectionModeRef.current && relationOrigin && relationOrigin.id === id) {
        event.target.position({ x: relationOrigin.x, y: relationOrigin.y });
        relationDragOriginalRef.current = null;
        return;
      }
      const node = graphRef.current.nodes.find((candidate) => candidate.refId === id);
      if (!node || node.pinned || node.nodeType === "external_paper") return;
      const position = event.target.position();
      void callbacksRef.current.onSavePosition({
        nodeType: node.nodeType,
        refId: node.refId,
        x: position.x,
        y: position.y,
      });
    });
    cy.on("grab", "node", (event) => {
      if (!connectionModeRef.current || event.target.data("nodeType") !== "paper") return;
      relationDragSourceRef.current = event.target.id();
      relationDragOriginalRef.current = {
        id: event.target.id(),
        x: event.target.position("x"),
        y: event.target.position("y"),
      };
    });
    cy.on("free", "node", (event) => {
      const sourceId = relationDragSourceRef.current;
      relationDragSourceRef.current = null;
      if (!connectionModeRef.current || !sourceId) return;
      const position = event.target.position();
      const nearestId = nearestPaperTarget(
        sourceId,
        position,
        cy.nodes('[nodeType = "paper"]').toArray().map((candidate) => ({
          id: candidate.id(),
          x: candidate.position("x"),
          y: candidate.position("y"),
        })),
      );
      if (nearestId) {
        callbacksRef.current.onCreateRelationBetween(sourceId, nearestId);
        setConnectionMode(false);
      }
      window.setTimeout(() => { relationDragOriginalRef.current = null; }, 0);
    });
    cy.on("cxttap", "node", (event) => {
      const id = event.target.id();
      const node = graphRef.current.nodes.find((candidate) => candidate.refId === id);
      if (!node) return;
      callbacksRef.current.onSelect(node);
      setContextMenu({
        kind: "node",
        node,
        x: event.renderedPosition.x,
        y: event.renderedPosition.y,
      });
    });
    cy.on("cxttap", (event) => {
      if (event.target !== cy) return;
      cy.$(":selected").unselect();
      callbacksRef.current.onClearSelection();
      setContextMenu({
        kind: "canvas",
        x: event.renderedPosition.x,
        y: event.renderedPosition.y,
      });
    });
    const scheduleViewSave = () => {
      if (suppressViewSaveRef.current) return;
      if (viewTimerRef.current !== null) window.clearTimeout(viewTimerRef.current);
      viewTimerRef.current = window.setTimeout(() => {
        const active = cyRef.current;
        if (!active) return;
        const pan = active.pan();
        void callbacksRef.current.onSaveView({
          ...graphRef.current.view,
          viewportX: pan.x,
          viewportY: pan.y,
          zoom: active.zoom(),
        });
      }, 280);
    };
    const updateZoomLabels = () => {
      setRenderedZoom(cy.zoom());
      const compact = cy.zoom() < 0.58;
      cy.nodes('[nodeType = "paper"]').forEach((node) => {
        node.data("displayLabel", node.data(compact ? "compactLabel" : "fullLabel"));
      });
    };
    updateZoomLabels();
    cy.on("zoom", updateZoomLabels);
    cy.on("pan zoom", scheduleViewSave);

    const observer = new ResizeObserver(() => cy.resize());
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      if (viewTimerRef.current !== null) window.clearTimeout(viewTimerRef.current);
      if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
      cy.elements().stop();
      cy.destroy();
      cyRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    suppressViewSaveRef.current = true;
    const levelChanged = lastLevelKeyRef.current !== props.levelKey;
    lastLevelKeyRef.current = props.levelKey;
    cy.style(cytoscapeStyle(props.motionLevel));
    cy.batch(() => {
      cy.elements().remove();
      cy.add(graphElements(props.graph, props.titleLanguage, props.motionLevel));
      cy.zoom(props.graph.view.zoom);
      cy.pan({ x: props.graph.view.viewportX, y: props.graph.view.viewportY });
      const compact = props.graph.view.zoom < 0.58;
      cy.nodes('[nodeType = "paper"]').forEach((node) => {
        node.data("displayLabel", node.data(compact ? "compactLabel" : "fullLabel"));
      });
    });
    if (levelChanged) {
      const visible = cy.elements().filter((element) => element.visible());
      const shouldFit = !props.hasSavedView && visible.length > 0;
      if (shouldFit) {
        cy.fit(visible, 72);
        cy.panBy({ x: 0, y: 54 });
      }
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches || props.motionLevel === "off";
      const saveFittedView = () => {
        const pan = cy.pan();
        void callbacksRef.current.onSaveView({
          ...graphRef.current.view,
          viewportX: pan.x,
          viewportY: pan.y,
          zoom: cy.zoom(),
        });
      };
      if (!reducedMotion) {
        setTransitioning(true);
        const targets = new Map(cy.nodes().map((node) => [node.id(), { ...node.position() }]));
        const center = cy.extent();
        const centerPoint = { x: (center.x1 + center.x2) / 2, y: (center.y1 + center.y2) / 2 };
        const collapseFactor = props.motionLevel === "subtle" ? 0.93 : 0.86;
        const nodeDuration = props.motionLevel === "subtle" ? 210 : 360;
        const edgeDuration = props.motionLevel === "subtle" ? 250 : 440;
        const transitionDuration = props.motionLevel === "subtle" ? 270 : 460;
        cy.nodes().forEach((node) => {
          const target = targets.get(node.id());
          if (!target) return;
          node.stop();
          node.style("opacity", 0);
          node.position({
            x: centerPoint.x + (target.x - centerPoint.x) * collapseFactor,
            y: centerPoint.y + (target.y - centerPoint.y) * collapseFactor,
          });
        });
        cy.edges().style("opacity", 0);
        window.requestAnimationFrame(() => {
          if (cy.destroyed()) return;
          cy.nodes().forEach((node) => {
            const target = targets.get(node.id());
            if (target) node.animate(
              { position: target, style: { opacity: 1 } },
              { duration: nodeDuration, easing: "ease-out-cubic", complete: () => node.removeStyle("opacity") },
            );
          });
          cy.edges().animate(
            { style: { opacity: 0.72 } },
            { duration: edgeDuration, easing: "ease-out-cubic", complete: () => cy.edges().removeStyle("opacity") },
          );
        });
        if (transitionTimerRef.current !== null) window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = window.setTimeout(() => {
          setTransitioning(false);
          if (shouldFit) saveFittedView();
          transitionTimerRef.current = null;
        }, transitionDuration);
      } else {
        if (shouldFit) saveFittedView();
      }
    }
    window.requestAnimationFrame(() => {
      suppressViewSaveRef.current = false;
    });
  }, [props.graph, props.hasSavedView, props.levelKey, props.motionLevel, props.titleLanguage]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().style("display", "element");
    if (pdfOnly) {
      cy.nodes().forEach((node) => {
        if (node.data("nodeType") === "paper" && node.data("hasPdf") !== 1) {
          node.style("display", "none");
          node.connectedEdges().style("display", "none");
        }
      });
    }
    if (!showHidden) {
      cy.nodes().forEach((node) => {
        if (node.data("hidden") === 1) {
          node.style("display", "none");
          node.connectedEdges().style("display", "none");
        }
      });
    }
    if (!props.graph.view.showMembershipEdges) cy.edges('[edgeType = "membership"]').style("display", "none");
  }, [pdfOnly, showHidden, props.graph]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.$(":selected").unselect();
    if (!props.selectedRefId) return;
    const node = cy.getElementById(props.selectedRefId);
    if (!node.length) return;
    node.select();
  }, [props.selectedRefId, props.graph]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().toggleClass("is-label-visible", showLabels);
  }, [props.graph, showLabels]);

  const autoArrange = async () => {
    setUndoPositions(
      props.graph.nodes
        .filter((node) => node.nodeType !== "project")
        .map((node) => ({ nodeType: node.nodeType, refId: node.refId, x: node.x, y: node.y })),
    );
    await props.onAutoArrange();
  };

  const undoArrange = async () => {
    if (!undoPositions) return;
    await props.onSavePositions(undoPositions);
    setUndoPositions(null);
  };

  const setViewport = async (patch: Partial<GraphView>) => {
    await props.onSaveView({ ...props.graph.view, ...patch });
  };

  const centerVisible = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const visible = cy.elements().filter((element) => element.visible());
    if (!visible.length) return;
    cy.fit(visible, 56);
    cy.panBy({ x: 0, y: 54 });
    const pan = cy.pan();
    void props.onSaveView({
      ...props.graph.view,
      viewportX: pan.x,
      viewportY: pan.y,
      zoom: cy.zoom(),
    });
  };

  const adjustZoom = (delta: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    const zoom = Math.min(3, Math.max(0.2, cy.zoom() + delta));
    if (props.motionLevel === "off") cy.zoom(zoom);
    else cy.animate({ zoom }, { duration: props.motionLevel === "subtle" ? 90 : 130, easing: "ease-out-cubic" });
  };

  return (
    <section className={`graph-stage motion-${props.motionLevel}${transitioning ? " is-transitioning" : ""}`} aria-label="项目文献图谱">
      <div className="graph-transition-sheen" aria-hidden="true" />
      <div className="graph-controls">
        <button type="button" title="缩小" onClick={() => adjustZoom(-0.14)}>−</button>
        <span>{Math.round(renderedZoom * 100)}%</span>
        <button type="button" title="放大" onClick={() => adjustZoom(0.14)}>+</button>
        <button type="button" onClick={centerVisible}>居中</button>
        <button type="button" className={showLabels ? "is-active" : ""} onClick={() => setShowLabels((current) => !current)}>名称：{showLabels ? "开" : "关"}</button>
        <details className="graph-more">
          <summary>更多</summary>
          <div className="graph-more-panel">
            <div className="graph-more-actions">
              <button type="button" onClick={() => void autoArrange()}>一次性整理</button>
              <button type="button" disabled={!undoPositions} onClick={() => void undoArrange()}>撤销整理</button>
              <button
                type="button"
                className={connectionMode ? "is-active" : ""}
                title="开启后，将一个文献节点拖到另一个文献节点附近"
                onClick={() => setConnectionMode((current) => !current)}
              >
                {connectionMode ? "连线模式：拖动文献" : "拖线创建关系"}
              </button>
            </div>
            <label className="graph-filter">
              <span>仅显示 PDF 文献</span>
              <input type="checkbox" checked={pdfOnly} onChange={(event) => setPdfOnly(event.target.checked)} />
            </label>
            <label className="graph-filter title-language-filter">
              <span>标题语言</span>
              <select value={props.titleLanguage} onChange={(event) => props.onTitleLanguageChange(event.target.value as TitleLanguage)}>
                <option value="english">英文</option>
                <option value="chinese">中文译名</option>
              </select>
            </label>
            <label className="graph-filter title-language-filter">
              <span>动效级别</span>
              <select value={props.motionLevel} onChange={(event) => props.onMotionLevelChange(event.target.value as MotionLevel)}>
                <option value="off">关闭</option>
                <option value="subtle">轻微</option>
                <option value="full">完整</option>
              </select>
            </label>
            <label className="graph-filter"><span>显示隐藏节点</span><input type="checkbox" checked={showHidden} onChange={(event) => setShowHidden(event.target.checked)} /></label>
            <label className="graph-filter">
              <span>显示成员边</span>
              <input type="checkbox" checked={props.graph.view.showMembershipEdges} onChange={(event) => void setViewport({ showMembershipEdges: event.target.checked })} />
            </label>
            <label className="graph-filter">
              <span>显示关系标签</span>
              <input type="checkbox" checked={props.graph.view.showRelationLabels} onChange={(event) => void setViewport({ showRelationLabels: event.target.checked })} />
            </label>
          </div>
        </details>
      </div>
      <div
        className="cytoscape-viewport"
        ref={containerRef}
        tabIndex={0}
        onKeyDown={(event) => {
          const cy = cyRef.current;
          const selected = cy?.nodes(":selected").filter('[nodeType = "paper"]');
          if (event.key === "Delete" && selected?.length === 1) void props.onRemovePaper(selected.first().id());
          if (event.key.toLowerCase() === "r" && selected?.length === 1) props.onCreateRelation(selected.first().id());
        }}
      />
      {contextMenu ? (
        <div className="graph-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
          {contextMenu.kind === "canvas" ? (
            <>
              <strong>当前层级</strong>
              <button type="button" disabled={!props.canAddPaper} onClick={() => { props.onAddZoteroPaper(); setContextMenu(null); }}>从 Zotero 添加文献</button>
              <button type="button" disabled={!props.canAddPaper} onClick={() => { props.onAddFromLibrary(); setContextMenu(null); }}>从总文献库添加</button>
              <button type="button" onClick={() => { props.onCreateStandaloneNote(); setContextMenu(null); }}>在当前层新建笔记</button>
              <button type="button" onClick={() => { centerVisible(); setContextMenu(null); }}>居中当前层级</button>
            </>
          ) : (
            <>
              <strong>{contextMenu.node.label}</strong>
              {contextMenu.node.nodeType === "project" || contextMenu.node.nodeType === "module" || contextMenu.node.nodeType === "paper" ? (
                <button type="button" onClick={() => { props.onActivateNode(contextMenu.node); setContextMenu(null); }}>进入此层</button>
              ) : null}
              {contextMenu.node.nodeType === "standalone_note" ? (
                <button type="button" onClick={() => { props.onOpenStandaloneNote(contextMenu.node.refId); setContextMenu(null); }}>打开独立笔记</button>
              ) : (
                <button type="button" onClick={() => { props.onCreateStandaloneNote(contextMenu.node); setContextMenu(null); }}>新建关联笔记</button>
              )}
              {contextMenu.node.nodeType === "paper" ? (
                <>
                  <button type="button" onClick={() => { props.onOpenDetails(contextMenu.node.refId); setContextMenu(null); }}>打开论文工作台</button>
                  <button type="button" disabled={!contextMenu.node.hasPdf} onClick={() => void props.onOpenPdf(contextMenu.node.refId)}>打开 PDF</button>
                  <button type="button" onClick={() => setContextMenu(null)}>调整重要度（右侧）</button>
                  <button type="button" onClick={() => setContextMenu(null)}>移动到模块（右侧）</button>
                  <button type="button" onClick={() => void props.onSetHidden(contextMenu.node, !contextMenu.node.hidden).then(() => setContextMenu(null))}>
                    {contextMenu.node.hidden ? "取消隐藏" : "隐藏节点"}
                  </button>
                  <button type="button" onClick={() => { props.onCreateRelation(contextMenu.node.refId); setContextMenu(null); }}>创建关系</button>
                  <button type="button" onClick={() => void props.onRefreshPaper(contextMenu.node.refId).then(() => setContextMenu(null))}>刷新 Zotero</button>
                  <button className="danger" type="button" onClick={() => void props.onRemovePaper(contextMenu.node.refId)}>从项目移除</button>
                </>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {props.graph.projectId === "__universe__" && props.graph.nodes.length === 0 ? (
        <div className="graph-empty-hint">
          <strong>项目总层还是空的</strong>
          <span>使用顶部“新建项目”建立第一颗项目星体。</span>
        </div>
      ) : props.graph.projectId !== "__universe__" && props.graph.nodes.length === 1 ? (
        <div className="graph-empty-hint">
          <strong>图谱准备就绪</strong>
          <span>创建模块或导入 Zotero 文献后，节点会出现在这里。</span>
        </div>
      ) : null}
    </section>
  );
}
