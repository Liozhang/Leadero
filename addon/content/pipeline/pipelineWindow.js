/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var { Services } = ChromeUtils.importESModule("resource://gre/modules/Services.jsm");
Services.scriptloader.loadSubScript(
  "chrome://leadero/content/shared/windowFactory.js"
);

var leaderoWindow = LeaderoWindowFactory.create({
  iframeContainerId: "leadero-pipeline-iframe-container",
  htmlPath:         "chrome://leadero/content/pipeline/pipeline.html",
  initMessageType:  "leadero-pipeline-init",
  readyMessageType: "leadero-pipeline-ready",
  bridgeGlobal:     "__pipelineBridge",
  destroyedGlobal:  "__pipelineDestroyed",
  iframeId:         "leadero-pipeline-iframe",
  windowTitleKey:   "leadero-pipeline-window.title",
  windowDisplayName: "Pipeline"
});

window.addEventListener("load", leaderoWindow.onLoad, { once: true });
window.addEventListener("unload", leaderoWindow.onUnload, { once: true });
