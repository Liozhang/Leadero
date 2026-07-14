/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-semantic-iframe-container",
  htmlPath:         "chrome://leadero/content/semantic/semantic.html",
  initMessageType:  "leadero-semantic-init",
  readyMessageType: "leadero-semantic-ready",
  bridgeGlobal:     "__semanticBridge",
  destroyedGlobal:  "__semanticDestroyed",
  iframeId:         "leadero-semantic-iframe",
  windowTitleKey:   "leadero-semantic-search-window.title",
  windowDisplayName: "Semantic Search"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
