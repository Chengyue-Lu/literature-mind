import { performance } from "node:perf_hooks";
import process from "node:process";
import { expect, test } from "vitest";

import cytoscape from "cytoscape";

import type { ProjectGraph } from "../../types/workspace.ts";
import {
  addStandaloneNotesToGraph,
  graphElements,
  graphForHierarchy,
  nearestPaperTarget,
  paperDisplayLabel,
  workspaceLayerKey,
} from "./graphModel.ts";

test("workspace layer keys isolate unassigned modules by project", () => {
  expect(workspaceLayerKey("universe", null, null)).toBe("universe");
  expect(workspaceLayerKey("project", "project-a", null)).toBe("project:project-a");
  expect(workspaceLayerKey("module", "project-a", "__unassigned__")).toBe("module:project-a:__unassigned__");
  expect(workspaceLayerKey("module", "project-b", "__unassigned__")).toBe("module:project-b:__unassigned__");
  expect(workspaceLayerKey("paper", "project-a", "module-a")).toBeNull();
});

test("relation drag selects only the nearest paper inside the drop radius", () => {
  const candidates = [
    { id: "source", x: 0, y: 0 },
    { id: "near", x: 40, y: 20 },
    { id: "far", x: 180, y: 0 },
  ];
  expect(nearestPaperTarget("source", { x: 35, y: 18 }, candidates)).toBe("near");
  expect(nearestPaperTarget("source", { x: 400, y: 400 }, candidates)).toBeNull();
});

test("1000 paper nodes and 2000 edges build as a preset graph without continuous layout", () => {
  const graph: ProjectGraph = {
    projectId: "project",
    view: {
      viewportX: 0,
      viewportY: 0,
      zoom: 1,
      showMembershipEdges: true,
      showRelationLabels: false,
    },
    nodes: [
      {
        nodeType: "project",
        refId: "project",
        label: "Project",
        title: "Project",
        translatedTitle: "",
        parentRefId: null,
        x: 0,
        y: 0,
        pinned: true,
        collapsed: false,
        hidden: false,
        importance: null,
        readingLevel: null,
        colorKeys: [],
        moduleIds: [],
        sourceState: null,
        hasPdf: false,
        inMultipleProjects: false,
      },
      ...Array.from({ length: 1000 }, (_, index) => ({
        nodeType: "paper" as const,
        refId: `paper-${index}`,
        label: `Author 2026\nPaper ${index}`,
        title: `Paper ${index}`,
        translatedTitle: index === 0 ? "论文零" : "",
        parentRefId: "project",
        x: (index % 25) * 100,
        y: Math.floor(index / 25) * 100,
        pinned: false,
        collapsed: false,
        hidden: false,
        importance: (index % 5) + 1,
        readingLevel: index % 5,
        colorKeys: ["sage"],
        moduleIds: [],
        sourceState: "available",
        hasPdf: index % 2 === 0,
        inMultipleProjects: false,
      })),
    ],
    edges: [
      ...Array.from({ length: 1000 }, (_, index) => ({
        id: `membership-${index}`,
        sourceRefId: "project",
        targetRefId: `paper-${index}`,
        edgeType: "membership" as const,
        label: "",
        relationClass: "",
        relationType: "",
        scopeProjectId: null,
      })),
      ...Array.from({ length: 1000 }, (_, index) => ({
        id: `relation-${index}`,
        sourceRefId: `paper-${index}`,
        targetRefId: `paper-${(index + 1) % 1000}`,
        edgeType: "relation" as const,
        label: "supports",
        relationClass: "intellectual",
        relationType: "supports",
        scopeProjectId: null,
      })),
    ],
  };
  const started = performance.now();
  const memoryBefore = process.memoryUsage().rss;
  const cy = cytoscape({
    headless: true,
    styleEnabled: false,
    elements: graphElements(graph),
    layout: { name: "preset" },
  });
  const elapsed = performance.now() - started;
  const memoryDelta = Math.max(0, process.memoryUsage().rss - memoryBefore);
  expect(cy.nodes().length).toBe(1001);
  expect(cy.edges().length).toBe(2000);
  expect(elapsed, `headless preset construction took ${elapsed.toFixed(1)} ms`).toBeLessThan(2_000);
  expect(memoryDelta, `incremental RSS was ${(memoryDelta / 1024 / 1024).toFixed(1)} MB`).toBeLessThan(250 * 1024 * 1024);
  expect(Number(cy.getElementById("paper-0").data("nodeWidth"))).toBeLessThan(Number(cy.getElementById("paper-4").data("nodeWidth")));
  expect(Number(cy.getElementById("paper-0").data("borderWidth"))).toBeLessThan(Number(cy.getElementById("paper-4").data("borderWidth")));
  const dragged = cy.getElementById("paper-500");
  const dragStarted = performance.now();
  for (let frame = 0; frame < 1_000; frame += 1) {
    dragged.position({ x: frame, y: frame / 2 });
  }
  const dragElapsed = performance.now() - dragStarted;
  expect(dragElapsed, `1000 position frames took ${dragElapsed.toFixed(1)} ms`).toBeLessThan(1_000);
  cy.destroy();
});

test("title language uses Extra translation and falls back to the original title", () => {
  const translated = {
    nodeType: "paper" as const, refId: "paper", label: "Author 2026\nEnglish title",
    title: "English title", translatedTitle: "中文译名", parentRefId: "project", x: 0, y: 0,
    pinned: false, collapsed: false, hidden: false, importance: 3, readingLevel: 0,
    colorKeys: [], moduleIds: [], sourceState: "available", hasPdf: false, inMultipleProjects: false,
  };
  expect(paperDisplayLabel(translated, "chinese")).toBe("Author 2026\n中文译名");
  expect(paperDisplayLabel({ ...translated, translatedTitle: "" }, "chinese")).toBe("Author 2026\nEnglish title");
});

test("hierarchy projection keeps each level bounded", () => {
  const graph: ProjectGraph = {
    projectId: "project",
    view: { viewportX: 12, viewportY: 20, zoom: 0.8, showMembershipEdges: true, showRelationLabels: false },
    nodes: [
      { nodeType: "project", refId: "project", label: "Project", title: "Project", translatedTitle: "", parentRefId: null, x: 0, y: 0, pinned: true, collapsed: false, hidden: false, importance: null, readingLevel: null, colorKeys: [], moduleIds: [], sourceState: null, hasPdf: false, inMultipleProjects: false },
      { nodeType: "module", refId: "module", label: "Module", title: "Module", translatedTitle: "", parentRefId: "project", x: 0, y: 0, pinned: false, collapsed: false, hidden: false, importance: null, readingLevel: null, colorKeys: ["sage"], moduleIds: [], sourceState: null, hasPdf: false, inMultipleProjects: false },
      { nodeType: "paper", refId: "paper", label: "Author\nPaper", title: "Paper", translatedTitle: "论文", parentRefId: "project", x: 0, y: 0, pinned: false, collapsed: false, hidden: false, importance: 3, readingLevel: 1, colorKeys: ["sage"], moduleIds: ["module"], sourceState: "available", hasPdf: true, inMultipleProjects: false },
      { nodeType: "knowledge", refId: "knowledge", label: "结论", title: "结论", translatedTitle: "", parentRefId: "paper", x: 0, y: 0, pinned: false, collapsed: false, hidden: false, importance: null, readingLevel: null, colorKeys: [], moduleIds: [], sourceState: null, hasPdf: false, inMultipleProjects: false },
    ],
    edges: [
      { id: "pm", sourceRefId: "project", targetRefId: "module", edgeType: "membership", label: "", relationClass: "", relationType: "", scopeProjectId: "project" },
      { id: "mp", sourceRefId: "module", targetRefId: "paper", edgeType: "membership", label: "", relationClass: "", relationType: "", scopeProjectId: "project" },
      { id: "pk", sourceRefId: "paper", targetRefId: "knowledge", edgeType: "membership", label: "", relationClass: "", relationType: "", scopeProjectId: "project" },
    ],
  };
  expect(graphForHierarchy(graph, "project", null, null).nodes.map((node) => node.nodeType)).toEqual(["project", "module"]);
  expect(graphForHierarchy(graph, "module", "module", null).nodes.map((node) => node.nodeType)).toEqual(["module", "paper"]);
  const paperLayer = graphForHierarchy(graph, "paper", "module", "paper", [{ key: "year", label: "年份\n2026" }]);
  expect(paperLayer.nodes.map((node) => node.refId)).toEqual(["paper", "paper-fact:paper:year", "knowledge"]);
  expect(paperLayer.edges).toHaveLength(2);

  const withNote = addStandaloneNotesToGraph(
    graphForHierarchy(graph, "module", "module", null),
    "module",
    [{
      id: "standalone", title: "模块研究计划", contentMd: "", projectId: "project", moduleId: "module",
      links: [{ id: "link", noteId: "standalone", targetType: "paper", targetRefId: "paper", label: "待验证", createdAt: "", updatedAt: "" }],
      positions: [{ noteId: "standalone", layerKey: "module:project:module", x: 612, y: 318, updatedAt: "" }],
      sortOrder: 0, createdAt: "", updatedAt: "",
    }],
    "project",
    "module",
  );
  expect(withNote.nodes.map((node) => node.nodeType)).toContain("standalone_note");
  expect(withNote.nodes.find((node) => node.refId === "standalone")).toMatchObject({ x: 612, y: 318, pinned: false });
  expect(withNote.edges.find((edge) => edge.edgeType === "note_link")?.targetRefId).toBe("paper");
});

test("motion preference scales hover without changing base node dimensions", () => {
  const graph: ProjectGraph = {
    projectId: "project",
    view: { viewportX: 0, viewportY: 0, zoom: 1, showMembershipEdges: true, showRelationLabels: false },
    nodes: [{ nodeType: "module", refId: "module", label: "Module", title: "Module", translatedTitle: "", parentRefId: "project", x: 0, y: 0, pinned: false, collapsed: false, hidden: false, importance: null, readingLevel: null, colorKeys: [], moduleIds: [], sourceState: null, hasPdf: false, inMultipleProjects: false }],
    edges: [],
  };
  const off = graphElements(graph, "english", "off")[0].data as Record<string, number>;
  const subtle = graphElements(graph, "english", "subtle")[0].data as Record<string, number>;
  const full = graphElements(graph, "english", "full")[0].data as Record<string, number>;
  expect(off.hoverWidth).toBe(off.nodeWidth);
  expect(subtle.hoverWidth).toBeGreaterThan(off.hoverWidth);
  expect(full.hoverWidth).toBeGreaterThan(subtle.hoverWidth);
});
