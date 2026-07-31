const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(
  path.join(__dirname, "..", "chrome", "content", "preferences.js"),
  "utf8",
);

test("initializes after Zotero attaches the preference pane fragment", async () => {
  const listeners = new Map();
  const elements = new Map();
  const documentListeners = new Map();
  let mounted = false;
  const element = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        id,
        classList: { toggle() {} },
        addEventListener(type, listener) {
          listeners.set(`${id}:${type}`, listener);
        },
        disabled: false,
        textContent: "",
        value: "",
      });
    }
    return elements.get(id);
  };
  const state = {
    version: "0.2.3",
    connected: true,
    hasToken: true,
    selectionActionMode: "compatible",
    selectionContentMode: "original",
  };
  const sandbox = {
    document: {
      getElementById: (id) => mounted ? element(id) : null,
      addEventListener(type, listener, capture) {
        documentListeners.set(`${type}:${capture}`, listener);
      },
      removeEventListener(type, listener, capture) {
        const key = `${type}:${capture}`;
        if (documentListeners.get(key) === listener) documentListeners.delete(key);
      },
    },
    Zotero: {
      LiteratureMindBridge: {
        disconnect() {},
        getPreferencesState: async () => state,
        pairAutomatically: async () => state,
        saveManualToken: async () => state,
        updatePreference() {},
      },
    },
  };

  vm.runInNewContext(source, sandbox);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.size, 0);
  assert.equal(sandbox.LiteratureMindPreferences.initialized, false);
  assert.equal(typeof documentListeners.get("load:true"), "function");

  mounted = true;
  documentListeners.get("load:true")({
    target: { id: "another-preference-pane" },
  });
  assert.equal(sandbox.LiteratureMindPreferences.initialized, false);
  documentListeners.get("load:true")({
    target: { id: "literaturemind-preferences" },
  });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(element("literaturemind-pref-status").textContent, "插件已连接");
  assert.equal(element("literaturemind-pref-version").textContent, "插件版本 0.2.3");
  assert.equal(typeof listeners.get("literaturemind-pref-refresh:command"), "function");
  assert.equal(documentListeners.has("load:true"), false);
  assert.equal(typeof sandbox.setTimeout, "undefined");
});
