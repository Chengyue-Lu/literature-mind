import type cytoscape from "cytoscape";

import type { StandaloneNote } from "../../types/knowledge";
import type { GraphEdge, GraphNode, Project, ProjectGraph } from "../../types/workspace";

export type WorkspaceLevel = "universe" | "project" | "module" | "paper";
export type TitleLanguage = "english" | "chinese";
export type MotionLevel = "off" | "subtle" | "full";

export const UNASSIGNED_MODULE_ID = "__unassigned__";

export function workspaceLayerKey(
  level: WorkspaceLevel,
  projectId: string | null,
  moduleId: string | null,
): string | null {
  if (level === "universe") return "universe";
  if (level === "project" && projectId) return `project:${projectId}`;
  if (level === "module" && projectId && moduleId) return `module:${projectId}:${moduleId}`;
  return null;
}

export interface PaperFocusFact {
  key: string;
  label: string;
}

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

export function paperDisplayLabel(node: GraphNode, titleLanguage: TitleLanguage): string {
  if (node.nodeType !== "paper" && node.nodeType !== "external_paper") return node.label;
  const metadata = node.label.split("\n")[0]?.trim() ?? "";
  const englishTitle = node.title.trim() || node.label.split("\n").slice(1).join("\n").trim();
  const displayTitle = titleLanguage === "chinese" && node.translatedTitle.trim()
    ? node.translatedTitle.trim()
    : englishTitle;
  return metadata && metadata !== displayTitle ? `${metadata}\n${displayTitle}` : displayTitle;
}

export function projectUniverseGraph(projects: Project[]): ProjectGraph {
  const count = Math.max(projects.length, 1);
  const nodes = projects.map<GraphNode>((project, index) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const radius = projects.length <= 1 ? 0 : 230 + Math.floor(index / 8) * 150;
    return {
      nodeType: "project",
      refId: project.id,
      label: `${project.name}\n${project.moduleCount} 模块 · ${project.paperCount} 文献`,
      title: project.name,
      translatedTitle: "",
      parentRefId: null,
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      pinned: false,
      collapsed: false,
      hidden: false,
      importance: null,
      readingLevel: null,
      colorKeys: [],
      moduleIds: [],
      sourceState: null,
      hasPdf: false,
      inMultipleProjects: false,
      projectRole: "",
    };
  });
  return {
    projectId: "__universe__",
    nodes,
    edges: [],
    view: { viewportX: 0, viewportY: 0, zoom: 1, showMembershipEdges: true, showRelationLabels: false },
  };
}

function radial(nodes: GraphNode[], centerId: string, radius: number): GraphNode[] {
  const orbit = nodes.filter((node) => node.refId !== centerId);
  return nodes.map((node) => {
    if (node.refId === centerId) return { ...node, x: 0, y: 0 };
    const index = orbit.findIndex((candidate) => candidate.refId === node.refId);
    const angle = (Math.PI * 2 * index) / Math.max(orbit.length, 1) - Math.PI / 2;
    const ring = Math.floor(index / 12);
    const ringRadius = radius + ring * 170;
    return { ...node, x: Math.cos(angle) * ringRadius, y: Math.sin(angle) * ringRadius };
  });
}

function edgesWithin(edges: GraphEdge[], ids: Set<string>): GraphEdge[] {
  return edges.filter((edge) => ids.has(edge.sourceRefId) && ids.has(edge.targetRefId));
}

function unassignedModule(graph: ProjectGraph): GraphNode {
  return {
    nodeType: "module",
    refId: UNASSIGNED_MODULE_ID,
    label: "未分类文献",
    title: "未分类文献",
    translatedTitle: "",
    parentRefId: graph.projectId,
    x: 0,
    y: 0,
    pinned: false,
    collapsed: false,
    hidden: false,
    importance: null,
    readingLevel: null,
    colorKeys: ["default"],
    moduleIds: [],
    sourceState: null,
    hasPdf: false,
    inMultipleProjects: false,
    projectRole: "",
  };
}

export function graphForHierarchy(
  graph: ProjectGraph,
  level: WorkspaceLevel,
  moduleId: string | null,
  paperId: string | null,
  facts: PaperFocusFact[] = [],
): ProjectGraph {
  if (level === "universe") return graph;
  const project = graph.nodes.find((node) => node.nodeType === "project");
  const modules = graph.nodes.filter((node) => node.nodeType === "module");
  const papers = graph.nodes.filter((node) => node.nodeType === "paper");
  const baseView = { ...graph.view };

  if (level === "project") {
    const hasUnassigned = papers.some((paper) => paper.moduleIds.length === 0);
    const nodes = [project, ...modules, ...(hasUnassigned ? [unassignedModule(graph)] : [])]
      .filter((node): node is GraphNode => Boolean(node));
    if (hasUnassigned) {
      const unassigned = nodes.find((node) => node.refId === UNASSIGNED_MODULE_ID);
      if (unassigned) {
        unassigned.x = (project?.x ?? 0) + 220;
        unassigned.y = (project?.y ?? 0) + 140;
      }
    }
    const ids = new Set(nodes.map((node) => node.refId));
    const edges = edgesWithin(graph.edges, ids);
    if (hasUnassigned) {
      edges.push({
        id: "member:module:unassigned",
        sourceRefId: graph.projectId,
        targetRefId: UNASSIGNED_MODULE_ID,
        edgeType: "membership",
        label: "",
        relationClass: "",
        relationType: "",
        scopeProjectId: graph.projectId,
      });
    }
    return { ...graph, nodes, edges, view: baseView };
  }

  if (level === "module" && moduleId) {
    const selectedModule = moduleId === UNASSIGNED_MODULE_ID
      ? unassignedModule(graph)
      : modules.find((module) => module.refId === moduleId);
    if (!selectedModule) return { ...graph, nodes: [], edges: [], view: baseView };
    const descendants = new Set([moduleId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const module of modules) {
        if (module.parentRefId && descendants.has(module.parentRefId) && !descendants.has(module.refId)) {
          descendants.add(module.refId);
          changed = true;
        }
      }
    }
    const visiblePapers = papers.filter((paper) => moduleId === UNASSIGNED_MODULE_ID
      ? paper.moduleIds.length === 0
      : paper.moduleIds.some((id) => descendants.has(id)));
    const nodes = [selectedModule, ...visiblePapers];
    const ids = new Set(nodes.map((node) => node.refId));
    const edges = edgesWithin(graph.edges, ids).filter((edge) => edge.edgeType === "relation");
    for (const paper of visiblePapers) {
      edges.push({
        id: `layer:module:${moduleId}:${paper.refId}`,
        sourceRefId: moduleId,
        targetRefId: paper.refId,
        edgeType: "membership",
        label: "",
        relationClass: "",
        relationType: "",
        scopeProjectId: graph.projectId,
      });
    }
    return { ...graph, nodes, edges, view: baseView };
  }

  if (level === "paper" && paperId) {
    const paper = papers.find((node) => node.refId === paperId);
    if (!paper) return { ...graph, nodes: [], edges: [], view: baseView };
    const promoted = graph.nodes.filter((node) => node.nodeType === "knowledge" && node.parentRefId === paperId);
    const factNodes = facts.map<GraphNode>((fact) => ({
      nodeType: "knowledge",
      refId: `paper-fact:${paperId}:${fact.key}`,
      label: fact.label,
      title: fact.label,
      translatedTitle: "",
      parentRefId: paperId,
      x: 0,
      y: 0,
      pinned: false,
      collapsed: false,
      hidden: false,
      importance: null,
      readingLevel: null,
      colorKeys: [],
      moduleIds: [],
      sourceState: null,
      hasPdf: false,
      inMultipleProjects: false,
      projectRole: "",
    }));
    const nodes = radial(
      [{ ...paper, pinned: true }, ...factNodes.map((node) => ({ ...node, pinned: true })), ...promoted],
      paperId,
      230,
    );
    const edges = [...factNodes, ...promoted].map<GraphEdge>((node) => ({
      id: `layer:paper:${paperId}:${node.refId}`,
      sourceRefId: paperId,
      targetRefId: node.refId,
      edgeType: "membership",
      label: "",
      relationClass: "",
      relationType: "",
      scopeProjectId: graph.projectId,
    }));
    return { ...graph, nodes, edges, view: baseView };
  }

  return { ...graph, nodes: [], edges: [], view: baseView };
}

export function projectFusionGraph(graph: ProjectGraph): ProjectGraph {
  const nodes = graph.nodes.filter((node) => node.nodeType === "module" || node.nodeType === "paper");
  const ids = new Set(nodes.map((node) => node.refId));
  return {
    ...graph,
    nodes,
    edges: graph.edges.filter((edge) => ids.has(edge.sourceRefId) && ids.has(edge.targetRefId)),
  };
}

export function addStandaloneNotesToGraph(
  graph: ProjectGraph,
  level: WorkspaceLevel,
  notes: StandaloneNote[],
  projectId: string | null,
  moduleId: string | null,
): ProjectGraph {
  const layerKey = workspaceLayerKey(level, projectId, moduleId);
  const baseVisibleIds = new Set(graph.nodes.map((node) => node.refId));
  const scoped = notes.filter((note) => {
    const linksVisibleBlock = note.links.some((link) => baseVisibleIds.has(link.targetRefId));
    if (level === "universe") return (note.projectId === null && note.moduleId === null) || linksVisibleBlock;
    if (level === "project") return note.projectId === projectId || linksVisibleBlock;
    if (level === "module") return note.projectId === projectId && (note.moduleId === moduleId || linksVisibleBlock);
    return false;
  });
  if (!scoped.length) return graph;

  const right = Math.max(0, ...graph.nodes.map((node) => node.x));
  const top = Math.min(0, ...graph.nodes.map((node) => node.y));
  const noteNodes = scoped.map<GraphNode>((note, index) => {
    const savedPosition = layerKey ? note.positions.find((position) => position.layerKey === layerKey) : undefined;
    return ({
    nodeType: "standalone_note",
    refId: note.id,
    label: `独立笔记\n${note.title}`,
    title: note.title,
    translatedTitle: "",
    parentRefId: note.moduleId ?? note.projectId,
    x: savedPosition?.x ?? right + 230 + (index % 2) * 185,
    y: savedPosition?.y ?? top + 30 + Math.floor(index / 2) * 94,
    pinned: false,
    collapsed: false,
    hidden: false,
    importance: null,
    readingLevel: null,
    colorKeys: [],
    moduleIds: note.moduleId ? [note.moduleId] : [],
    sourceState: null,
    hasPdf: false,
    inMultipleProjects: false,
    projectRole: "",
  });
  });
  const visibleIds = new Set([...graph.nodes.map((node) => node.refId), ...noteNodes.map((node) => node.refId)]);
  const edges = scoped.flatMap<GraphEdge>((note) => note.links
    .filter((link) => visibleIds.has(link.targetRefId))
    .map((link) => ({
      id: `note-link:${note.id}:${link.targetType}:${link.targetRefId}`,
      sourceRefId: note.id,
      targetRefId: link.targetRefId,
      edgeType: "note_link",
      label: link.label,
      relationClass: "note",
      relationType: "note_link",
      scopeProjectId: note.projectId,
    })));
  return { ...graph, nodes: [...graph.nodes, ...noteNodes], edges: [...graph.edges, ...edges] };
}

export function graphElements(
  graph: ProjectGraph,
  titleLanguage: TitleLanguage = "english",
  motionLevel: MotionLevel = "subtle",
): cytoscape.ElementDefinition[] {
  const degree = new Map(graph.nodes.map((node) => [node.refId, 0]));
  for (const edge of graph.edges) {
    degree.set(edge.sourceRefId, (degree.get(edge.sourceRefId) ?? 0) + 1);
    degree.set(edge.targetRefId, (degree.get(edge.targetRefId) ?? 0) + 1);
  }
  const maxDegree = Math.max(1, ...degree.values());
  const nodes: cytoscape.ElementDefinition[] = graph.nodes.map((node) => {
    const flags = node.nodeType === "paper"
      ? [node.hasPdf ? "PDF" : "", node.sourceState && node.sourceState !== "available" ? "⚠" : ""].filter(Boolean).join(" · ")
      : "";
    const label = paperDisplayLabel(node, titleLanguage);
    const compact = label.split("\n")[0] ?? label;
    const nodeSize = node.nodeType === "module" ? 72
      : node.nodeType === "paper" ? 34 + (node.importance ?? 3) * 8
        : node.nodeType === "standalone_note" ? 46
          : node.nodeType === "project" ? 84 : 42;
    const relation = (degree.get(node.refId) ?? 0) / maxDegree;
    const hoverScale = motionLevel === "off" ? 1 : motionLevel === "subtle" ? 1.025 : 1.055;
    return ({
    group: "nodes",
    data: {
      id: node.refId,
      nodeType: node.nodeType,
      universe: graph.projectId === "__universe__" ? 1 : 0,
      label,
      displayLabel: flags ? `${label}\n${flags}` : label,
      fullLabel: flags ? `${label}\n${flags}` : label,
      compactLabel: flags ? `${compact}\n${flags}` : compact,
      nodeSize,
      nodeWidth: nodeSize,
      nodeHeight: nodeSize,
      hoverWidth: Math.round(nodeSize * hoverScale),
      hoverHeight: Math.round(nodeSize * hoverScale),
      nodeOpacity: 0.58 + relation * 0.4,
      glowOpacity: 0.04 + relation * 0.16,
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
