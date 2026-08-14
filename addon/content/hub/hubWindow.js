/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _XHTML = "http://www.w3.org/1999/xhtml";

var _bridge = null;
var _iframe = null;
var _initError = null;
var _initFailed = false;
var _initTimerId = null;
var _fallbackTimerId = null;
var _readyHandler = null;
var _themeObserver = null;
var _themeMq = null;
var _themeMqHandler = null;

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
    var roots = iframeDoc.querySelectorAll('.leadero-root');
    for (var j = 0; j < roots.length; j++) roots[j].classList.add('theme-injected');
  } catch (ex) { /* cross-origin or not ready */ }
}

function createHubIframe() {
  var container = document.getElementById("leadero-hub-iframe-container");
  if (!container) return;

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 100; // 100 × 50ms = 5s max
  _initFailed = false; // Reset on each iframe creation (handles window reuse)

  function initialize() {
    if (initialized) return;
    _bridge = _bridge || window.__hubBridge;
    if (!_bridge) {
      if (++initRetries < MAX_INIT_RETRIES && !window.__hubDestroyed) {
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
        type: "leadero-hub-init",
      }, "*");
    } catch(ex) {
      initialized = false;
      _initError = ex.message || String(ex);
      if (++initRetries < MAX_INIT_RETRIES && !window.__hubDestroyed) {
        clearTimeout(_initTimerId);
        _initTimerId = setTimeout(initialize, 100);
      }
    }
  }

  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/hub/hub.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-hub-iframe");

  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-hub-ready") {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
      initialize();
    }
  };
  _readyHandler = readyHandler;
  window.addEventListener("message", readyHandler);

  iframe.addEventListener("load", function() {
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
    try { injectThemeVars(_iframe.contentDocument); } catch(ex) {}
    initialize();
  });

  // 10-second fallback: show error if init never completed
  clearTimeout(_fallbackTimerId);
  _fallbackTimerId = setTimeout(function() {
    if (initialized) return;
    _initFailed = true;
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
    var container = document.getElementById("leadero-hub-iframe-container");
    try {
      var winName = document.l10n.formatValueSync("leadero-hub-window.title") || "Leadero";
      var failMsg = document.l10n.formatValueSync("window-init-failed", { name: winName }) || (winName + " failed to initialize.");
      var retryMsg = document.l10n.formatValueSync("window-init-failed-retry") || "Please try closing and reopening the window.";
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        // iframe contentDocument：injectThemeVars 可能尚未注入 token，用 var(...,fallback)
        // 兜底（此分支仅在初始化失败时触发，token 不可用时 fallback 保证可读性）。
        root.innerHTML = '<div style="padding:40px;color:var(--accent-red, #dc2626);font-family:var(--font-sans, sans-serif);text-align:center;">' +
          '<b>' + failMsg + '</b>' +
          detail +
          '<br><br>' + retryMsg + '</div>';
      } else if (container) {
        var errorDiv = container.ownerDocument.createElementNS(_XHTML, "div");
        // host XUL document 有 Zotero 原生 token（--accent-red / --material-sidepane），
        // 暗色模式下 #fff 白底刺眼，改用 token 背景 + 错误色 token。
        errorDiv.setAttribute("style", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--material-sidepane, #f5f5f5);color:var(--accent-red, #dc2626);font:var(--font-size-base, 13px) var(--font-sans, sans-serif);");
        errorDiv.innerHTML = '<div style="padding:40px;text-align:center;">' +
          '<b style="font-size:18px;display:block;margin-bottom:8px;">' + failMsg + '</b>' +
          '<span>' + retryMsg + '</span></div>';
        container.appendChild(errorDiv);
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

  var bridge = _bridge || window.__hubBridge;
  if (bridge && bridge.handleIframeMessage) {
    _bridge = bridge;
    bridge.handleIframeMessage(data, e.source || _iframe.contentWindow);
  }
}

async function onLoad() {
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  // Localize window title via Fluent
  try {
    if (document.l10n) {
      await document.l10n.ready;
      document.l10n.translateRoot?.();
      var hubTitle = document.l10n.formatValueSync("leadero-hub-window.title");
      if (hubTitle) document.title = hubTitle;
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

  _bridge = window.__hubBridge || null;

  window.addEventListener("message", onIframeMessage);
  createHubIframe();

  // Watch for Zotero theme changes (light/dark toggle) and re-inject vars
  // so the Hub iframe updates in real time without requiring a window reopen.
  _themeObserver = new MutationObserver(function () {
    if (_iframe && _iframe.contentDocument) {
      try { injectThemeVars(_iframe.contentDocument); } catch (ex) {}
    }
  });
  _themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['style', 'class'],
  });
  // Zotero's theme switch is purely media-query driven (no root attribute
  // change in chrome documents — prefers-color-scheme follows
  // browser.theme.toolbar-theme, incl. auto mode tracking the OS), so the
  // MutationObserver above only covers font-size/density mutations. A
  // matchMedia listener is required to catch actual light/dark switches.
  _themeMq = window.matchMedia('(prefers-color-scheme: dark)');
  _themeMqHandler = function () {
    if (_iframe && _iframe.contentDocument) {
      try { injectThemeVars(_iframe.contentDocument); } catch (ex) {}
    }
  };
  _themeMq.addEventListener('change', _themeMqHandler);
}

function onUnload() {
  window.__hubDestroyed = true;
  clearTimeout(_initTimerId);
  clearTimeout(_fallbackTimerId);
  if (_themeObserver) {
    _themeObserver.disconnect();
    _themeObserver = null;
  }
  if (_themeMq && _themeMqHandler) {
    _themeMq.removeEventListener('change', _themeMqHandler);
    _themeMq = null;
    _themeMqHandler = null;
  }
  if (_readyHandler) {
    window.removeEventListener("message", _readyHandler);
    _readyHandler = null;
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
