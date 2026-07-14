/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-discovery-iframe-container",
  htmlPath:         "chrome://leadero/content/discovery/discovery.html",
  initMessageType:  "leadero-discovery-init",
  readyMessageType: "leadero-discovery-ready",
  bridgeGlobal:     "__discoveryBridge",
  destroyedGlobal:  "__discoveryDestroyed",
  iframeId:         "leadero-discovery-iframe",
  windowTitleKey:   "leadero-discovery-window.title",
  windowDisplayName: "Discovery"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
