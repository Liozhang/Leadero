/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-tracking-iframe-container",
  htmlPath:         "chrome://leadero/content/tracking/tracking.html",
  initMessageType:  "leadero-tracking-init",
  readyMessageType: "leadero-tracking-ready",
  bridgeGlobal:     "__trackingBridge",
  destroyedGlobal:  "__trackingDestroyed",
  iframeId:         "leadero-tracking-iframe",
  windowTitleKey:   "leadero-tracking-window.title",
  windowDisplayName: "Tracking"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
