/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

var _bridge = null;
var _iframe = null;
var _initError = null;

/** Inject Zotero theme CSS variables from the XUL parent into the iframe */
function injectThemeVars(iframeDoc) {
  try {
    var cs = window.getComputedStyle(document.documentElement);
    var vars = [
      '--fill-primary', '--fill-secondary', '--fill-tertiary',
      '--fill-quarternary', '--fill-quinary', '--fill-senary',
      '--material-sidepane', '--material-mix-quarternary', '--material-mix-quinary',
      '--accent-blue', '--accent-red', '--accent-green', '--accent-yellow',
      '--color-accent', '--color-background'
    ];
    var lines = [];
    for (var i = 0; i < vars.length; i++) {
      var val = cs.getPropertyValue(vars[i]).trim();
      if (val) lines.push(vars[i] + ': ' + val + ';');
    }
    if (lines.length === 0) return;
    var style = iframeDoc.createElement('style');
    style.textContent = '.leadero-root { ' + lines.join(' ') + ' }';
    iframeDoc.head.appendChild(style);
    var roots = iframeDoc.querySelectorAll('.leadero-root');
    for (var j = 0; j < roots.length; j++) roots[j].classList.add('theme-injected');
  } catch (ex) { /* cross-origin or not ready */ }
}

function createExtractIframe() {
  var container = document.getElementById("leadero-extract-iframe-container");
  if (!container) return;

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 200;

  function initialize() {
    if (initialized) return;
    _bridge = _bridge || window.__extractBridge;
    if (!_bridge) {
      if (initRetries === 10 || initRetries === 50 || initRetries === 100) {
        try {
          Zotero.debug('[Leadero] Extract init: __extractBridge=' + (window.__extractBridge ? 'set' : 'null') +
            ', retries=' + initRetries + ', docReady=' + !!(_iframe && _iframe.contentDocument));
        } catch(e) {}
      }
      if (++initRetries < MAX_INIT_RETRIES && !window.__extractDestroyed) {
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
        type: "leadero-extract-init",
      }, "*");
    } catch(ex) {
      initialized = false;
      _initError = ex.message || String(ex);
      if (++initRetries < MAX_INIT_RETRIES && !window.__extractDestroyed) {
        setTimeout(initialize, 100);
      }
    }
  }

  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/extract/extract.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-extract-iframe");

  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-extract-ready") {
      window.removeEventListener("message", readyHandler);
      initialize();
    }
  };
  window.addEventListener("message", readyHandler);

  iframe.addEventListener("load", function() {
    window.removeEventListener("message", readyHandler);
    try { injectThemeVars(_iframe.contentDocument); } catch(ex) {}
    initialize();
  });

  setTimeout(function() {
    if (initialized) return;
    window.removeEventListener("message", readyHandler);
    try {
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        var bridgeInfo = 'window.__extractBridge=' + (window.__extractBridge ? 'set' : 'null') +
          ', initRetries=' + initRetries + ', iframeLoaded=' + !!(_iframe && _iframe.contentDocument);
        var noBridge = !_bridge && !window.__extractBridge ? '<br><br>Bridge was never set on the window.' : '';
        root.innerHTML = '<div style="padding:40px;color:#dc2626;font-family:sans-serif;text-align:center;">' +
          '<b>Extract References failed to initialize</b>' +
          detail + noBridge +
          '<br><br>Debug: ' + bridgeInfo +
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

  var bridge = _bridge || window.__extractBridge;
  if (bridge && bridge.handleIframeMessage) {
    _bridge = bridge;
    bridge.handleIframeMessage(data, e.source || _iframe.contentWindow);
  }
}

async function onLoad() {
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  try {
    if (document.l10n) {
      document.documentElement.setAttribute('data-l10n-id', 'tools-extract-references');
      document.l10n.translateRoot?.();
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

  _bridge = window.__extractBridge || null;

  // If bridge was set by ExtractWindowManager during openDialog,
  // it should be available now. If not, createExtractIframe's retry loop
  // will poll for it. Additionally, re-check after a short delay to handle
  // edge cases where openDialog returns before load fires but bridge
  // initialization is deferred.
  window.addEventListener("message", onIframeMessage);
  createExtractIframe();
}

function onUnload() {
  window.__extractDestroyed = true;
  window.removeEventListener("message", onIframeMessage);
  if (_bridge) {
    _bridge.destroy();
    _bridge = null;
  }
  _iframe = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });
