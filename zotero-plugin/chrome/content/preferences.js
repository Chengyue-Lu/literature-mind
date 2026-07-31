"use strict";

var LiteratureMindPreferences = {
  initialized: false,
  lastState: null,
  get bridge() {
    return Zotero.LiteratureMindBridge;
  },

  async init() {
    if (this.initialized) return;
    const pairButton = document.getElementById("literaturemind-pref-pair");
    if (!pairButton) return;
    this.initialized = true;

    pairButton.addEventListener("command", () => this.pair());
    document.getElementById("literaturemind-pref-refresh").addEventListener("command", () => this.refresh());
    document.getElementById("literaturemind-pref-disconnect").addEventListener("command", () => this.disconnect());
    document.getElementById("literaturemind-pref-save-token").addEventListener("click", () => this.saveToken());
    document.getElementById("literaturemind-pref-content-mode").addEventListener("change", (event) => {
      this.bridge.updatePreference("selectionContentMode", event.target.value);
    });
    document.getElementById("literaturemind-pref-action-mode").addEventListener("change", (event) => {
      this.bridge.updatePreference("selectionActionMode", event.target.value);
    });
    await this.refresh();
  },

  setBusy(busy) {
    for (const id of ["literaturemind-pref-pair", "literaturemind-pref-refresh", "literaturemind-pref-disconnect", "literaturemind-pref-save-token"]) {
      document.getElementById(id).disabled = busy || (id === "literaturemind-pref-disconnect" && !this.lastState?.hasToken);
    }
  },

  showMessage(message, error = false) {
    const element = document.getElementById("literaturemind-pref-message");
    element.textContent = message || "";
    element.classList.toggle("is-error", error);
  },

  render(state) {
    this.lastState = state;
    const status = document.getElementById("literaturemind-pref-status");
    const dot = document.getElementById("literaturemind-pref-status-dot");
    status.textContent = state.connected ? "插件已连接" : state.hasToken ? "凭据已保存，LiteratureMind 未响应" : "插件未连接";
    dot.classList.toggle("is-connected", state.connected);
    document.getElementById("literaturemind-pref-disconnect").disabled = !state.hasToken;
    document.getElementById("literaturemind-pref-content-mode").value = state.selectionContentMode;
    document.getElementById("literaturemind-pref-action-mode").value = state.selectionActionMode;
    document.getElementById("literaturemind-pref-version").textContent = `插件版本 ${state.version}`;
  },

  async refresh() {
    this.setBusy(true);
    this.showMessage("");
    try {
      this.render(await this.bridge.getPreferencesState());
    } catch (error) {
      this.showMessage(error instanceof Error ? error.message : String(error), true);
    } finally {
      this.setBusy(false);
    }
  },

  async pair() {
    this.setBusy(true);
    this.showMessage("正在连接 LiteratureMind…");
    try {
      const state = await this.bridge.pairAutomatically();
      this.render(state);
      this.showMessage("连接成功。以后无需复制令牌。");
    } catch (error) {
      this.showMessage(error instanceof Error ? error.message : String(error), true);
    } finally {
      this.setBusy(false);
    }
  },

  async saveToken() {
    const input = document.getElementById("literaturemind-pref-token");
    this.setBusy(true);
    this.showMessage("正在验证令牌…");
    try {
      const state = await this.bridge.saveManualToken(input.value);
      input.value = "";
      this.render(state);
      this.showMessage("手动令牌已验证并保存。");
    } catch (error) {
      this.showMessage(error instanceof Error ? error.message : String(error), true);
    } finally {
      this.setBusy(false);
    }
  },

  async disconnect() {
    this.bridge.disconnect();
    this.showMessage("已清除本机插件凭据。");
    await this.refresh();
  },
};

function initializeLiteratureMindPreferences() {
  void LiteratureMindPreferences.init();
}

function handleLiteratureMindPreferencePaneLoad(event) {
  if (event.target?.id !== "literaturemind-preferences") return;
  document.removeEventListener(
    "load",
    handleLiteratureMindPreferencePaneLoad,
    true,
  );
  initializeLiteratureMindPreferences();
}

// Zotero 9 executes registered scripts before attaching the XUL fragment, then
// dispatches a load event from the mounted pane root. Listen in the capture
// phase so initialization stays inside this pane sandbox instead of relying on
// an inline handler evaluated in the preferences window scope.
document.addEventListener("load", handleLiteratureMindPreferencePaneLoad, true);
