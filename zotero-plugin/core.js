(function (global) {
  function assertText(value, name) {
    const text = String(value ?? "").trim();
    if (!text) throw new Error(`${name}不能为空`);
    return text;
  }

  function modulePath(module, byId, seen) {
    if (!module.parentId || !byId.has(module.parentId)) return module.name;
    if (seen.has(module.id)) return module.name;
    const nextSeen = new Set(seen);
    nextSeen.add(module.id);
    return `${modulePath(byId.get(module.parentId), byId, nextSeen)} / ${module.name}`;
  }

  function flattenTargets(projects) {
    const options = [];
    for (const project of projects ?? []) {
      const projectId = assertText(project.id, "项目 ID");
      const projectName = assertText(project.name, "项目名称");
      options.push({
        projectId,
        moduleId: null,
        label: `${projectName} / 项目根`,
      });
      const modules = Array.isArray(project.modules) ? project.modules : [];
      const byId = new Map(modules.map((module) => [module.id, module]));
      for (const module of modules) {
        options.push({
          projectId,
          moduleId: assertText(module.id, "模块 ID"),
          label: `${projectName} / ${modulePath(module, byId, new Set())}`,
        });
      }
    }
    return options;
  }

  function buildTargetTree(projects) {
    return (projects ?? []).map((project) => {
      const projectId = assertText(project.id, "项目 ID");
      const projectName = assertText(project.name, "项目名称");
      const modules = Array.isArray(project.modules) ? project.modules : [];
      const byId = new Map();
      for (const module of modules) {
        const id = assertText(module.id, "模块 ID");
        byId.set(id, {
          kind: "module",
          projectId,
          moduleId: id,
          name: assertText(module.name, "模块名称"),
          children: [],
        });
      }
      const roots = [];
      for (const module of modules) {
        const node = byId.get(module.id);
        const parent = module.parentId ? byId.get(module.parentId) : null;
        if (parent && parent !== node) parent.children.push(node);
        else roots.push(node);
      }
      return {
        kind: "project",
        projectId,
        moduleId: null,
        name: projectName,
        children: roots,
      };
    });
  }

  function buildPaperPayload(itemKey, target) {
    return {
      itemKey: assertText(itemKey, "Zotero 条目 Key"),
      projectId: assertText(target?.projectId, "项目 ID"),
      moduleIds: target?.moduleId ? [assertText(target.moduleId, "模块 ID")] : [],
    };
  }

  function selectExcerptText(originalText, translatedText, contentMode) {
    const original = assertText(originalText, "划线原文");
    const translation = String(translatedText ?? "").trim();
    const mode = ["original", "translation", "bilingual"].includes(contentMode)
      ? contentMode
      : "original";
    if (mode === "original") return original;
    if (!translation || translation === original) {
      throw new Error("尚未读取到译文。请等待 Translate for Zotero 显示译文后重试，或切换为“原文”。");
    }
    if (mode === "translation") return translation;
    return `原文\n${original}\n\n译文\n${translation}`;
  }

  function buildExcerptPayload(itemKey, target, annotation, entryType, title = "") {
    const allowedTypes = new Set([
      "conclusion",
      "reference_idea",
      "method",
      "data",
      "limitation",
      "question",
    ]);
    if (!allowedTypes.has(entryType)) throw new Error("未知的关键条目类型");
    return {
      itemKey: assertText(itemKey, "Zotero 条目 Key"),
      projectId: target?.projectId ? assertText(target.projectId, "项目 ID") : null,
      moduleId: target?.moduleId || null,
      text: assertText(annotation?.text, "划线内容"),
      comment: String(annotation?.comment ?? "").trim() || null,
      pageLabel: String(annotation?.pageLabel ?? "").trim() || null,
      pageIndex: Number.isInteger(annotation?.pageIndex) && annotation.pageIndex >= 0
        ? annotation.pageIndex
        : null,
      attachmentKey: String(annotation?.attachmentKey ?? "").trim() || null,
      annotationKey: String(annotation?.key ?? "").trim() || null,
      entryType,
      title: String(title ?? "").trim() || null,
    };
  }

  global.LiteratureMindCore = {
    flattenTargets,
    buildTargetTree,
    buildPaperPayload,
    selectExcerptText,
    buildExcerptPayload,
  };
})(this);
