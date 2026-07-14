import { performance } from "node:perf_hooks";
import process from "node:process";
import { expect, test } from "vitest";

import cytoscape from "cytoscape";

import type { ProjectGraph } from "../../types/workspace.ts";
import { graphElements, nearestPaperTarget } from "./graphModel.ts";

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
  expect(Number(cy.getElementById("paper-0").data("size"))).toBeLessThan(Number(cy.getElementById("paper-4").data("size")));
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
