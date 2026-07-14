/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

// Load shared window bootstrap factory (eliminates ~200 lines of copy-paste)
var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-research-iframe-container",
  htmlPath:         "chrome://leadero/content/research/research.html",
  initMessageType:  "leadero-research-init",
  readyMessageType: "leadero-research-ready",
  bridgeGlobal:     "__researchBridge",
  destroyedGlobal:  "__researchDestroyed",
  iframeId:         "leadero-research-iframe",
  windowTitleKey:   "leadero-research-window.title",
  windowDisplayName: "Research"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
