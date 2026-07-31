var Runtime = this;
var Core = Runtime.LiteratureMindCore;
var PLUGIN_ID = "";
var BRIDGE_URL = "http://127.0.0.1:23120";
var TOKEN_PREF = "extensions.literaturemind.bridgeToken";
var LAST_TARGET_PREF = "extensions.literaturemind.lastTarget";
var LAST_ENTRY_TYPE_PREF = "extensions.literaturemind.lastEntryType";
var SELECTION_ACTION_MODE_PREF = "extensions.literaturemind.selectionActionMode";
var SELECTION_CONTENT_MODE_PREF = "extensions.literaturemind.selectionContentMode";
var ITEM_MENU_ID = "literaturemind-send-item";
var TOKEN_ITEM_MENU_ID = "literaturemind-reset-token-item";
var ITEM_SEPARATOR_ID = "literaturemind-send-separator";
var TOOLS_TOKEN_MENU_ID = "literaturemind-reset-token-tools";
var TOOLS_SELECTION_MENU_ID = "literaturemind-send-selection-tools";
var TOOLS_SELECTION_MODE_MENU_ID = "literaturemind-selection-mode-tools";
var TOOLS_SELECTION_CONTENT_MENU_ID = "literaturemind-selection-content-tools";
var TOOLS_SEPARATOR_ID = "literaturemind-tools-separator";
var READER_ACTION_ID = "literaturemind-reader-action";
var TARGET_DIALOG_URL = "chrome://literaturemind/content/target-dialog.xhtml";
var SELECTION_SHORTCUT_LABEL = "Ctrl+Shift+M";
var windows = new WeakMap();
var readerDocuments = new Map();
var lastReaderSelection = null;
var translationCaptureTimer = null;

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
  stopTranslationCapture();
  for (const [document, listeners] of readerDocuments) {
    document.removeEventListener("keydown", listeners.onKeyDown, true);
    document.removeEventListener("input", listeners.onInput, true);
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
  const onSelectionShortcut = (event) => {
    handleSelectionShortcut(event, window);
  };
  window.addEventListener("keydown", onSelectionShortcut, true);
  record.onSelectionShortcut = onSelectionShortcut;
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
      `发送当前 PDF 划线到 LiteratureMind… (${SELECTION_SHORTCUT_LABEL})`,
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
    const toolsSelectionContentItem = createXULElement(document, "menuitem");
    toolsSelectionContentItem.id = TOOLS_SELECTION_CONTENT_MENU_ID;
    toolsSelectionContentItem.setAttribute("label", "LiteratureMind PDF 划线发送内容…");
    toolsSelectionContentItem.addEventListener(
      "command",
      () => configureSelectionContentMode(window),
    );
    const toolsTokenItem = createXULElement(document, "menuitem");
    toolsTokenItem.id = TOOLS_TOKEN_MENU_ID;
    toolsTokenItem.setAttribute("label", "LiteratureMind 连接设置…");
    toolsTokenItem.addEventListener("command", () => void resetConnectionToken(window));
    const onToolsPopupShowing = () => {
      toolsSelectionItem.disabled = !lastReaderSelection;
      toolsSelectionItem.setAttribute(
        "label",
        `发送当前 PDF 划线到 LiteratureMind… (${SELECTION_SHORTCUT_LABEL})`,
      );
      toolsSelectionContentItem.setAttribute(
        "label",
        `LiteratureMind PDF 划线内容：${selectionContentModeLabel(getSelectionContentMode())}…`,
      );
    };
    toolsPopup.addEventListener("popupshowing", onToolsPopupShowing);
    toolsPopup.append(
      toolsSeparator,
      toolsSelectionItem,
      toolsSelectionModeItem,
      toolsSelectionContentItem,
      toolsTokenItem,
    );
    Object.assign(record, { toolsPopup, onToolsPopupShowing });
  }

  if (Object.keys(record).length) windows.set(window, record);
};

Runtime.removeFromWindow = function (window) {
  const record = windows.get(window);
  if (record) {
    window.removeEventListener("keydown", record.onSelectionShortcut, true);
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
  window.document.getElementById(TOOLS_SELECTION_CONTENT_MENU_ID)?.remove();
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
    const choice = await chooseTarget(window);
    if (!choice) return;
    await request(window, "/v1/papers", {
      method: "POST",
      body: Core.buildPaperPayload(item.key, choice.target),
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

function getSelectionContentMode() {
  const mode = String(
    Zotero.Prefs.get(SELECTION_CONTENT_MODE_PREF, true) || "",
  ).trim();
  return ["translation", "bilingual"].includes(mode) ? mode : "original";
}

function selectionContentModeLabel(mode) {
  if (mode === "translation") return "译文";
  if (mode === "bilingual") return "双语";
  return "原文";
}

function isSelectionShortcut(event) {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.shiftKey &&
    String(event.key || "").toLowerCase() === "m"
  );
}

function handleSelectionShortcut(event, window) {
  if (!isSelectionShortcut(event) || !lastReaderSelection || event.repeat) return;
  event.preventDefault();
  event.stopPropagation();
  void sendLastReaderSelection(window);
}

function rememberReaderSelection(reader, doc, annotation) {
  stopTranslationCapture();
  lastReaderSelection = {
    reader,
    doc,
    translation: "",
    annotation: {
      text: String(annotation?.text ?? ""),
      comment: String(annotation?.comment ?? ""),
      pageLabel: String(annotation?.pageLabel ?? ""),
      key: String(annotation?.key ?? ""),
    },
  };
  captureTranslation(lastReaderSelection);
  startTranslationCapture(lastReaderSelection);
  if (readerDocuments.has(doc)) return;
  const onKeyDown = (event) => {
    handleSelectionShortcut(event, Zotero.getMainWindow());
  };
  const onInput = () => {
    if (lastReaderSelection?.doc === doc) captureTranslation(lastReaderSelection);
  };
  doc.addEventListener("keydown", onKeyDown, true);
  doc.addEventListener("input", onInput, true);
  readerDocuments.set(doc, { onKeyDown, onInput });
}

function readTranslationFromDocument(doc, original) {
  const nodes = Array.from(doc?.querySelectorAll?.(
    ".zoteropdftranslate-popup-textarea, [translate-task-id] textarea",
  ) || []);
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const value = String(nodes[index]?.value ?? nodes[index]?.textContent ?? "").trim();
    if (value && value !== String(original || "").trim()) return value;
  }
  return "";
}

function captureTranslation(selection) {
  if (!selection?.doc) return "";
  const translation = readTranslationFromDocument(
    selection.doc,
    selection.annotation?.text,
  );
  if (translation) selection.translation = translation;
  return selection.translation || "";
}

function stopTranslationCapture() {
  if (translationCaptureTimer === null) return;
  const scheduler = lastReaderSelection?.doc?.defaultView || Runtime;
  scheduler?.clearInterval?.(translationCaptureTimer);
  translationCaptureTimer = null;
}

function startTranslationCapture(selection) {
  const scheduler = selection?.doc?.defaultView || Runtime;
  if (typeof scheduler?.setInterval !== "function") return;
  let attempts = 0;
  translationCaptureTimer = scheduler.setInterval(() => {
    attempts += 1;
    if (lastReaderSelection !== selection || attempts >= 120) {
      stopTranslationCapture();
      return;
    }
    captureTranslation(selection);
  }, 250);
}

function configureSelectionActionMode(window) {
  const currentMode = getSelectionActionMode();
  const selectedIndex = selectPrompt(
    window,
    "LiteratureMind PDF 划线入口",
    "兼容模式不改动翻译结果区域；弹窗按钮会等待翻译控件建立后再加入，但仍建议按需开启。",
    [
      `兼容模式（推荐：工具菜单 + ${SELECTION_SHORTCUT_LABEL}）`,
      "翻译结果后的紧凑发送按钮（手动开启）",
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
      : `使用工具菜单或 ${SELECTION_SHORTCUT_LABEL} 发送当前划线`,
  );
}

function configureSelectionContentMode(window) {
  const modes = ["original", "translation", "bilingual"];
  const selectedIndex = selectPrompt(
    window,
    "LiteratureMind PDF 划线内容",
    "选择发送到关键条目的文字。译文由 Translate for Zotero 当前结果读取，不修改其设置。",
    [
      "原文（默认，始终可用）",
      "译文（需要翻译结果已显示）",
      "原文 + 译文（双语并列）",
    ],
    Math.max(0, modes.indexOf(getSelectionContentMode())),
  );
  if (selectedIndex === null) return;
  const mode = modes[selectedIndex];
  Zotero.Prefs.set(SELECTION_CONTENT_MODE_PREF, mode, true);
  notify(
    "PDF 划线内容已更新",
    `以后默认发送${selectionContentModeLabel(mode)}；可随时从工具菜单修改`,
  );
}

async function sendLastReaderSelection(window) {
  if (!lastReaderSelection) {
    showError(window, new Error("请先在 PDF 阅读器中选中一段文字"));
    return;
  }
  const selection = lastReaderSelection;
  try {
    const originalText = selection.annotation.text;
    const translationText = captureTranslation(selection);
    const item = getReaderRegularItem(selection.reader);
    if (!item) throw new Error("无法定位当前 PDF 对应的文献条目");
    const content = {
      originalText,
      translationText,
      contentMode: getSelectionContentMode(),
    };
    const paperStatus = await request(
      window,
      `/v1/papers/${encodeURIComponent(item.key)}/status`,
      { method: "GET" },
    );
    let target = null;
    let contentMode;
    let entryType;
    if (paperStatus.imported) {
      const choice = await chooseExistingPaper(window, paperStatus, content);
      if (!choice) return;
      contentMode = choice.contentMode;
      entryType = choice.entryType;
    } else {
      const choice = await chooseTarget(window, content);
      if (!choice) return;
      target = choice.target;
      contentMode = choice.contentMode;
      entryType = choice.entryType;
    }
    const selectedText = Core.selectExcerptText(
      originalText,
      translationText,
      contentMode,
    );
    await request(window, "/v1/excerpts", {
      method: "POST",
      body: Core.buildExcerptPayload(
        item.key,
        target,
        { ...selection.annotation, text: selectedText },
        entryType,
      ),
    });
    stopTranslationCapture();
    Zotero.Prefs.set(SELECTION_CONTENT_MODE_PREF, contentMode, true);
    Zotero.Prefs.set(LAST_ENTRY_TYPE_PREF, entryType, true);
    notify(
      `划线（${selectionContentModeLabel(contentMode)}）已发送到 LiteratureMind`,
      item.getField("title") || "文献",
    );
  } catch (error) {
    showError(window, error);
  }
}

function renderTextSelectionPopup({ reader, doc, params }) {
  const text = String(params?.annotation?.text ?? "").trim();
  if (!text) return;
  rememberReaderSelection(reader, doc, params.annotation);
  if (getSelectionActionMode() !== "popup") return;
  installReaderAction(doc);
}

function installReaderAction(doc) {
  const scheduler = doc?.defaultView || Runtime;
  const install = (attempt) => {
    const popup = doc.querySelector?.(".selection-popup");
    if (!popup) {
      if (attempt < 12) scheduler?.setTimeout?.(() => install(attempt + 1), 60);
      return;
    }
    if (popup.querySelector?.(`#${READER_ACTION_ID}`)) return;
    const translateUi = popup.querySelector?.(".zoteropdftranslate-readerpopup");
    if (!translateUi && attempt < 8) {
      scheduler?.setTimeout?.(() => install(attempt + 1), 60);
      return;
    }
  const button = doc.createElement("button");
  button.id = READER_ACTION_ID;
  button.type = "button";
  const updateLabel = () => {
    const label = selectionContentModeLabel(getSelectionContentMode());
    button.textContent = `发送${label}到 LM`;
    button.title = `当前发送${label}；右键可切换原文、译文或双语`;
  };
  updateLabel();
  Object.assign(button.style, {
    display: "block",
    width: "calc(100% - 8px)",
    margin: "6px 4px 4px",
    padding: "5px 9px",
    border: "1px solid #6f9f7d",
    borderRadius: "5px",
    color: "#dcebe0",
    background: "#1d3426",
    cursor: "pointer",
    fontSize: "12px",
  });
  button.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    configureSelectionContentMode(Zotero.getMainWindow());
    updateLabel();
  });
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = "发送中…";
    await sendLastReaderSelection(Zotero.getMainWindow());
    button.disabled = false;
    if (lastReaderSelection) updateLabel();
    else button.textContent = "已发送";
  });
    popup.append(button);
  };
  scheduler?.setTimeout ? scheduler.setTimeout(() => install(0), 0) : install(0);
}

async function chooseTarget(window, content = null) {
  const projects = await request(window, "/v1/targets", { method: "GET" });
  const targetTree = Core.buildTargetTree(projects);
  if (!targetTree.length) throw new Error("LiteratureMind 中没有可用项目");
  const lastTarget = Zotero.Prefs.get(LAST_TARGET_PREF, true) || "";
  const dialogData = {
    projects: targetTree,
    lastTarget,
    content,
    contentMode: content?.contentMode || "original",
    entryType: Zotero.Prefs.get(LAST_ENTRY_TYPE_PREF, true) || "reference_idea",
    result: null,
  };
  window.openDialog(
    TARGET_DIALOG_URL,
    "literaturemind-target-dialog",
    content
      ? "chrome,modal,centerscreen,resizable,width=660,height=760"
      : "chrome,modal,centerscreen,resizable,width=540,height=620",
    dialogData,
  );
  if (!dialogData.result) return null;
  const target = Core.flattenTargets(projects).find(
    (candidate) => targetKey(candidate) === targetKey(dialogData.result),
  );
  if (!target) throw new Error("所选项目或模块已不存在，请重新选择");
  Zotero.Prefs.set(LAST_TARGET_PREF, targetKey(target), true);
  return {
    target,
    contentMode: content ? dialogData.contentMode : "original",
    entryType: content ? dialogData.entryType : null,
  };
}

async function chooseExistingPaper(window, paperStatus, content) {
  const dialogData = {
    projects: [],
    directPaper: {
      paperId: paperStatus.paperId,
      paperTitle: paperStatus.paperTitle,
    },
    content,
    contentMode: content?.contentMode || "original",
    entryType: Zotero.Prefs.get(LAST_ENTRY_TYPE_PREF, true) || "reference_idea",
    confirmed: false,
  };
  window.openDialog(
    TARGET_DIALOG_URL,
    "literaturemind-existing-paper-dialog",
    "chrome,modal,centerscreen,resizable,width=660,height=560",
    dialogData,
  );
  return dialogData.confirmed
    ? { contentMode: dialogData.contentMode, entryType: dialogData.entryType }
    : null;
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
