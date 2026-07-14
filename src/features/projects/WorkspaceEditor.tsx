import { useEffect, useState } from "react";

import type { Project, ResearchModule } from "../../types/workspace";

export type EditorTarget =
  | { kind: "new-project" }
  | { kind: "edit-project"; project: Project }
  | { kind: "new-module"; projectId: string; parentId: string | null }
  | { kind: "edit-module"; module: ResearchModule };

export interface EditorValue {
  name: string;
  description: string;
  colorKey: string;
  parentId: string | null;
}

interface WorkspaceEditorProps {
  target: EditorTarget;
  modules: ResearchModule[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (value: EditorValue) => Promise<void>;
}

export function WorkspaceEditor({
  target,
  modules,
  busy,
  error,
  onClose,
  onSubmit,
}: WorkspaceEditorProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [colorKey, setColorKey] = useState("sage");
  const [parentId, setParentId] = useState<string | null>(null);

  useEffect(() => {
    if (target.kind === "edit-project") {
      setName(target.project.name);
      setDescription(target.project.description);
      setColorKey("sage");
      setParentId(null);
    } else if (target.kind === "edit-module") {
      setName(target.module.name);
      setDescription(target.module.description);
      setColorKey(target.module.colorKey);
      setParentId(target.module.parentId);
    } else if (target.kind === "new-module") {
      setName("");
      setDescription("");
      setColorKey("sage");
      setParentId(target.parentId);
    } else {
      setName("");
      setDescription("");
      setColorKey("sage");
      setParentId(null);
    }
  }, [target]);

  const moduleEditor =
    target.kind === "new-module" || target.kind === "edit-module";
  const title =
    target.kind === "new-project"
      ? "新建科研项目"
      : target.kind === "edit-project"
        ? "编辑项目"
        : target.kind === "new-module"
          ? "新建研究模块"
          : "编辑研究模块";
  const editingModuleId =
    target.kind === "edit-module" ? target.module.id : null;

  return (
    <div className="modal-backdrop" role="presentation">
      <form
        className="workspace-editor"
        onSubmit={(event) => {
          event.preventDefault();
          void onSubmit({ name, description, colorKey, parentId });
        }}
      >
        <div className="editor-heading">
          <div>
            <span className="eyebrow">Workspace editor</span>
            <h2>{title}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        <label>
          <span>名称</span>
          <input
            autoFocus
            value={name}
            maxLength={120}
            onChange={(event) => setName(event.target.value)}
            placeholder={moduleEditor ? "例如：能源系统" : "例如：平流层飞艇"}
          />
        </label>

        <label>
          <span>说明</span>
          <textarea
            value={description}
            maxLength={10000}
            rows={4}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="可选"
          />
        </label>

        {moduleEditor ? (
          <div className="editor-grid">
            <label>
              <span>父模块</span>
              <select
                value={parentId ?? ""}
                onChange={(event) => setParentId(event.target.value || null)}
              >
                <option value="">项目根级</option>
                {modules
                  .filter((module) => module.id !== editingModuleId)
                  .map((module) => (
                    <option value={module.id} key={module.id}>
                      {module.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              <span>模块颜色</span>
              <select
                value={colorKey}
                onChange={(event) => setColorKey(event.target.value)}
              >
                <option value="sage">鼠尾草绿</option>
                <option value="blue">低饱和蓝</option>
                <option value="amber">低饱和琥珀</option>
                <option value="violet">低饱和紫</option>
                <option value="default">中性灰</option>
              </select>
            </label>
          </div>
        ) : null}

        {error ? <div className="notice is-error">{error}</div> : null}
        <div className="editor-actions">
          <button className="secondary" type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" disabled={busy || !name.trim()}>
            {busy ? "正在保存…" : "保存"}
          </button>
        </div>
      </form>
    </div>
  );
}
