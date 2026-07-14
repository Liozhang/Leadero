/* eslint-disable no-undef, no-restricted-globals */
/**
 * LeaderoWindowFactory — shared bootstrap for standalone XUL windows.
 *
 * Each *Window.js loads this file via Services.scriptloader.loadSubScript()
 * and calls LeaderoWindowFactory.create(config) with window-specific parameters.
 *
 * This eliminates ~180 lines of copy-pasted code across 10 Window.js files.
 * Hub and Chat are excluded because they have custom injectThemeVars / debug state.
 */

var LeaderoWindowFactory = (function () {
  var _XHTML = "http://www.w3.org/1999/xhtml";

  /** Inject Zotero theme CSS variables from the XUL parent into the iframe */
  function injectThemeVars(iframeDoc) {
    try {
      var cs = window.getComputedStyle(document.documentElement);
      var vars = [
        '--fill-primary', '--fill-secondary', '--fill-tertiary',
        '--fill-quarternary', '--fill-quinary', '--fill-senary',
        '--material-sidepane', '--material-mix-quarternary', '--material-mix-quinary',
        '--accent-blue', '--accent-red', '--accent-green', '--accent-yellow',
        '--color-accent', '--zotero-font-size'
      ];
      var lines = [];
      for (var i = 0; i < vars.length; i++) {
        var val = cs.getPropertyValue(vars[i]).trim();
        if (val) lines.push(vars[i] + ': ' + val + ';');
      }
      var rootFontSize = cs.getPropertyValue('font-size').trim() || '13px';
      var htmlStyle = iframeDoc.createElement('style');
      htmlStyle.textContent = 'html { font-size: ' + rootFontSize + '; }';
      iframeDoc.head.appendChild(htmlStyle);
      if (lines.length === 0) return;
      var style = iframeDoc.createElement('style');
      style.textContent = ':root { ' + lines.join(' ') + ' }';
      iframeDoc.head.appendChild(style);
      var roots = iframeDoc.querySelectorAll('.leadero-root');
      for (var j = 0; j < roots.length; j++) roots[j].classList.add('theme-injected');
    } catch (ex) { /* cross-origin or not ready */ }
  }

  /**
   * Create a window bootstrap from config.
   *
   * @param {Object} config
   * @param {string} config.iframeContainerId   - DOM id of the container div
   * @param {string} config.htmlPath            - chrome:// URL of the iframe HTML
   * @param {string} config.initMessageType     - postMessage type for init
   * @param {string} config.readyMessageType    - postMessage type for ready
   * @param {string} config.bridgeGlobal        - global var name for the bridge (e.g. "__brainBridge")
   * @param {string} config.destroyedGlobal     - global var name for destroyed flag (e.g. "__brainDestroyed")
   * @param {string} config.iframeId            - DOM id for the iframe element
   * @param {string} config.windowTitleKey      - Fluent l10n key for window title
   * @param {string} config.windowDisplayName   - fallback name for error messages
   * @param {Object} [config.extraInitPayload]  - extra fields to include in init message (static object or function returning object)
   */
  return {
    create: function (config) {
      var _bridge = null;
      var _iframe = null;
      var _initError = null;
      var _initFailed = false;
      var _initTimerId = null;
      var _fallbackTimerId = null;
      var _readyHandler = null;
      var _iframeMsgHandler = null;

      function onIframeMessage(e) {
        if (!_iframe) return;
        var data = e.data;
        if (!data || typeof data !== "object") return;
        var t = data.type || "";
        if (t !== "leadero-req" && t !== "leadero-notify") return;

        var bridge = _bridge || window[config.bridgeGlobal];
        if (bridge && bridge.handleIframeMessage) {
          _bridge = bridge;
          bridge.handleIframeMessage(data, e.source || _iframe.contentWindow);
        }
      }

      function createIframe() {
        var container = document.getElementById(config.iframeContainerId);
        if (!container) return;

        var initialized = false;
        var initRetries = 0;
        var MAX_INIT_RETRIES = 100; // 100 × 50ms = 5s max
        _initFailed = false; // Reset on each iframe creation (handles window reuse)

        function initialize() {
          if (initialized) return;
          _bridge = _bridge || window[config.bridgeGlobal];
          if (!_bridge) {
            if (++initRetries < MAX_INIT_RETRIES && !window[config.destroyedGlobal]) {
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
            var msg = { type: config.initMessageType };
            if (config.extraInitPayload) {
              var payload = typeof config.extraInitPayload === 'function'
                ? config.extraInitPayload()
                : config.extraInitPayload;
              for (var k in payload) {
                msg[k] = payload[k];
              }
            }
            _iframe.contentWindow.postMessage(msg, "*");
          } catch (ex) {
            initialized = false;
            _initError = ex.message || String(ex);
            if (++initRetries < MAX_INIT_RETRIES && !window[config.destroyedGlobal]) {
              clearTimeout(_initTimerId);
              _initTimerId = setTimeout(initialize, 100);
            }
          }
        }

        var iframe = document.createElementNS(_XHTML, "iframe");
        iframe.setAttribute("src", config.htmlPath);
        iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
        iframe.setAttribute("id", config.iframeId);

        var readyHandler = function (e) {
          if (e.data && e.data.type === config.readyMessageType) {
            window.removeEventListener("message", readyHandler);
            _readyHandler = null;
            initialize();
          }
        };
        _readyHandler = readyHandler;
        window.addEventListener("message", readyHandler);

        iframe.addEventListener("load", function () {
          if (_readyHandler === readyHandler) {
            window.removeEventListener("message", readyHandler);
            _readyHandler = null;
          }
          try { injectThemeVars(_iframe.contentDocument); } catch (ex) { }
          initialize();
        });

        // 10-second fallback: show error if init never completed
        clearTimeout(_fallbackTimerId);
        _fallbackTimerId = setTimeout(function () {
          if (initialized) return;
          _initFailed = true;
          if (_readyHandler === readyHandler) {
            window.removeEventListener("message", readyHandler);
            _readyHandler = null;
          }
          var container = document.getElementById(config.iframeContainerId);
          try {
            var winName = document.l10n.formatValueSync(config.windowTitleKey) || config.windowDisplayName;
            var failMsg = document.l10n.formatValueSync("window-init-failed", { name: winName }) || (winName + " failed to initialize.");
            var retryMsg = document.l10n.formatValueSync("window-init-failed-retry") || "Please try closing and reopening the window.";
            var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
            if (root) {
              var detail = _initError ? '<br><br>Error: ' + _initError : '';
              root.innerHTML = '<div style="padding:40px;color:var(--accent-red, #dc2626);font-family:var(--font-sans, sans-serif);text-align:center;">' +
                '<b>' + failMsg + '</b>' +
                detail +
                '<br><br>' + retryMsg + '</div>';
            } else if (container) {
              var errorDiv = container.ownerDocument.createElementNS(_XHTML, "div");
              errorDiv.setAttribute("style", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:var(--material-sidepane, #f5f5f5);color:var(--accent-red, #dc2626);font:var(--font-size-base, 13px) var(--font-sans, sans-serif);");
              errorDiv.innerHTML = '<div style="padding:40px;text-align:center;">' +
                '<b style="font-size:18px;display:block;margin-bottom:8px;">' + failMsg + '</b>' +
                '<br><br><span>' + retryMsg + '</span></div>';
              container.appendChild(errorDiv);
            }
          } catch { /* cross-origin or destroyed */ }
        }, 10000);

        container.appendChild(iframe);
        _iframe = iframe;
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
            var title = document.l10n.formatValueSync(config.windowTitleKey);
            if (title) document.title = title;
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

        _bridge = window[config.bridgeGlobal] || null;
        _iframeMsgHandler = onIframeMessage;
        window.addEventListener("message", _iframeMsgHandler);
        createIframe();
      }

      function onUnload() {
        window[config.destroyedGlobal] = true;
        clearTimeout(_initTimerId);
        clearTimeout(_fallbackTimerId);
        if (_readyHandler) {
          window.removeEventListener("message", _readyHandler);
          _readyHandler = null;
        }
        if (_iframeMsgHandler) {
          window.removeEventListener("message", _iframeMsgHandler);
          _iframeMsgHandler = null;
        }
        if (_bridge) {
          _bridge.destroy();
          _bridge = null;
        }
        _iframe = null;
      }

      return { onLoad: onLoad, onUnload: onUnload };
    }
  };
})();
