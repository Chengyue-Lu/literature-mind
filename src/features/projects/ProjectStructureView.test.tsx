import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import type { Project, ProjectGraph, ResearchModule } from "../../types/workspace";
import { ProjectStructureView } from "./ProjectStructureView";

const project: Project = { id: "project-1", name: "项目一", description: "", status: "active", sortOrder: 0, createdAt: "now", updatedAt: "now", moduleCount: 1, paperCount: 0 };
const moduleRecord: ResearchModule = { id: "module-1", projectId: project.id, parentId: null, name: "模块一", description: "", colorKey: "sage", sortOrder: 0, createdAt: "now", updatedAt: "now" };
const graph: ProjectGraph = { projectId: project.id, nodes: [], edges: [], view: { viewportX: 0, viewportY: 0, zoom: 1, showMembershipEdges: true, showRelationLabels: false } };

test("offers module rename directly from the project structure", () => {
  const onEditModule = vi.fn();
  render(<ProjectStructureView project={project} modules={[moduleRecord]} graph={graph} standaloneNotes={[]} titleLanguage="english" onCreateModule={vi.fn()} onEditModule={onEditModule} onOpenModule={vi.fn()} onOpenPaper={vi.fn()} onOpenNote={vi.fn()} />);

  fireEvent.click(screen.getByRole("button", { name: "重命名模块“模块一”" }));
  expect(onEditModule).toHaveBeenCalledWith(moduleRecord);
});
