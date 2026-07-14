/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-literature-iframe-container",
  htmlPath:         "chrome://leadero/content/literature-search/literature-search.html",
  initMessageType:  "leadero-literature-search-init",
  readyMessageType: "leadero-literature-search-ready",
  bridgeGlobal:     "__literatureSearchBridge",
  destroyedGlobal:  "__literatureDestroyed",
  iframeId:         "leadero-literature-iframe",
  windowTitleKey:   "leadero-literature-search-window.title",
  windowDisplayName: "Literature Search"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
