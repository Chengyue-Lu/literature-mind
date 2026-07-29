const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "literature-mind.js"),
  "utf8",
);
const bootstrapSource = fs.readFileSync(
  path.join(__dirname, "..", "bootstrap.js"),
  "utf8",
);

function loadRuntime(select, overrides = {}) {
  const sandbox = {
    LiteratureMindCore: {},
    Services: {
      prompt: {
        select,
        prompt: () => false,
        alert: () => {},
      },
    },
    ...overrides,
  };
  vm.runInNewContext(source, sandbox);
  return sandbox;
}

test("uses the current five-argument nsIPromptService.select signature", () => {
  let received;
  const runtime = loadRuntime((...args) => {
    received = args;
    args[4].value = 1;
    return true;
  });

  const selected = runtime.selectPrompt(
    null,
    "发送到 LiteratureMind",
    "选择项目或模块",
    ["项目根", "模块"],
    0,
  );

  assert.equal(selected, 1);
  assert.equal(received.length, 5);
  assert.equal(Array.isArray(received[3]), true);
  assert.equal(received[3].length, 2);
  assert.equal(typeof received[4], "object");
});

test("returns null when a selection prompt is cancelled", () => {
  const runtime = loadRuntime(() => false);
  assert.equal(runtime.selectPrompt(null, "标题", "正文", ["选项"], 0), null);
});

test("defaults PDF text selection handling to translation-friendly compatibility mode", () => {
  let appended = false;
  let keydownRegistered = false;
  const runtime = loadRuntime(
    () => false,
    {
      Zotero: {
        Prefs: {
          get: () => "",
        },
      },
    },
  );

  runtime.renderTextSelectionPopup({
    reader: { itemID: 1 },
    doc: {
      addEventListener: (type) => {
        keydownRegistered = type === "keydown";
      },
    },
    params: {
      annotation: {
        text: "selected text",
        comment: "",
        pageLabel: "1",
        key: "ANNOTATION",
      },
    },
    append: () => {
      appended = true;
    },
  });

  assert.equal(runtime.getSelectionActionMode(), "compatible");
  assert.equal(keydownRegistered, true);
  assert.equal(appended, false);
});

test("recognizes only the PDF selection shortcut Ctrl or Cmd plus Alt plus M", () => {
  const runtime = loadRuntime(() => false);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: true,
    metaKey: false,
    altKey: true,
    shiftKey: false,
    key: "m",
  }), true);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: false,
    metaKey: true,
    altKey: true,
    shiftKey: false,
    key: "M",
  }), true);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    key: "m",
  }), false);
});

test("registers and opens the target picker through a chrome URL", () => {
  assert.match(bootstrapSource, /registerChrome/);
  assert.match(
    bootstrapSource,
    /\["content", "literaturemind", "chrome\/content\/"\]/,
  );
  assert.match(
    source,
    /chrome:\/\/literaturemind\/content\/target-dialog\.xhtml/,
  );
});

test("clears an invalid token, prompts for a replacement, and retries once", async () => {
  let token = "wrong-token";
  let promptCount = 0;
  let requestCount = 0;
  const runtime = loadRuntime(
    () => false,
    {
      Zotero: {
        Prefs: {
          get: () => token,
          set: (_key, value) => { token = value; },
          clear: () => { token = ""; },
        },
      },
      Services: {
        prompt: {
          select: () => false,
          alert: () => {},
          prompt: (_window, _title, _message, value) => {
            promptCount += 1;
            value.value = "correct-token";
            return true;
          },
        },
      },
      fetch: async (_url, options) => {
        requestCount += 1;
        const authorized = options.headers.Authorization === "Bearer correct-token";
        return {
          ok: authorized,
          status: authorized ? 200 : 401,
          json: async () => authorized ? [] : { error: "插件连接令牌无效" },
        };
      },
    },
  );

  const result = await runtime.request(null, "/v1/targets", { method: "GET" });
  assert.equal(JSON.stringify(result), "[]");
  assert.equal(promptCount, 1);
  assert.equal(requestCount, 2);
  assert.equal(token, "correct-token");
});
