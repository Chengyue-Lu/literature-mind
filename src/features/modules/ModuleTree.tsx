import type { ResearchModule } from "../../types/workspace";
import { buildModuleTree, type ModuleTreeNode } from "./moduleTreeModel";

interface ModuleTreeProps {
  modules: ResearchModule[];
  selectedId: string | null;
  onSelect: (module: ResearchModule) => void;
}

export function ModuleTree({ modules, selectedId, onSelect }: ModuleTreeProps) {
  const renderLevel = (nodes: ModuleTreeNode[], depth: number): React.ReactNode =>
    nodes.map((module) => (
        <li key={module.id}>
          <button
            type="button"
            className={selectedId === module.id ? "tree-item is-selected" : "tree-item"}
            style={{ paddingLeft: 12 + Math.min(depth, 3) * 16 }}
            onClick={() => onSelect(module)}
          >
            <span className={"module-color color-" + module.colorKey} />
            <span>{module.name}</span>
          </button>
          {module.children.length ? <ul>{renderLevel(module.children, depth + 1)}</ul> : null}
        </li>
      ));

  if (!modules.length) {
    return <p className="sidebar-empty">尚未创建研究模块</p>;
  }
  return <ul className="module-tree">{renderLevel(buildModuleTree(modules), 0)}</ul>;
}
