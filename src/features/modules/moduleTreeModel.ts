import type { ResearchModule } from "../../types/workspace";

export interface ModuleTreeNode extends ResearchModule {
  children: ModuleTreeNode[];
}

export function buildModuleTree(modules: ResearchModule[]): ModuleTreeNode[] {
  const nodes = new Map<string, ModuleTreeNode>(
    modules.map((module) => [module.id, { ...module, children: [] }]),
  );
  const roots: ModuleTreeNode[] = [];

  for (const module of modules) {
    const node = nodes.get(module.id);
    if (!node) {
      continue;
    }
    const parent = module.parentId ? nodes.get(module.parentId) : undefined;
    if (parent && parent.id !== node.id) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}
