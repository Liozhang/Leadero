/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

// Load shared window bootstrap factory (eliminates ~200 lines of copy-paste)
var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js",
  window
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-usage-iframe-container",
  htmlPath:         "chrome://leadero/content/usage/usage.html",
  initMessageType:  "leadero-usage-init",
  readyMessageType: "leadero-usage-ready",
  bridgeGlobal:     "__usageBridge",
  destroyedGlobal:  "__usageDestroyed",
  iframeId:         "leadero-usage-iframe",
  windowTitleKey:   "leadero-usage-window.title",
  windowDisplayName: "Usage",
  extraInitPayload: { initialTab: window.__initialTab || null }
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
