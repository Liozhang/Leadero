/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

var _bridge = null;
var _iframe = null;
var _initError = null;

function createBrainIframe() {
  var container = document.getElementById("leadero-brain-iframe-container");
  if (!container) return;

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 100; // 100 × 50ms = 5s max

  function initialize() {
    if (initialized) return;
    _bridge = _bridge || window.__brainBridge;
    if (!_bridge) {
      if (++initRetries < MAX_INIT_RETRIES) {
        setTimeout(initialize, 50);
      }
      return;
    }
    initialized = true;
    try {
      if (_bridge.setIframeWindow) {
        _bridge.setIframeWindow(_iframe.contentWindow);
      }
      _iframe.contentWindow.postMessage({
        type: "leadero-brain-init",
      }, "*");
    } catch(ex) {
      initialized = false;
      _initError = ex.message || String(ex);
      // Retry after a short delay instead of giving up permanently
      if (++initRetries < MAX_INIT_RETRIES) {
        setTimeout(initialize, 100);
      }
    }
  }

  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/brain/brain.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-brain-iframe");

  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-brain-ready") {
      window.removeEventListener("message", readyHandler);
      initialize();
    }
  };
  window.addEventListener("message", readyHandler);

  iframe.addEventListener("load", function() {
    window.removeEventListener("message", readyHandler);
    initialize();
  });

  // 10-second fallback: show error if init never completed
  setTimeout(function() {
    if (initialized) return;
    window.removeEventListener("message", readyHandler);
    try {
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        var noBridge = !_bridge && !window.__brainBridge ? '<br><br>Bridge was never set on the window.' : '';
        root.innerHTML = '<div style="padding:40px;color:#dc2626;font-family:sans-serif;text-align:center;">' +
          '<b>Brain Dashboard failed to initialize</b>' +
          detail + noBridge +
          '<br><br>Please try closing and reopening the window.</div>';
      }
    } catch { /* cross-origin or destroyed */ }
  }, 10000);

  container.appendChild(iframe);
  _iframe = iframe;
}

function onIframeMessage(e) {
  if (!_iframe) return;
  var data = e.data;
  if (!data || typeof data !== "object") return;
  var t = data.type || "";
  if (t !== "leadero-req" && t !== "leadero-notify") return;

  var bridge = _bridge || window.__brainBridge;
  if (bridge && bridge.handleIframeMessage) {
    _bridge = bridge;
    bridge.handleIframeMessage(data, e.source || _iframe.contentWindow);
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

  _bridge = window.__brainBridge || null;

  window.addEventListener("message", onIframeMessage);
  createBrainIframe();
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
