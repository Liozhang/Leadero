/* eslint-disable no-undef, no-restricted-globals */
var { Zotero } = ChromeUtils.importESModule("chrome://zotero/content/zotero.mjs");

var _panelInstance = null;

async function onLoad() {
  await Zotero.initializationPromise;
  await Zotero.uiReadyPromise;

  Zotero.UIProperties.registerRoot(document.documentElement);

  // Localize window title
  try {
    if (document.l10n) {
      await document.l10n.ready;
      document.l10n.translateRoot?.();
      var title = document.l10n.formatValueSync("leadero-semantic-search-window.title");
      if (title) document.title = title;
    }
  } catch { /* best-effort */ }

  // Ctrl/Cmd+W to close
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

  // The panel instance is set by the manager via window.__semanticPanel
  // before the load event fires, so it's available here synchronously.
  _panelInstance = window.__semanticPanel;
  if (_panelInstance && _panelInstance.initialize) {
    try {
      _panelInstance.initialize(window);
      // Show the panel immediately (no toggle needed for standalone window)
      if (_panelInstance.panelElement) {
        _panelInstance.panelElement.removeAttribute("hidden");
      }
    } catch (ex) {
      Zotero.debug("[Leadero] SemanticSearchPanel init failed: " + ex);
      window._initFailed = true;
      // Show error message in the container
      var root = document.getElementById("leadero-semantic-root");
      if (root) {
        var errorLabel = document.createXULElement("label");
        var msg = document.l10n
          ? document.l10n.formatValueSync("semantic-init-failed", { error: ex.message || String(ex) }) || ("Init failed: " + (ex.message || String(ex)))
          : "Init failed: " + (ex.message || String(ex));
        errorLabel.setAttribute("value", msg);
        errorLabel.setAttribute("style", "color: var(--accent-red); padding: 20px;");
        root.appendChild(errorLabel);
      }
    }
  }
}

function onUnload() {
  window.__semanticDestroyed = true;
  if (_panelInstance && _panelInstance.destroy) {
    _panelInstance.destroy();
  }
  _panelInstance = null;
}

window.addEventListener("load", onLoad, { once: true });
window.addEventListener("unload", onUnload, { once: true });