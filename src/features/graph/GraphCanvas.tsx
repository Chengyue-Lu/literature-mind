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
  onSaveView: (view: GraphView) => Promise<ProjectGraph>;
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
  onSaveView,
}: GraphCanvasProps) {
  const [displayGraph, setDisplayGraph] = useState(graph);
  const dragRef = useRef<DragState | null>(null);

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
      </div>

      <div className="graph-viewport">
        {displayGraph.view.showMembershipEdges ? (
          <svg className="graph-edges" viewBox={"0 0 " + WIDTH + " " + HEIGHT}>
            {displayGraph.nodes
              .filter((node) => node.parentRefId)
              .map((node) => {
                const parent = displayGraph.nodes.find(
                  (candidate) => candidate.refId === node.parentRefId,
                );
                if (!parent) {
                  return null;
                }
                const source = screenPoint(parent);
                const target = screenPoint(node);
                return (
                  <line
                    key={node.refId}
                    x1={source.x}
                    y1={source.y}
                    x2={target.x}
                    y2={target.y}
                  />
                );
              })}
          </svg>
        ) : null}

        {displayGraph.nodes.map((node) => {
          const point = screenPoint(node);
          const className =
            "graph-node " +
            (node.nodeType === "project" ? "is-project " : "is-module ") +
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
            >
              <span>{node.nodeType === "project" ? "PROJECT" : "MODULE"}</span>
              <strong>{node.label}</strong>
            </button>
          );
        })}

        {displayGraph.nodes.length === 1 ? (
          <div className="graph-empty-hint">
            <strong>图谱准备就绪</strong>
            <span>从左侧创建研究模块，它们会以静态节点出现。</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}
