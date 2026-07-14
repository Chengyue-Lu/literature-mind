import { expect, test } from "vitest";

import type { ResearchModule } from "../../types/workspace.ts";
import { buildModuleTree } from "./moduleTreeModel.ts";

const moduleRecord = (
  id: string,
  parentId: string | null,
  name: string,
): ResearchModule => ({
  id,
  projectId: "project-1",
  parentId,
  name,
  description: "",
  colorKey: "sage",
  sortOrder: 0,
  paperCount: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

test("buildModuleTree preserves a three-level hierarchy", () => {
  const tree = buildModuleTree([
    moduleRecord("root", null, "Root"),
    moduleRecord("leaf", "child", "Leaf"),
    moduleRecord("child", "root", "Child"),
  ]);

  expect(tree).toHaveLength(1);
  expect(tree[0].id).toBe("root");
  expect(tree[0].children[0].id).toBe("child");
  expect(tree[0].children[0].children[0].id).toBe("leaf");
});

test("buildModuleTree keeps orphaned records visible at root", () => {
  const tree = buildModuleTree([moduleRecord("orphan", "missing", "Orphan")]);
  expect(tree.map((module) => module.id)).toEqual(["orphan"]);
});
