const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "core.js"), "utf8");
const sandbox = {};
vm.runInNewContext(source, sandbox);
const core = sandbox.LiteratureMindCore;
const plain = (value) => JSON.parse(JSON.stringify(value));

test("flattens project roots and nested modules", () => {
  const targets = core.flattenTargets([
    {
      id: "project-1",
      name: "认知研究",
      modules: [
        { id: "module-a", name: "方法", parentId: null },
        { id: "module-b", name: "实验", parentId: "module-a" },
      ],
    },
  ]);
  assert.deepEqual(
    plain(targets.map((target) => target.label)),
    ["认知研究 / 项目根", "认知研究 / 方法", "认知研究 / 方法 / 实验"],
  );
});

test("builds a project-first target tree for the custom picker", () => {
  const tree = plain(core.buildTargetTree([
    {
      id: "project-1",
      name: "认知研究",
      modules: [
        { id: "module-a", name: "方法", parentId: null },
        { id: "module-b", name: "实验", parentId: "module-a" },
      ],
    },
  ]));

  assert.deepEqual(tree, [{
    kind: "project",
    projectId: "project-1",
    moduleId: null,
    name: "认知研究",
    children: [{
      kind: "module",
      projectId: "project-1",
      moduleId: "module-a",
      name: "方法",
      children: [{
        kind: "module",
        projectId: "project-1",
        moduleId: "module-b",
        name: "实验",
        children: [],
      }],
    }],
  }]);
});

test("builds a paper payload for a module target", () => {
  assert.deepEqual(
    plain(core.buildPaperPayload("ABCD1234", {
      projectId: "project-1",
      moduleId: "module-a",
    })),
    {
      itemKey: "ABCD1234",
      projectId: "project-1",
      moduleIds: ["module-a"],
    },
  );
});

test("normalizes optional excerpt metadata", () => {
  assert.deepEqual(
    plain(core.buildExcerptPayload(
      "ABCD1234",
      { projectId: "project-1", moduleId: null },
      { text: "  evidence  ", pageLabel: "12", comment: "" },
      "reference_idea",
    )),
    {
      itemKey: "ABCD1234",
      projectId: "project-1",
      moduleId: null,
      text: "evidence",
      comment: null,
      pageLabel: "12",
      annotationKey: null,
      entryType: "reference_idea",
    },
  );
});
