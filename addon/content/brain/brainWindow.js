/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

// Load shared window bootstrap factory (eliminates ~200 lines of copy-paste)
var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js",
  window
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-brain-iframe-container",
  htmlPath:         "chrome://leadero/content/brain/brain.html",
  initMessageType:  "leadero-brain-init",
  readyMessageType: "leadero-brain-ready",
  bridgeGlobal:     "__brainBridge",
  destroyedGlobal:  "__brainDestroyed",
  iframeId:         "leadero-brain-iframe",
  windowTitleKey:   "leadero-brain-window.title",
  windowDisplayName: "Brain"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
