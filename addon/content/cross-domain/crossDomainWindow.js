/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-cross-domain-iframe-container",
  htmlPath:         "chrome://leadero/content/cross-domain/cross-domain.html",
  initMessageType:  "leadero-cross-domain-init",
  readyMessageType: "leadero-cross-domain-ready",
  bridgeGlobal:     "__crossDomainBridge",
  destroyedGlobal:  "__crossDomainDestroyed",
  iframeId:         "leadero-cross-domain-iframe",
  windowTitleKey:   "leadero-cross-domain-window.title",
  windowDisplayName: "Cross-Domain Discovery"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
