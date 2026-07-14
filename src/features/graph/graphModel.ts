import type cytoscape from "cytoscape";

import type { GraphNode, ProjectGraph } from "../../types/workspace";

const MODULE_COLORS: Record<string, string> = {
  sage: "#7ca58a",
  blue: "#789daf",
  amber: "#b69a68",
  violet: "#9c89b0",
  default: "#858c92",
};

export function nodeColor(node: GraphNode): string {
  if (node.sourceState && node.sourceState !== "available") {
    return "#6f5552";
  }
  return MODULE_COLORS[node.colorKeys[0] ?? "default"] ?? "#858c92";
}

export function nearestPaperTarget(
  sourceId: string,
  position: { x: number; y: number },
  candidates: Array<{ id: string; x: number; y: number }>,
  radius = 110,
): string | null {
  let nearestId: string | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    if (candidate.id === sourceId) continue;
    const distance = Math.hypot(candidate.x - position.x, candidate.y - position.y);
    if (distance <= radius && distance < nearestDistance) {
      nearestId = candidate.id;
      nearestDistance = distance;
    }
  }
  return nearestId;
}

export function graphElements(graph: ProjectGraph): cytoscape.ElementDefinition[] {
  const nodes: cytoscape.ElementDefinition[] = graph.nodes.map((node) => {
    const flags = node.nodeType === "paper"
      ? [node.hasPdf ? "PDF" : "", node.inMultipleProjects ? "MULTI" : "", node.sourceState && node.sourceState !== "available" ? "⚠" : ""].filter(Boolean).join(" · ")
      : "";
    const compact = node.label.split("\n")[0] ?? node.label;
    return ({
    group: "nodes",
    data: {
      id: node.refId,
      nodeType: node.nodeType,
      label: node.label,
      displayLabel: flags ? `${node.label}\n${flags}` : node.label,
      fullLabel: flags ? `${node.label}\n${flags}` : node.label,
      compactLabel: flags ? `${compact}\n${flags}` : compact,
      size: node.nodeType === "paper" ? 62 + (node.importance ?? 3) * 13 : undefined,
      borderWidth: node.nodeType === "paper" ? 1 + (node.readingLevel ?? 0) : 1,
      color: nodeColor(node),
      hasPdf: node.hasPdf ? 1 : 0,
      inMultipleProjects: node.inMultipleProjects ? 1 : 0,
      sourceMissing: node.sourceState && node.sourceState !== "available" ? 1 : 0,
      readingLevel: node.readingLevel ?? 0,
      importance: node.importance ?? 0,
      pinned: node.pinned ? 1 : 0,
      hidden: node.hidden ? 1 : 0,
    },
    position: { x: node.x, y: node.y },
    locked: node.pinned,
    selectable: true,
  });
  });
  const edges: cytoscape.ElementDefinition[] = graph.edges.map((edge) => ({
    group: "edges",
    data: {
      id: edge.id,
      source: edge.sourceRefId,
      target: edge.targetRefId,
      edgeType: edge.edgeType,
      label: edge.label,
      displayLabel: graph.view.showRelationLabels ? edge.label : "",
      relationClass: edge.relationClass,
      relationType: edge.relationType,
      scopeProjectId: edge.scopeProjectId ?? "",
    },
  }));
  return [...nodes, ...edges];
}
