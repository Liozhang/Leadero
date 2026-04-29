/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var LeaderoReact;
var root;

async function onLoad() {
  // Wait for Zotero initialization (exact beaver pattern)
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  // Register UI properties for font size and UI density (exact beaver pattern)
  Zotero.UIProperties.registerRoot(document.documentElement);

  // Load CSS via <link> element (beaver pattern — more reliable than <?xml-stylesheet?>)
  var cssFiles = [
    "chrome://leadero/content/chat/react/leadero.css",
    "chrome://leadero/content/css/markdown.css",
    "chrome://leadero/content/chat/exportDialog.css"
  ];
  for (var i = 0; i < cssFiles.length; i++) {
    var link = document.createElementNS("http://www.w3.org/1999/xhtml", "html:link");
    link.rel = "stylesheet";
    link.type = "text/css";
    link.href = cssFiles[i];
    document.documentElement.appendChild(link);
  }

  // Keyboard shortcut: Ctrl+W / Cmd+W to close (exact beaver pattern)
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

  // Use main window's LeaderoReact instance (exact beaver pattern)
  var mainWindow = Zotero.getMainWindow();

  // Read session info from bridge (set by ChatWindowBridge.initialize())
  var sessionInfo = window.__leaderoSession || {};
  var sessionId = sessionInfo.sessionId || "";
  var soulId = sessionInfo.soulId || "";

  if (mainWindow && mainWindow.LeaderoReact) {
    LeaderoReact = mainWindow.LeaderoReact;

    if (typeof LeaderoReact.renderChatWindow === "function") {
      var container = document.getElementById("leadero-pane-chat");
      if (container) {
        root = LeaderoReact.renderChatWindow(container, {
          sessionId: sessionId,
          soulId: soulId,
        });
      }
    }
  } else {
    // React bundle not loaded yet in main window — poll until available
    // (beaver avoids this because sidebar only appears after React loads)
    var attempts = 0;
    var poll = setInterval(function () {
      mainWindow = Zotero.getMainWindow();
      if (mainWindow && mainWindow.LeaderoReact
          && typeof mainWindow.LeaderoReact.renderChatWindow === "function") {
        clearInterval(poll);
        LeaderoReact = mainWindow.LeaderoReact;
        var container = document.getElementById("leadero-pane-chat");
        if (container) {
          root = LeaderoReact.renderChatWindow(container, {
            sessionId: sessionId,
            soulId: soulId,
          });
        }
      }
      attempts++;
      if (attempts > 50) {
        clearInterval(poll);
      }
    }, 200);
  }
}

function onUnload() {
  try {
    if (LeaderoReact && typeof LeaderoReact.unmountFromElement === "function") {
      var container = document.getElementById("leadero-pane-chat");
      if (container) {
        LeaderoReact.unmountFromElement(container);
      }
    }
  } catch (e) {}
  LeaderoReact = null;
  root = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
