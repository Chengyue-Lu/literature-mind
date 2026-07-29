var LiteratureMindBridge;
var LiteratureMindChromeHandle;

async function startup({ id, version, rootURI }) {
  await Zotero.initializationPromise;
  const addonManagerStartup = Cc["@mozilla.org/addons/addon-manager-startup;1"]
    .getService(Ci.amIAddonManagerStartup);
  LiteratureMindChromeHandle = addonManagerStartup.registerChrome(
    Services.io.newURI(`${rootURI}manifest.json`),
    [["content", "literaturemind", "chrome/content/"]],
  );
  LiteratureMindBridge = {};
  Services.scriptloader.loadSubScript(`${rootURI}core.js`, LiteratureMindBridge);
  Services.scriptloader.loadSubScript(`${rootURI}literature-mind.js`, LiteratureMindBridge);
  await LiteratureMindBridge.startup({ id, version, rootURI });
}

function onMainWindowLoad({ window }) {
  LiteratureMindBridge?.addToWindow(window);
}

function onMainWindowUnload({ window }) {
  LiteratureMindBridge?.removeFromWindow(window);
}

function shutdown() {
  if (LiteratureMindBridge) {
    LiteratureMindBridge.shutdown();
    LiteratureMindBridge = null;
  }
  LiteratureMindChromeHandle?.destruct();
  LiteratureMindChromeHandle = null;
}

function install() {}

function uninstall() {}
