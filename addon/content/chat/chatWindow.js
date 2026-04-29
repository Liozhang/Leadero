/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var LeaderoReact;

async function onLoad() {
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  window.addEventListener("keydown", function (event) {
    var isMac = Zotero.isMac;
    var isClose = isMac
      ? (event.key === "w" && event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey)
      : (event.key === "w" && event.ctrlKey && !event.altKey && !event.shiftKey);
    if (isClose) {
      event.preventDefault();
      window.close();
    }
  });

  var sessionInfo = window.__leaderoSession || {};
  var sessionId = sessionInfo.sessionId || "(empty)";
  var soulId = sessionInfo.soulId || "(empty)";

  var container = document.getElementById("leadero-pane-chat");
  if (!container) return;

  function tryRender() {
    LeaderoReact = mainWindow.LeaderoReact;
    if (!LeaderoReact || typeof LeaderoReact.renderChatWindow !== "function") return;

    try {
      // Bridge transport: React bundle runs in mainWindow's JS context,
      // but ChatWindowBridge sets __bridgeTransport on this chat window.
      // Store transports per-session to avoid cross-window contamination
      // when multiple chat windows are open simultaneously.
      if (window.__bridgeTransport && mainWindow) {
        if (!mainWindow.__bridgeTransports) mainWindow.__bridgeTransports = {};
        mainWindow.__bridgeTransports[sessionId] = window.__bridgeTransport;
        mainWindow.__bridgeTransport = window.__bridgeTransport;
      }
      if (window.leaderoAPI && mainWindow) {
        if (!mainWindow.__leaderoAPIs) mainWindow.__leaderoAPIs = {};
        mainWindow.__leaderoAPIs[sessionId] = window.leaderoAPI;
        mainWindow.leaderoAPI = window.leaderoAPI;
      }

      LeaderoReact.renderChatWindow(container, { sessionId: sessionId, soulId: soulId });
    } catch (e) {
      container.innerHTML = '<div style="padding:20px;color:red;">React render error: ' + e.message
        + '<br><pre>' + (e.stack || '') + '</pre></div>';
    }
  }

  var mainWindow = Zotero.getMainWindow();
  if (mainWindow && mainWindow.LeaderoReact) {
    tryRender();
  } else {
    var attempts = 0;
    var poll = setInterval(function () {
      mainWindow = Zotero.getMainWindow();
      if (mainWindow && mainWindow.LeaderoReact
          && typeof mainWindow.LeaderoReact.renderChatWindow === "function") {
        clearInterval(poll);
        tryRender();
      }
      attempts++;
      if (attempts > 100) clearInterval(poll);
    }, 200);
  }
}

function onUnload() {
  try {
    if (LeaderoReact && typeof LeaderoReact.unmountFromElement === "function") {
      var container = document.getElementById("leadero-pane-chat");
      if (container) LeaderoReact.unmountFromElement(container);
    }
  } catch (e) {}
  LeaderoReact = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
