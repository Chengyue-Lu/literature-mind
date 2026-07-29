var Runtime = this;
var Core = Runtime.LiteratureMindCore;
var PLUGIN_ID = "";
var BRIDGE_URL = "http://127.0.0.1:23120";
var TOKEN_PREF = "extensions.literaturemind.bridgeToken";
var LAST_TARGET_PREF = "extensions.literaturemind.lastTarget";
var LAST_ENTRY_TYPE_PREF = "extensions.literaturemind.lastEntryType";
var SELECTION_ACTION_MODE_PREF = "extensions.literaturemind.selectionActionMode";
var ITEM_MENU_ID = "literaturemind-send-item";
var TOKEN_ITEM_MENU_ID = "literaturemind-reset-token-item";
var ITEM_SEPARATOR_ID = "literaturemind-send-separator";
var TOOLS_TOKEN_MENU_ID = "literaturemind-reset-token-tools";
var TOOLS_SELECTION_MENU_ID = "literaturemind-send-selection-tools";
var TOOLS_SELECTION_MODE_MENU_ID = "literaturemind-selection-mode-tools";
var TOOLS_SEPARATOR_ID = "literaturemind-tools-separator";
var TARGET_DIALOG_URL = "chrome://literaturemind/content/target-dialog.xhtml";
var windows = new WeakMap();
var readerDocuments = new Map();
var lastReaderSelection = null;

Runtime.startup = async function ({ id }) {
  PLUGIN_ID = id;
  for (const window of Zotero.getMainWindows()) {
    Runtime.addToWindow(window);
  }
  Zotero.Reader.registerEventListener(
    "renderTextSelectionPopup",
    renderTextSelectionPopup,
    PLUGIN_ID,
  );
};

Runtime.shutdown = function () {
  for (const window of Zotero.getMainWindows()) {
    Runtime.removeFromWindow(window);
  }
  for (const [document, onKeyDown] of readerDocuments) {
    document.removeEventListener("keydown", onKeyDown, true);
  }
  readerDocuments.clear();
  lastReaderSelection = null;
  Zotero.Reader.unregisterEventListener(
    "renderTextSelectionPopup",
    renderTextSelectionPopup,
  );
};

Runtime.addToWindow = function (window) {
  const document = window.document;
  const popup = document.getElementById("zotero-itemmenu");
  const record = {};
  if (popup && !document.getElementById(ITEM_MENU_ID)) {
    const separator = createXULElement(document, "menuseparator");
    separator.id = ITEM_SEPARATOR_ID;
    const item = createXULElement(document, "menuitem");
    item.id = ITEM_MENU_ID;
    item.setAttribute("label", "发送到 LiteratureMind…");
    item.addEventListener("command", () => void sendSelectedItem(window));
    const tokenItem = createXULElement(document, "menuitem");
    tokenItem.id = TOKEN_ITEM_MENU_ID;
    tokenItem.setAttribute("label", "重设 LiteratureMind 连接令牌…");
    tokenItem.addEventListener("command", () => void resetConnectionToken(window));
    const onPopupShowing = () => {
      item.disabled = !getSelectedRegularItem(window);
    };
    popup.addEventListener("popupshowing", onPopupShowing);
    popup.append(separator, item, tokenItem);
    Object.assign(record, { popup, onPopupShowing });
  }

  const toolsPopup = document.getElementById("menu_ToolsPopup");
  if (toolsPopup && !document.getElementById(TOOLS_TOKEN_MENU_ID)) {
    const toolsSeparator = createXULElement(document, "menuseparator");
    toolsSeparator.id = TOOLS_SEPARATOR_ID;
    const toolsSelectionItem = createXULElement(document, "menuitem");
    toolsSelectionItem.id = TOOLS_SELECTION_MENU_ID;
    toolsSelectionItem.setAttribute(
      "label",
      "发送当前 PDF 划线到 LiteratureMind… (Ctrl+Alt+M)",
    );
    toolsSelectionItem.addEventListener(
      "command",
      () => void sendLastReaderSelection(window),
    );
    const toolsSelectionModeItem = createXULElement(document, "menuitem");
    toolsSelectionModeItem.id = TOOLS_SELECTION_MODE_MENU_ID;
    toolsSelectionModeItem.setAttribute("label", "LiteratureMind PDF 划线入口设置…");
    toolsSelectionModeItem.addEventListener(
      "command",
      () => configureSelectionActionMode(window),
    );
    const toolsTokenItem = createXULElement(document, "menuitem");
    toolsTokenItem.id = TOOLS_TOKEN_MENU_ID;
    toolsTokenItem.setAttribute("label", "LiteratureMind 连接设置…");
    toolsTokenItem.addEventListener("command", () => void resetConnectionToken(window));
    const onToolsPopupShowing = () => {
      toolsSelectionItem.disabled = !lastReaderSelection;
    };
    toolsPopup.addEventListener("popupshowing", onToolsPopupShowing);
    toolsPopup.append(
      toolsSeparator,
      toolsSelectionItem,
      toolsSelectionModeItem,
      toolsTokenItem,
    );
    Object.assign(record, { toolsPopup, onToolsPopupShowing });
  }

  if (Object.keys(record).length) windows.set(window, record);
};

Runtime.removeFromWindow = function (window) {
  const record = windows.get(window);
  if (record) {
    record.popup?.removeEventListener("popupshowing", record.onPopupShowing);
    record.toolsPopup?.removeEventListener(
      "popupshowing",
      record.onToolsPopupShowing,
    );
    windows.delete(window);
  }
  window.document.getElementById(ITEM_MENU_ID)?.remove();
  window.document.getElementById(TOKEN_ITEM_MENU_ID)?.remove();
  window.document.getElementById(ITEM_SEPARATOR_ID)?.remove();
  window.document.getElementById(TOOLS_SELECTION_MENU_ID)?.remove();
  window.document.getElementById(TOOLS_SELECTION_MODE_MENU_ID)?.remove();
  window.document.getElementById(TOOLS_TOKEN_MENU_ID)?.remove();
  window.document.getElementById(TOOLS_SEPARATOR_ID)?.remove();
};

function createXULElement(document, name) {
  return document.createXULElement
    ? document.createXULElement(name)
    : document.createElement(name);
}

function getSelectedRegularItem(window) {
  const selected = window.ZoteroPane?.getSelectedItems?.() ?? [];
  if (selected.length !== 1) return null;
  const item = selected[0];
  if (item?.isRegularItem?.()) return item;
  if (item?.parentID) {
    const parent = Zotero.Items.get(item.parentID);
    if (parent?.isRegularItem?.()) return parent;
  }
  return null;
}

function getReaderRegularItem(reader) {
  const attachment = Zotero.Items.get(reader.itemID);
  if (!attachment) return null;
  if (attachment.isRegularItem?.()) return attachment;
  if (!attachment.parentID) return null;
  const parent = Zotero.Items.get(attachment.parentID);
  return parent?.isRegularItem?.() ? parent : null;
}

async function sendSelectedItem(window) {
  try {
    const item = getSelectedRegularItem(window);
    if (!item) throw new Error("请只选择一条文献后再发送");
    const target = await chooseTarget(window);
    if (!target) return;
    await request(window, "/v1/papers", {
      method: "POST",
      body: Core.buildPaperPayload(item.key, target),
    });
    notify("已发送到 LiteratureMind", item.getField("title") || "文献");
  } catch (error) {
    showError(window, error);
  }
}

function getSelectionActionMode() {
  const mode = String(
    Zotero.Prefs.get(SELECTION_ACTION_MODE_PREF, true) || "",
  ).trim();
  return mode === "popup" ? "popup" : "compatible";
}

function isSelectionShortcut(event) {
  return (
    (event.ctrlKey || event.metaKey) &&
    event.altKey &&
    !event.shiftKey &&
    String(event.key || "").toLowerCase() === "m"
  );
}

function rememberReaderSelection(reader, doc, annotation) {
  lastReaderSelection = {
    reader,
    annotation: {
      text: String(annotation?.text ?? ""),
      comment: String(annotation?.comment ?? ""),
      pageLabel: String(annotation?.pageLabel ?? ""),
      key: String(annotation?.key ?? ""),
    },
  };
  if (readerDocuments.has(doc)) return;
  const onKeyDown = (event) => {
    if (!isSelectionShortcut(event) || !lastReaderSelection) return;
    event.preventDefault();
    event.stopPropagation();
    void sendLastReaderSelection(Zotero.getMainWindow());
  };
  doc.addEventListener("keydown", onKeyDown, true);
  readerDocuments.set(doc, onKeyDown);
}

function configureSelectionActionMode(window) {
  const currentMode = getSelectionActionMode();
  const selectedIndex = selectPrompt(
    window,
    "LiteratureMind PDF 划线入口",
    "兼容模式不会占用翻译插件的结果区域，仍可通过工具菜单或 Ctrl+Alt+M 发送。",
    [
      "兼容模式（推荐：工具菜单 + Ctrl+Alt+M）",
      "选区弹窗按钮（可能与翻译插件冲突）",
    ],
    currentMode === "popup" ? 1 : 0,
  );
  if (selectedIndex === null) return;
  const mode = selectedIndex === 1 ? "popup" : "compatible";
  Zotero.Prefs.set(SELECTION_ACTION_MODE_PREF, mode, true);
  notify(
    "PDF 划线入口已更新",
    mode === "popup"
      ? "下一次选中文字时显示 LiteratureMind 按钮"
      : "使用工具菜单或 Ctrl+Alt+M 发送当前划线",
  );
}

async function sendLastReaderSelection(window) {
  if (!lastReaderSelection) {
    showError(window, new Error("请先在 PDF 阅读器中选中一段文字"));
    return;
  }
  const selection = lastReaderSelection;
  try {
    const item = getReaderRegularItem(selection.reader);
    if (!item) throw new Error("无法定位当前 PDF 对应的文献条目");
    const target = await chooseTarget(window);
    if (!target) return;
    const entryType = chooseEntryType(window);
    if (!entryType) return;
    await request(window, "/v1/excerpts", {
      method: "POST",
      body: Core.buildExcerptPayload(
        item.key,
        target,
        selection.annotation,
        entryType,
      ),
    });
    lastReaderSelection = null;
    notify("划线已发送到 LiteratureMind", item.getField("title") || "文献");
  } catch (error) {
    showError(window, error);
  }
}

function renderTextSelectionPopup({ reader, doc, params, append }) {
  const text = String(params?.annotation?.text ?? "").trim();
  if (!text) return;
  rememberReaderSelection(reader, doc, params.annotation);
  if (getSelectionActionMode() !== "popup") return;
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = "发送到 LiteratureMind";
  button.title = "将当前划线作为关键条目发送";
  Object.assign(button.style, {
    margin: "4px",
    padding: "6px 10px",
    border: "1px solid #6f9f7d",
    borderRadius: "7px",
    color: "#dcebe0",
    background: "#1d3426",
    cursor: "pointer",
    fontSize: "12px",
  });
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "发送中…";
    await sendLastReaderSelection(Zotero.getMainWindow());
    button.disabled = false;
    button.textContent = lastReaderSelection ? "发送到 LiteratureMind" : "已发送";
  });
  append(button);
}

async function chooseTarget(window) {
  const projects = await request(window, "/v1/targets", { method: "GET" });
  const targetTree = Core.buildTargetTree(projects);
  if (!targetTree.length) throw new Error("LiteratureMind 中没有可用项目");
  const lastTarget = Zotero.Prefs.get(LAST_TARGET_PREF, true) || "";
  const dialogData = {
    projects: targetTree,
    lastTarget,
    result: null,
  };
  window.openDialog(
    TARGET_DIALOG_URL,
    "literaturemind-target-dialog",
    "chrome,modal,centerscreen,resizable,width=540,height=620",
    dialogData,
  );
  if (!dialogData.result) return null;
  const target = Core.flattenTargets(projects).find(
    (candidate) => targetKey(candidate) === targetKey(dialogData.result),
  );
  if (!target) throw new Error("所选项目或模块已不存在，请重新选择");
  Zotero.Prefs.set(LAST_TARGET_PREF, targetKey(target), true);
  return target;
}

function chooseEntryType(window) {
  const options = [
    ["reference_idea", "参考思想"],
    ["conclusion", "核心结论"],
    ["method", "方法"],
    ["data", "数据与证据"],
    ["limitation", "局限与待解决问题"],
    ["question", "研究问题"],
  ];
  const lastType = Zotero.Prefs.get(LAST_ENTRY_TYPE_PREF, true) || "reference_idea";
  const selectedIndex = selectPrompt(
    window,
    "发送划线",
    "保存为哪类关键条目？",
    options.map(([, label]) => label),
    Math.max(0, options.findIndex(([value]) => value === lastType)),
  );
  if (selectedIndex === null) return null;
  const entryType = options[selectedIndex][0];
  Zotero.Prefs.set(LAST_ENTRY_TYPE_PREF, entryType, true);
  return entryType;
}

function selectPrompt(window, title, message, labels, initialIndex) {
  const selected = {
    value: Math.max(0, Math.min(initialIndex, labels.length - 1)),
  };
  const accepted = Services.prompt.select(
    window,
    title,
    message,
    labels,
    selected,
  );
  return accepted ? selected.value : null;
}

function targetKey(target) {
  return `${target.projectId}:${target.moduleId || ""}`;
}

function promptForToken(window, message) {
  const value = { value: "" };
  const accepted = Services.prompt.prompt(
    window,
    "连接 LiteratureMind",
    message || "请粘贴 LiteratureMind 设置页中的 Zotero 插件连接令牌：",
    value,
    null,
    {},
  );
  if (!accepted) return null;
  const token = String(value.value || "").trim();
  if (!token) throw new Error("连接令牌不能为空");
  Zotero.Prefs.set(TOKEN_PREF, token, true);
  return token;
}

function getToken(window) {
  const token = String(Zotero.Prefs.get(TOKEN_PREF, true) || "").trim();
  return token || promptForToken(window);
}

async function resetConnectionToken(window) {
  try {
    const token = promptForToken(
      window,
      "请粘贴新的 LiteratureMind 连接令牌。保存前会立即验证：",
    );
    if (!token) return;
    await request(window, "/v1/targets", {
      method: "GET",
      retryInvalidToken: false,
    });
    notify("LiteratureMind 连接已更新", "新令牌验证成功");
  } catch (error) {
    showError(window, error);
  }
}

async function request(window, path, { method, body, retryInvalidToken = true }) {
  const token = getToken(window);
  if (!token) throw new Error("已取消连接");
  let response;
  try {
    response = await fetch(`${BRIDGE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("无法连接 LiteratureMind，请确认应用已打开");
  }
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    // The bridge always returns JSON; keep a readable fallback for broken responses.
  }
  if (!response.ok) {
    if (response.status === 401) {
      Zotero.Prefs.clear(TOKEN_PREF, true);
      if (retryInvalidToken) {
        const replacement = promptForToken(
          window,
          "当前连接令牌无效。请从 LiteratureMind 设置页复制并粘贴新令牌：",
        );
        if (replacement) {
          return request(window, path, {
            method,
            body,
            retryInvalidToken: false,
          });
        }
      }
    }
    throw new Error(payload.error || `LiteratureMind 返回 HTTP ${response.status}`);
  }
  return payload;
}

function notify(headline, description) {
  try {
    const progress = new Zotero.ProgressWindow({ closeOnClick: true });
    progress.changeHeadline(headline);
    progress.addDescription(description);
    progress.show();
    progress.startCloseTimer(3500);
  } catch {
    Zotero.debug(`[LiteratureMind] ${headline}: ${description}`);
  }
}

function showError(window, error) {
  const message = error instanceof Error ? error.message : String(error);
  Zotero.debug(`[LiteratureMind] ${message}`);
  Services.prompt.alert(window, "LiteratureMind 插件", message);
}
