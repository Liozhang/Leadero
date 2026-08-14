/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

// PostMessage routing state
var _bridge = null;
var _iframe = null;
var _initError = null;
var _initTimerId = null;
var _fallbackTimerId = null;
var _readyHandler = null;
var _themeMq = null;
var _reinjectTheme = null;

// Minimal diagnostic state (check via: Zotero.debug(JSON.stringify(window.__leaderoDebug)))
var _debug = { onLoadStart: false, bridgeAtLoad: null, iframeCreated: false, initSent: false, msgsReceived: 0, msgsRouted: 0, msgsDropped: 0, errors: [] };

function _dbg(key, val) { _debug[key] = val; }

/** Tag for injected theme styles — removed on re-injection (theme/font-size change) */
var _THEME_STYLE_CLASS = 'leadero-theme-inject';

/** Inject Zotero theme CSS variables from the XUL parent into the iframe */
function injectThemeVars(iframeDoc) {
  try {
    // Idempotent: drop the previous snapshot before appending a fresh one
    var stale = iframeDoc.querySelectorAll('head style.' + _THEME_STYLE_CLASS);
    for (var k = 0; k < stale.length; k++) stale[k].remove();
    var cs = window.getComputedStyle(document.documentElement);
    // Single source: scripts/theme-vars.json → themeVars.js (window.LEADERO_THEME_VARS).
    // Fallback array kept so a missing themeVars.js never breaks injection.
    var vars = window.LEADERO_THEME_VARS || [
      // Core Zotero fill scale (auto-adapts to light/dark theme)
      '--fill-primary', '--fill-secondary', '--fill-tertiary',
      '--fill-quarternary', '--fill-quinary', '--fill-senary',
      // Surface tokens
      '--material-sidepane', '--material-background', '--material-mix-quarternary', '--material-mix-quinary',
      // Accent colors (injected values override @media overrides in leadero-tokens.css)
      '--accent-blue', '--accent-red', '--accent-green', '--accent-yellow',
      '--accent-orange', '--accent-teal', '--accent-purple',
      '--accent-caramel',
      // Accent alpha variants (used by literature search badges, similarity colors)
      '--accent-blue-bg', '--accent-blue-faint', '--accent-blue-subtle',
      '--accent-blue-light', '--accent-blue-medium', '--accent-blue-soft',
      '--accent-blue-strong', '--accent-blue-ring',
      '--accent-blue-dark',
      '--accent-green-bg', '--accent-red-bg', '--accent-yellow-bg',
      '--accent-yellow-text',
      '--accent-caramel-bg', '--accent-caramel-light', '--accent-caramel-ring',
      // Brand
      '--color-accent', '--leadero-brand', '--leadero-brand-bg',
      // Typography
      '--zotero-font-size', '--font-size-base',
    ];
    var lines = [];
    for (var i = 0; i < vars.length; i++) {
      var val = cs.getPropertyValue(vars[i]).trim();
      if (val) lines.push(vars[i] + ': ' + val + ';');
    }
    // Sync Zotero root font-size into iframe html so rem calculations match Zotero
    var rootFontSize = cs.getPropertyValue('font-size').trim() || '13px';
    var htmlStyle = iframeDoc.createElement('style');
    htmlStyle.setAttribute('class', _THEME_STYLE_CLASS);
    htmlStyle.textContent = 'html { font-size: ' + rootFontSize + '; }';
    iframeDoc.head.appendChild(htmlStyle);
    if (lines.length === 0) return;
    var style = iframeDoc.createElement('style');
    style.setAttribute('class', _THEME_STYLE_CLASS);
    style.textContent = ':root { ' + lines.join(' ') + ' }';
    iframeDoc.head.appendChild(style);
    // Mark root so CSS fallback selector .leadero-root:not(.theme-injected) is disabled
    var roots = iframeDoc.querySelectorAll('.leadero-root');
    for (var j = 0; j < roots.length; j++) roots[j].classList.add('theme-injected');
  } catch (ex) { /* cross-origin or not ready */ }
}

/** Re-inject theme vars at runtime.
 *  In chrome documents prefers-color-scheme follows Zotero's theme pref
 *  (browser.theme.toolbar-theme, incl. auto mode tracking the OS), so a
 *  matchMedia change covers every light/dark switch; UIPropertiesChanged
 *  fires on Zotero font-size / UI-density changes. Without this, the
 *  injected snapshot goes stale until the window is reopened. */
function watchThemeChanges() {
  _reinjectTheme = function() {
    if (!_iframe || !_iframe.contentDocument) return;
    try { injectThemeVars(_iframe.contentDocument); } catch (ex) {}
  };
  _themeMq = window.matchMedia('(prefers-color-scheme: dark)');
  _themeMq.addEventListener('change', _reinjectTheme);
  document.documentElement.addEventListener('UIPropertiesChanged', _reinjectTheme);
}

/** Create the chat iframe and set up postMessage routing */
function createChatIframe(sessionId, soulId) {
  var container = document.getElementById("leadero-iframe-container");
  if (!container) { _dbg("errors", _debug.errors.concat(["no container"])); return; }

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 100; // 100 × 50ms = 5s max

  // Shared initialization: set bridge, send init message to React.
  // sessionId/soulId captured from createChatIframe closure.
  function initialize() {
    if (initialized) return;
    _bridge = _bridge || window.__chatBridge;
    _dbg("bridgeAtInit", _bridge ? "OK" : "NULL");
    if (!_bridge) {
      if (++initRetries < MAX_INIT_RETRIES) {
        clearTimeout(_initTimerId);
        _initTimerId = setTimeout(initialize, 50);
      }
      return;
    }
    initialized = true;
    try {
      if (_bridge.setIframeWindow) {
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
      _initError = ex.message || String(ex);
      initialized = false;
      // Retry after a short delay instead of giving up permanently
      if (++initRetries < MAX_INIT_RETRIES) {
        clearTimeout(_initTimerId);
        _initTimerId = setTimeout(initialize, 100);
      }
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
      _readyHandler = null;
      _dbg("readySignal", true);
      initialize();
    }
  };
  _readyHandler = readyHandler;
  window.addEventListener("message", readyHandler);

  // Method 2 (fallback): load event — add a small delay to allow
  // reactBundle.js to execute and register its message listener before
  // we send leadero-init.  The readyHandler (Method 1) remains the
  // preferred path with no delay.
  iframe.addEventListener("load", function() {
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
    _dbg("loadFallback", true);
    try { injectThemeVars(_iframe.contentDocument); } catch(ex) {}
    clearTimeout(_initTimerId);
    _initTimerId = setTimeout(initialize, 50);
  });

  // Method 3: error event
  iframe.addEventListener("error", function() {
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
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

  // 10-second fallback: show error if init never completed.
  // Two-layer handling: prefer writing into iframe root (covers React white-screen
  // where iframe loaded but React failed); fall back to XUL container if iframe
  // load completely failed and root is unavailable.
  clearTimeout(_fallbackTimerId);
  _fallbackTimerId = setTimeout(function() {
    if (initialized) return;
    _dbg("errors", _debug.errors.concat(["init timeout 10s"]));
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
    try {
      var winName = document.l10n.formatValueSync("leadero-chat-window.title") || "Leadero";
      var failMsg = document.l10n.formatValueSync("window-init-failed", { name: winName }) || (winName + " failed to initialize.");
      var retryMsg = document.l10n.formatValueSync("window-init-failed-retry") || "Please try closing and reopening the window.";
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        root.innerHTML = '<div style="padding:40px;color:#dc2626;font-family:sans-serif;text-align:center;">' +
          '<b>' + failMsg + '</b>' +
          detail +
          '<br><br>' + retryMsg + '</div>';
      } else {
        // iframe load completely failed: show error directly on the XUL container
        var errorDiv = container.ownerDocument.createElementNS(_XHTML, "div");
        errorDiv.setAttribute("style", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#fff;");
        errorDiv.innerHTML = '<div style="padding:40px;text-align:center;font-family:sans-serif;">' +
          '<b style="font-size:18px;">' + failMsg + '</b>' +
          '<br><br><span>' + retryMsg + '</span></div>';
        container.appendChild(errorDiv);
      }
    } catch { /* cross-origin or destroyed */ }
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

  // Keep injected theme vars in sync with runtime theme/font-size changes
  watchThemeChanges();

  // Create chat iframe (React runs inside it)
  createChatIframe(sessionId, soulId);
}

function onUnload() {
  clearTimeout(_initTimerId);
  clearTimeout(_fallbackTimerId);
  if (_readyHandler) {
    window.removeEventListener("message", _readyHandler);
    _readyHandler = null;
  }
  if (_themeMq && _reinjectTheme) {
    _themeMq.removeEventListener("change", _reinjectTheme);
    document.documentElement.removeEventListener("UIPropertiesChanged", _reinjectTheme);
    _themeMq = null;
    _reinjectTheme = null;
  }
  window.removeEventListener("message", onIframeMessage);
  if (_bridge) {
    _bridge.destroy();
    _bridge = null;
  }
  _iframe = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
