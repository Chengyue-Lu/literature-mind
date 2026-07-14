import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import type { ResearchModule } from "../../types/workspace";
import { ModuleTree } from "./ModuleTree";

const record = (id: string, parentId: string | null, name: string): ResearchModule => ({
  id,
  projectId: "project",
  parentId,
  name,
  description: "",
  colorKey: "sage",
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
});

test("renders a multilevel module tree and reports the selected module", async () => {
  const modules = [
    record("root", null, "能源系统"),
    record("child", "root", "光伏姿态"),
    record("leaf", "child", "控制参数"),
  ];
  const onSelect = vi.fn();
  render(<ModuleTree modules={modules} selectedId={null} onSelect={onSelect} />);

  await userEvent.click(screen.getByRole("button", { name: "控制参数" }));
  expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: "leaf", name: "控制参数" }));
  expect(screen.getAllByRole("button")).toHaveLength(3);
});
