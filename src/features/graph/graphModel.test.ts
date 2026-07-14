import { performance } from "node:perf_hooks";
import { expect, test } from "vitest";

import cytoscape from "cytoscape";

import type { ProjectGraph } from "../../types/workspace.ts";
import { graphElements } from "./graphModel.ts";

test("500 paper nodes build as a preset Cytoscape graph without a continuous layout", () => {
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
      ...Array.from({ length: 500 }, (_, index) => ({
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
    edges: Array.from({ length: 500 }, (_, index) => ({
      id: `edge-${index}`,
      sourceRefId: "project",
      targetRefId: `paper-${index}`,
      edgeType: "membership" as const,
      label: "",
      relationClass: "",
      relationType: "",
      scopeProjectId: null,
    })),
  };
  const started = performance.now();
  const cy = cytoscape({
    headless: true,
    styleEnabled: false,
    elements: graphElements(graph),
    layout: { name: "preset" },
  });
  const elapsed = performance.now() - started;
  expect(cy.nodes().length).toBe(501);
  expect(cy.edges().length).toBe(500);
  expect(elapsed, `headless preset construction took ${elapsed.toFixed(1)} ms`).toBeLessThan(2_000);
  expect(Number(cy.getElementById("paper-0").data("size"))).toBeLessThan(Number(cy.getElementById("paper-4").data("size")));
  expect(Number(cy.getElementById("paper-0").data("borderWidth"))).toBeLessThan(Number(cy.getElementById("paper-4").data("borderWidth")));
  const dragged = cy.getElementById("paper-250");
  const dragStarted = performance.now();
  for (let frame = 0; frame < 1_000; frame += 1) {
    dragged.position({ x: frame, y: frame / 2 });
  }
  const dragElapsed = performance.now() - dragStarted;
  expect(dragElapsed, `1000 position frames took ${dragElapsed.toFixed(1)} ms`).toBeLessThan(1_000);
  cy.destroy();
});
