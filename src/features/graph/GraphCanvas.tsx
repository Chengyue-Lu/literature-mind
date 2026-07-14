import { useEffect, useRef, useState } from "react";

import type {
  GraphNode,
  GraphView,
  NodePositionInput,
  ProjectGraph,
} from "../../types/workspace";

interface GraphCanvasProps {
  graph: ProjectGraph;
  selectedRefId: string | null;
  onSelect: (node: GraphNode) => void;
  onSavePosition: (position: NodePositionInput) => Promise<ProjectGraph>;
  onSavePositions: (positions: NodePositionInput[]) => Promise<ProjectGraph>;
  onSaveView: (view: GraphView) => Promise<ProjectGraph>;
  onAutoArrange: () => Promise<ProjectGraph>;
  onRemovePaper: (paperId: string) => Promise<void>;
  onOpenPdf: (paperId: string) => Promise<void>;
}

interface DragState {
  pointerId: number;
  refId: string;
  startClientX: number;
  startClientY: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

const WIDTH = 1000;
const HEIGHT = 700;

export function GraphCanvas({
  graph,
  selectedRefId,
  onSelect,
  onSavePosition,
  onSavePositions,
  onSaveView,
  onAutoArrange,
  onRemovePaper,
  onOpenPdf,
}: GraphCanvasProps) {
  const [displayGraph, setDisplayGraph] = useState(graph);
  const dragRef = useRef<DragState | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [pdfOnly, setPdfOnly] = useState(false);
  const [contextNode, setContextNode] = useState<GraphNode | null>(null);
  const [contextPoint, setContextPoint] = useState({ x: 0, y: 0 });
  const [undoPositions, setUndoPositions] = useState<NodePositionInput[] | null>(null);

  useEffect(() => setDisplayGraph(graph), [graph]);

  const screenPoint = (node: GraphNode) => ({
    x: WIDTH / 2 + displayGraph.view.viewportX + node.x * displayGraph.view.zoom,
    y: HEIGHT / 2 + displayGraph.view.viewportY + node.y * displayGraph.view.zoom,
  });

  const beginDrag = (event: React.PointerEvent<HTMLButtonElement>, node: GraphNode) => {
    if (node.pinned) {
      onSelect(node);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      refId: node.refId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startX: node.x,
      startY: node.y,
      currentX: node.x,
      currentY: node.y,
    };
    onSelect(node);
  };

  const moveDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const x =
      drag.startX +
      (event.clientX - drag.startClientX) / displayGraph.view.zoom;
    const y =
      drag.startY +
      (event.clientY - drag.startClientY) / displayGraph.view.zoom;
    drag.currentX = x;
    drag.currentY = y;
    setDisplayGraph((current) => ({
      ...current,
      nodes: current.nodes.map((node) =>
        node.refId === drag.refId ? { ...node, x, y } : node,
      ),
    }));
  };

  const endDrag = async (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    const node = displayGraph.nodes.find((candidate) => candidate.refId === drag.refId);
    if (!node) {
      return;
    }
    const saved = await onSavePosition({
      nodeType: node.nodeType,
      refId: node.refId,
      x: drag.currentX,
      y: drag.currentY,
    });
    setDisplayGraph(saved);
  };

  const changeView = async (patch: Partial<GraphView>) => {
    const view = { ...displayGraph.view, ...patch };
    setDisplayGraph((current) => ({ ...current, view }));
    const saved = await onSaveView(view);
    setDisplayGraph(saved);
  };

  const visibleNodes = displayGraph.nodes.filter(
    (node) => !node.hidden && (!pdfOnly || node.nodeType !== "paper" || node.hasPdf),
  );
  const visibleIds = new Set(visibleNodes.map((node) => node.refId));

  const autoArrange = async () => {
    setUndoPositions(
      displayGraph.nodes
        .filter((node) => node.nodeType !== "project")
        .map((node) => ({ nodeType: node.nodeType, refId: node.refId, x: node.x, y: node.y })),
    );
    setDisplayGraph(await onAutoArrange());
  };

  const undoArrange = async () => {
    if (!undoPositions) {
      return;
    }
    setDisplayGraph(await onSavePositions(undoPositions));
    setUndoPositions(null);
  };

  return (
    <section className="graph-stage" aria-label="项目图谱">
      <div className="graph-controls">
        <button
          type="button"
          title="缩小"
          onClick={() =>
            void changeView({ zoom: Math.max(0.2, displayGraph.view.zoom - 0.1) })
          }
        >
          −
        </button>
        <span>{Math.round(displayGraph.view.zoom * 100)}%</span>
        <button
          type="button"
          title="放大"
          onClick={() =>
            void changeView({ zoom: Math.min(3, displayGraph.view.zoom + 0.1) })
          }
        >
          +
        </button>
        <button
          type="button"
          title="居中"
          onClick={() => void changeView({ viewportX: 0, viewportY: 0, zoom: 1 })}
        >
          居中
        </button>
        <button type="button" onClick={() => void autoArrange()}>一次性整理</button>
        <button type="button" disabled={!undoPositions} onClick={() => void undoArrange()}>撤销整理</button>
        <label className="graph-filter">
          <input type="checkbox" checked={pdfOnly} onChange={(event) => setPdfOnly(event.target.checked)} />
          仅 PDF
        </label>
      </div>

      <div className="graph-viewport" ref={viewportRef} onClick={() => setContextNode(null)}>
        {displayGraph.view.showMembershipEdges ? (
          <svg className="graph-edges" viewBox={"0 0 " + WIDTH + " " + HEIGHT}>
            {displayGraph.edges.map((edge) => {
                const sourceNode = displayGraph.nodes.find((node) => node.refId === edge.sourceRefId);
                const targetNode = displayGraph.nodes.find((node) => node.refId === edge.targetRefId);
                if (!sourceNode || !targetNode || !visibleIds.has(sourceNode.refId) || !visibleIds.has(targetNode.refId)) {
                  return null;
                }
                const source = screenPoint(sourceNode);
                const target = screenPoint(targetNode);
                return (
                  <line
                    key={edge.id}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                  />
                );
              })}
          </svg>
        ) : null}

        {visibleNodes.map((node) => {
          const point = screenPoint(node);
          const className =
            "graph-node " +
            (node.nodeType === "project" ? "is-project " : node.nodeType === "module" ? "is-module " : "is-paper ") +
            (node.importance ? `importance-${node.importance} ` : "") +
            (node.readingLevel ? `reading-${node.readingLevel} ` : "") +
            (selectedRefId === node.refId ? "is-selected" : "");
          return (
            <button
              className={className}
              type="button"
              key={node.nodeType + ":" + node.refId}
              style={{ left: point.x, top: point.y }}
              onClick={() => onSelect(node)}
              onPointerDown={(event) => beginDrag(event, node)}
              onPointerMove={moveDrag}
              onPointerUp={(event) => void endDrag(event)}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                const rect = viewportRef.current?.getBoundingClientRect();
                setContextPoint({ x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) });
                setContextNode(node);
                onSelect(node);
              }}
            >
              <span>{node.nodeType.toUpperCase()}</span>
              <strong>{node.label}</strong>
              {node.nodeType === "paper" ? (
                <small>{node.hasPdf ? "PDF " : ""}{node.inMultipleProjects ? "MULTI " : ""}L{node.readingLevel ?? 0}</small>
              ) : null}
            </button>
          );
        })}

        {displayGraph.nodes.length === 1 ? (
          <div className="graph-empty-hint">
            <strong>图谱准备就绪</strong>
            <span>从左侧创建研究模块，它们会以静态节点出现。</span>
          </div>
        ) : null}

        {contextNode ? (
          <div className="graph-context-menu" style={{ left: contextPoint.x, top: contextPoint.y }} onClick={(event) => event.stopPropagation()}>
            <strong>{contextNode.label}</strong>
            {contextNode.nodeType === "paper" ? (
              <>
                <button type="button" disabled={!contextNode.hasPdf} onClick={() => void onOpenPdf(contextNode.refId)}>打开 PDF</button>
                <button type="button" disabled>创建关系（Phase 6）</button>
                <button type="button" disabled>刷新 Zotero（Phase 8）</button>
                <button className="danger" type="button" onClick={() => void onRemovePaper(contextNode.refId)}>从项目移除</button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
