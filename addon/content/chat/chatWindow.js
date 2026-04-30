/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

// PostMessage routing state
var _bridge = null;
var _iframe = null;

/** Create the chat iframe and set up postMessage routing */
function createChatIframe(sessionId, soulId) {
  var container = document.getElementById("leadero-iframe-container");
  if (!container) return;

  var initialized = false;

  // Shared initialization: set bridge, send init message to React
  function initialize() {
    if (initialized) return;
    initialized = true;
    try {
      _bridge = _bridge || window.__chatBridge;
      if (_bridge && _bridge.setIframeWindow) {
        _bridge.setIframeWindow(_iframe.contentWindow);
      }
      _iframe.contentWindow.postMessage({
        type: "leadero-init",
        sessionId: sessionId,
        soulId: soulId,
      }, "*");
    } catch(ex) {
      initialized = false;
    }
  }

  // Create HTML iframe via XHTML namespace (XUL-safe)
  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/chat/chat.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;flex:1;");
  iframe.setAttribute("id", "leadero-chat-iframe");

  // Method 1 (primary): Listen for React-ready signal from iframe via postMessage.
  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-react-ready") {
      window.removeEventListener("message", readyHandler);
      initialize();
    }
  };
  window.addEventListener("message", readyHandler);

  // Method 2 (fallback): load event
  iframe.addEventListener("load", function() {
    window.removeEventListener("message", readyHandler);
    initialize();
  });

  // Method 3: error event
  iframe.addEventListener("error", function() {
    window.removeEventListener("message", readyHandler);
    container.innerHTML = '<div style="padding:20px;color:red;text-align:center;">Failed to load chat iframe.</div>';
  });

  container.appendChild(iframe);
  _iframe = iframe;

  // Timeout fallback
  setTimeout(function() {
    if (!initialized) {
      try {
        var msg = document.createElementNS(_XHTML, "div");
        msg.setAttribute("style", "padding:20px;color:#dc2626;text-align:center;font-family:sans-serif;");
        msg.textContent = "Chat iframe did not initialize within 10 seconds.";
        container.appendChild(msg);
      } catch(ex) {}
    }
  }, 10000);
}

/** Route postMessage from iframe to ChatWindowBridge */
function onIframeMessage(e) {
  if (!_iframe) return;
  if (e.source !== _iframe.contentWindow) return;

  var data = e.data;
  if (!data || typeof data !== "object") return;

  // Lazy-get bridge
  var bridge = _bridge || window.__chatBridge;
  if (bridge && bridge.handleIframeMessage) {
    _bridge = bridge;
    bridge.handleIframeMessage(data, e.source);
  }
}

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

  _bridge = window.__chatBridge || null;

  // Listen for iframe postMessage
  window.addEventListener("message", onIframeMessage);

  // Create chat iframe (React runs inside it)
  createChatIframe(sessionId, soulId);
}

function onUnload() {
  window.removeEventListener("message", onIframeMessage);
  if (_bridge) {
    _bridge.destroy();
    _bridge = null;
  }
  _iframe = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
