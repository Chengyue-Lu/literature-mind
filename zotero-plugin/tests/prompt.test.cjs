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
        keydownRegistered = keydownRegistered || type === "keydown";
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

test("defaults excerpt content to original text and recognizes configured bilingual mode", () => {
  const originalRuntime = loadRuntime(
    () => false,
    { Zotero: { Prefs: { get: () => "" } } },
  );
  assert.equal(originalRuntime.getSelectionContentMode(), "original");

  const bilingualRuntime = loadRuntime(
    () => false,
    {
      Zotero: {
        Prefs: {
          get: (key) => key.endsWith("selectionContentMode") ? "bilingual" : "",
        },
      },
    },
  );
  assert.equal(bilingualRuntime.getSelectionContentMode(), "bilingual");
  assert.equal(bilingualRuntime.selectionContentModeLabel("bilingual"), "双语");
});

test("reads the latest Translate for Zotero textarea result without altering it", () => {
  const runtime = loadRuntime(() => false);
  const translation = runtime.readTranslationFromDocument(
    {
      querySelectorAll: () => [
        { value: "source text" },
        { value: "翻译结果" },
      ],
    },
    "source text",
  );
  assert.equal(translation, "翻译结果");
});

test("manual popup mode appends one compact action after the Translate for Zotero controls", () => {
  let appended = null;
  const popup = {
    querySelector: (selector) => selector === ".zoteropdftranslate-readerpopup" ? {} : null,
    append: (element) => { appended = element; },
  };
  const runtime = loadRuntime(
    () => false,
    {
      Zotero: {
        Prefs: {
          get: (key) => {
            if (key.endsWith("selectionActionMode")) return "popup";
            if (key.endsWith("selectionContentMode")) return "bilingual";
            return "";
          },
        },
      },
    },
  );
  const doc = {
    defaultView: {
      setTimeout: (callback) => { callback(); return 1; },
    },
    addEventListener: () => {},
    querySelector: (selector) => selector === ".selection-popup" ? popup : null,
    querySelectorAll: () => [{ value: "翻译结果" }],
    createElement: () => ({
      id: "",
      type: "",
      textContent: "",
      title: "",
      style: {},
      addEventListener: () => {},
    }),
  };

  runtime.renderTextSelectionPopup({
    reader: { itemID: 1 },
    doc,
    params: { annotation: { text: "source text" } },
    append: () => {
      throw new Error("popup coexistence mode should not preempt the shared append order");
    },
  });

  assert.equal(appended?.id, "literaturemind-reader-action");
  assert.equal(appended?.textContent, "发送双语到 LM");
});

test("recognizes only the PDF selection shortcut Ctrl or Cmd plus Shift plus M", () => {
  const runtime = loadRuntime(() => false);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: true,
    key: "m",
  }), true);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: false,
    metaKey: true,
    altKey: false,
    shiftKey: true,
    key: "M",
  }), true);
  assert.equal(runtime.isSelectionShortcut({
    ctrlKey: true,
    metaKey: false,
    altKey: true,
    shiftKey: true,
    key: "m",
  }), false);
});

test("keeps the current reader selection available after a successful send", () => {
  assert.doesNotMatch(
    source,
    /stopTranslationCapture\(\);\s*lastReaderSelection = null;\s*notify\(/,
  );
  assert.match(source, /Zotero\.Prefs\.set\(SELECTION_CONTENT_MODE_PREF/);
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

test("resolves an existing LiteratureMind paper before asking for a target", () => {
  assert.match(source, /\/v1\/papers\/\$\{encodeURIComponent\(item\.key\)\}\/status/);
  assert.match(source, /if \(paperStatus\.imported\)/);
  assert.match(source, /chooseExistingPaper\(window, paperStatus, content\)/);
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
