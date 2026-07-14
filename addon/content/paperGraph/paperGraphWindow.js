/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-pg-iframe-container",
  htmlPath:         "chrome://leadero/content/paperGraph/paper-graph.html",
  initMessageType:  "leadero-paper-graph-init",
  readyMessageType: "leadero-paper-graph-ready",
  bridgeGlobal:     "__pgBridge",
  destroyedGlobal:  "__pgDestroyed",
  iframeId:         "leadero-pg-iframe",
  windowTitleKey:   "leadero-pg-window.title",
  windowDisplayName: "Paper Graph",
  extraInitPayload: function () {
    return { seedItemId: window.__leaderoSeedItemId || null };
  }
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
