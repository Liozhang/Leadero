/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

// PostMessage routing state
var _bridge = null;
var _iframe = null;

// Minimal diagnostic state (check via: Zotero.debug(JSON.stringify(window.__leaderoDebug)))
var _debug = { onLoadStart: false, bridgeAtLoad: null, iframeCreated: false, initSent: false, msgsReceived: 0, msgsRouted: 0, msgsDropped: 0, errors: [] };

function _dbg(key, val) { _debug[key] = val; }

/** Inject Zotero theme CSS variables from the XUL parent into the iframe */
function injectThemeVars(iframeDoc) {
  try {
    var cs = window.getComputedStyle(document.documentElement);
    var vars = [
      '--fill-primary', '--fill-secondary', '--fill-tertiary',
      '--fill-quarternary', '--fill-quinary', '--fill-senary',
      '--material-sidepane', '--material-mix-quarternary', '--material-mix-quinary',
      '--accent-blue', '--accent-red', '--accent-green', '--accent-yellow',
      '--color-accent', '--color-background', '--zotero-font-size'
    ];
    var lines = [];
    for (var i = 0; i < vars.length; i++) {
      var val = cs.getPropertyValue(vars[i]).trim();
      if (val) lines.push(vars[i] + ': ' + val + ';');
    }
    // Sync Zotero root font-size into iframe html so rem calculations match Zotero
    var rootFontSize = cs.getPropertyValue('font-size').trim() || '13px';
    var htmlStyle = iframeDoc.createElement('style');
    htmlStyle.textContent = 'html { font-size: ' + rootFontSize + '; }';
    iframeDoc.head.appendChild(htmlStyle);
    if (lines.length === 0) return;
    var style = iframeDoc.createElement('style');
    style.textContent = '.leadero-root { ' + lines.join(' ') + ' }';
    iframeDoc.head.appendChild(style);
    // Mark root so CSS fallback selector .leadero-root:not(.theme-injected) is disabled
    var roots = iframeDoc.querySelectorAll('.leadero-root');
    for (var j = 0; j < roots.length; j++) roots[j].classList.add('theme-injected');
  } catch (ex) { /* cross-origin or not ready */ }
}

/** Create the chat iframe and set up postMessage routing */
function createChatIframe(sessionId, soulId) {
  var container = document.getElementById("leadero-iframe-container");
  if (!container) { _dbg("errors", _debug.errors.concat(["no container"])); return; }

  var initialized = false;

  // Shared initialization: set bridge, send init message to React
  function initialize() {
    if (initialized) return;
    initialized = true;
    try {
      _bridge = _bridge || window.__chatBridge;
      _dbg("bridgeAtInit", _bridge ? "OK" : "NULL");
      if (_bridge && _bridge.setIframeWindow) {
        _bridge.setIframeWindow(_iframe.contentWindow);
      }
      _iframe.contentWindow.postMessage({
        type: "leadero-init",
        sessionId: sessionId,
        soulId: soulId,
      }, "*");
      _dbg("initSent", true);
    } catch(ex) {
      _dbg("errors", _debug.errors.concat(["init: " + ex.message]));
      initialized = false;
    }
  }

  // Create HTML iframe via XHTML namespace (XUL-safe)
  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/chat/chat.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-chat-iframe");

  // Method 1 (primary): Listen for React-ready signal from iframe via postMessage.
  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-react-ready") {
      window.removeEventListener("message", readyHandler);
      _dbg("readySignal", true);
      initialize();
    }
  };
  window.addEventListener("message", readyHandler);

  // Method 2 (fallback): load event — add a small delay to allow
  // reactBundle.js to execute and register its message listener before
  // we send leadero-init.  The readyHandler (Method 1) remains the
  // preferred path with no delay.
  iframe.addEventListener("load", function() {
    window.removeEventListener("message", readyHandler);
    _dbg("loadFallback", true);
    try { injectThemeVars(_iframe.contentDocument); } catch(ex) {}
    setTimeout(initialize, 50);
  });

  // Method 3: error event
  iframe.addEventListener("error", function() {
    window.removeEventListener("message", readyHandler);
    try {
      var msg = document.createElementNS(_XHTML, "div");
      msg.setAttribute("style", "padding:20px;color:red;text-align:center;font-family:sans-serif;");
      msg.textContent = "Failed to load chat iframe.";
      container.appendChild(msg);
    } catch(ex) {}
  });

  container.appendChild(iframe);
  _iframe = iframe;
  _dbg("iframeCreated", true);

  // Timeout fallback
  setTimeout(function() {
    if (!initialized) {
      _dbg("errors", _debug.errors.concat(["init timeout 10s"]));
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

  var data = e.data;
  if (!data || typeof data !== "object") return;
  // Validate by message type prefix instead of e.source reference comparison.
  // In Firefox chrome:// privileged context, e.source returns XPCNativeWrapper
  // objects that never === iframe.contentWindow, silently dropping all messages.
  var t = data.type || "";
  if (t !== "leadero-req" && t !== "leadero-notify") return;

  _debug.msgsReceived++;

  // Lazy-get bridge
  var bridge = _bridge || window.__chatBridge;
  if (bridge && bridge.handleIframeMessage) {
    _bridge = bridge;
    _debug.msgsRouted++;
    bridge.handleIframeMessage(data, e.source || _iframe.contentWindow);
  } else {
    _debug.msgsDropped++;
    // Re-check in case bridge was set after first attempt
    if (_debug.msgsDropped <= 3) {
      _dbg("dropInfo", { _bridge: !!_bridge, __chatBridge: !!window.__chatBridge, type: data.type, method: data.method });
    }
  }
}

async function onLoad() {
  _dbg("onLoadStart", true);
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  // Localize window title via Fluent
  try {
    if (document.l10n) {
      await document.l10n.ready;
      document.l10n.translateRoot?.();
      // translateRoot() doesn't set XUL window titles — set explicitly
      var chatTitle = document.l10n.formatValueSync("leadero-chat-window.title");
      if (chatTitle) document.title = chatTitle;
    }
  } catch { /* best-effort */ }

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
  _dbg("bridgeAtLoad", _bridge ? "OK" : "NULL");

  // Expose debug state for console inspection
  window.__leaderoDebug = _debug;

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
