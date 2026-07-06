# Paper Graph Window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone XUL window for Paper Graph with a three-panel layout (related items list | force-directed graph | item detail), reusing existing `PaperGraph`, `CitationGraphBuilder`, and the `BrainWindowManager` pattern.

**Architecture:** New `PaperGraphWindowManager` opens a XUL window (`windowtype="leadero:paper-graph"`) hosting an iframe. The iframe loads `brain.html` → `reactBundle.js`, which receives a `leadero-paper-graph-init` message and mounts `PaperGraphWindow` (React) with a three-column layout. The `PaperGraphWindowBridge` exposes `citation.buildGraph` via postMessage.

**Tech Stack:** TypeScript, React (Jotai), d3-force (existing), XUL (Zotero native), PostMessage bridge (existing BaseWindowBridge).

---

### File Structure

```
NEW:
  src/ui/paperGraph/PaperGraphWindowManager.ts
  src/ui/paperGraph/PaperGraphWindowBridge.ts
  src/react/components/PaperGraph/PaperGraphWindow.tsx
  src/react/components/PaperGraph/RelatedPanel.tsx
  src/react/components/PaperGraph/DetailPanel.tsx
  src/react/components/PaperGraph/PaperGraphWindow.css
  addon/content/paperGraph/paperGraphWindow.xhtml
  addon/content/paperGraph/paperGraphWindow.js

MODIFY:
  src/react/index.tsx          — add leadero-paper-graph-init handler
  src/hooks/shortcuts/window.ts — add openPaperGraph shortcut
  src/modules/menuManager.ts   — add Tools menu entry + item context menu entry
  src/locale-keys.generated.ts — auto-regenerated (run gen-locale-keys)
  addon/locale/*/addon.ftl     — add new i18n keys (3 locales)
  addon/content/chat/react/leadero-tokens.css — add pg-* tokens
```

---

### Task 1: Design tokens

**Files:**
- Modify: `addon/content/chat/react/leadero-tokens.css:302`

Add new CSS custom properties for the Paper Graph window layout. These tokens are consumed by `PaperGraphWindow.css`.

```css
  /* ── Paper Graph Window ── */
  --pg-left-width: 280px;
  --pg-right-width: 320px;
  --pg-item-hover: var(--fill-quinary);
  --pg-item-selected: var(--accent-blue-bg);
  --pg-item-selected-border: var(--accent-blue);
  --pg-detail-divider: var(--fill-quarternary);
```

- [ ] Edit `leadero-tokens.css`, append the block above after line 302 (`--graph-force-compact-height: 280px;`)
- [ ] Run `npx tsc --noEmit` to verify no type errors
- [ ] Commit:

```bash
git add addon/content/chat/react/leadero-tokens.css
git commit -m "feat(tokens): add paper graph window design tokens"
```

---

### Task 2: PaperGraphWindowManager

**Files:**
- Create: `src/ui/paperGraph/PaperGraphWindowManager.ts`
- Create: `addon/content/paperGraph/paperGraphWindow.xhtml`
- Create: `addon/content/paperGraph/paperGraphWindow.js`

**Pattern:** Copy `BrainWindowManager` (`src/ui/brain/BrainWindowManager.ts`) and `brainWindow.xhtml`/`brainWindow.js`.

#### Step 2a: Create `PaperGraphWindowManager.ts`

```typescript
/**
 * PaperGraphWindowManager — Singleton manager for the Paper Graph standalone window.
 *
 * Follows the BrainWindowManager pattern exactly:
 * - nsIWindowMediator focus protection (no .closed stale-wrapper issues)
 * - Unique window name to avoid Gecko reuse
 * - Synchronous bridge initialization after openDialog
 * - Unload cleanup via window 'unload' listener
 */

import { PaperGraphWindowBridge } from './PaperGraphWindowBridge';

class PaperGraphWindowManager {
  private pgWin: Window | null = null;
  private bridge: PaperGraphWindowBridge | null = null;

  async openPaperGraph(seedItemId?: number): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // Focus protection: fresh reference via nsIWindowMediator
    const existing = wm.getMostRecentWindow('leadero:paper-graph');
    if (existing && !existing.closed) {
      try { existing.focus(); } catch (_e) { /* ignore */ }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    this.bridge = new PaperGraphWindowBridge();

    const pgWin = mainWindow.openDialog(
      'chrome://leadero/content/paperGraph/paperGraphWindow.xhtml',
      `leadero-pg-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1200,height=750',
    );

    if (!pgWin) return;
    this.pgWin = pgWin;

    // Pass seed item ID via window expando before bridge init
    if (seedItemId) {
      (pgWin as any).__leaderoSeedItemId = seedItemId;
    }

    this.bridge.initialize(pgWin);

    pgWin.addEventListener(
      'unload',
      () => {
        if (this.pgWin === pgWin) {
          this.pgWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closePaperGraph(): void {
    if (this.pgWin && !this.pgWin.closed) {
      try { this.pgWin.close(); } catch (_e) { /* ignore */ }
    }
    this.pgWin = null;
    this.bridge = null;
  }
}

export default new PaperGraphWindowManager();
```

#### Step 2b: Create `paperGraphWindow.xhtml`

```xml
<?xml version="1.0"?>
<?xml-stylesheet href="chrome://global/skin/" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/zotero.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/overlay.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero-platform/content/zotero.css" type="text/css"?>
<!DOCTYPE window>
<window
  id="leadero-pg-window"
  orient="vertical"
  width="1200"
  height="750"
  minwidth="900"
  minheight="500"
  data-l10n-id="leadero-pg-window"
  persist="screenX screenY width height"
  windowtype="leadero:paper-graph"
  xmlns="http://www.w3.org/1999/xhtml"
  xmlns:html="http://www.w3.org/1999/xhtml">

  <linkset><html:link rel="localization" href="leadero-addon.ftl"/></linkset>
  <script type="application/javascript" src="chrome://leadero/content/paperGraph/paperGraphWindow.js"/>

  <html:div id="leadero-pg-iframe-container" class="leadero-root"
    style="position:absolute;top:0;left:0;right:0;bottom:0;display:flex;flex-direction:column;overflow:hidden;">
  </html:div>

</window>
```

#### Step 2c: Create `paperGraphWindow.js`

```javascript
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

function createPgIframe() {
  var container = document.getElementById("leadero-pg-iframe-container");
  if (!container) return;

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 100;
  _initFailed = false;

  function initialize() {
    if (initialized) return;
    _bridge = window.__pgBridge || _bridge;
    if (!_bridge) {
      if (++initRetries < MAX_INIT_RETRIES && !window.__pgDestroyed) {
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
      // Pass seed item ID if provided
      var seedId = (window as any).__leaderoSeedItemId;
      _iframe.contentWindow.postMessage({
        type: "leadero-paper-graph-init",
        seedItemId: seedId || null,
      }, "*");
    } catch(ex) {
      initialized = false;
      _initError = ex.message || String(ex);
      if (++initRetries < MAX_INIT_RETRIES && !window.__pgDestroyed) {
        clearTimeout(_initTimerId);
        _initTimerId = setTimeout(initialize, 100);
      }
    }
  }

  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/brain/brain.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-pg-iframe");

  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-paper-graph-ready") {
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

  clearTimeout(_fallbackTimerId);
  _fallbackTimerId = setTimeout(function() {
    if (initialized) return;
    _initFailed = true;
    if (_readyHandler === readyHandler) {
      window.removeEventListener("message", readyHandler);
      _readyHandler = null;
    }
    var container = document.getElementById("leadero-pg-iframe-container");
    try {
      var winName = document.l10n.formatValueSync("leadero-pg-window.title") || "Paper Graph";
      var failMsg = document.l10n.formatValueSync("window-init-failed", { name: winName }) || (winName + " failed to initialize.");
      var retryMsg = document.l10n.formatValueSync("window-init-failed-retry") || "Please try closing and reopening the window.";
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        root.innerHTML = '<div style="padding:40px;color:#dc2626;font-family:sans-serif;text-align:center;">' +
          '<b>' + failMsg + '</b>' + detail + '<br><br>' + retryMsg + '</div>';
      } else if (container) {
        var errorDiv = container.ownerDocument.createElementNS(_XHTML, "div");
        errorDiv.setAttribute("style", "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#fff;");
        errorDiv.innerHTML = '<div style="padding:40px;text-align:center;font-family:sans-serif;">' +
          '<b style="font-size:18px;">' + failMsg + '</b>' +
          '<br><br><span>' + retryMsg + '</span></div>';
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

  var bridge = _bridge || window.__pgBridge;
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
      await document.l10n.ready;
      document.l10n.translateRoot?.();
      var pgTitle = document.l10n.formatValueSync("leadero-pg-window.title");
      if (pgTitle) document.title = pgTitle;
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

  _bridge = window.__pgBridge || null;
  window.addEventListener("message", onIframeMessage);
  createPgIframe();
}

function onUnload() {
  window.__pgDestroyed = true;
  clearTimeout(_initTimerId);
  clearTimeout(_fallbackTimerId);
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
```

#### Step 2d: Register `windowtype` in `chrome.manifest`

Check if `chrome.manifest` exists and register the new window type.

- [ ] Read `chrome.manifest` to find the existing `windowtype` registrations
- [ ] Add: `windowtype leadero:paper-graph=chrome://leadero/content/paperGraph/paperGraphWindow.xhtml`

- [ ] Commit:

```bash
git add src/ui/paperGraph/PaperGraphWindowManager.ts addon/content/paperGraph/paperGraphWindow.xhtml addon/content/paperGraph/paperGraphWindow.js chrome.manifest
git commit -m "feat: add paper graph window manager and XUL files"
```

---

### Task 3: PaperGraphWindowBridge

**Files:**
- Create: `src/ui/paperGraph/PaperGraphWindowBridge.ts`

Minimal bridge — only exposes `citation.buildGraph` and locale routes. Pattern: `BrainWindowBridge`.

```typescript
/**
 * PaperGraphWindowBridge — Communication bridge for Paper Graph standalone window.
 *
 * Minimal bridge: only citation.buildGraph + locale routes.
 * Pattern matches BrainWindowBridge.
 */

import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class PaperGraphWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'pgBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          break;
        }
        case 'citation.buildCollectionGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildCollectionGraph(payload?.itemIds, payload?.depth ?? 2);
          break;
        }
        case 'locale.getString': {
          const { buildLeaderoAPI } = await import('../../bridge/LeaderoAPI');
          result = buildLeaderoAPI().locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        default:
          error = `Unknown paper-graph method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
```

- [ ] Create `src/ui/paperGraph/PaperGraphWindowBridge.ts` with the code above
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/ui/paperGraph/PaperGraphWindowBridge.ts
git commit -m "feat: add paper graph window bridge"
```

---

### Task 4: CSS for three-panel layout

**Files:**
- Create: `src/react/components/PaperGraph/PaperGraphWindow.css`

All selectors scoped under `.leadero-root`. Uses only existing design tokens (from Task 1) plus the standard token set.

```css
/*
 * PaperGraphWindow.css — Three-panel layout for Paper Graph standalone window.
 * All selectors scoped under .leadero-root.
 */

/* ── Layout ── */
.leadero-root .pg-layout {
  display: flex;
  flex-direction: row;
  height: 100vh;
  overflow: hidden;
}

.leadero-root .pg-left-panel {
  width: var(--pg-left-width);
  min-width: var(--pg-left-width);
  background: var(--material-sidepane);
  border-right: 1px solid var(--pg-detail-divider);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.leadero-root .pg-graph-area {
  flex: 1;
  min-width: 0;
  background: var(--fill-senary);
  position: relative;
  overflow: hidden;
  box-shadow: inset 0 0 80px 0 var(--fill-senary);
}

.leadero-root .pg-right-panel {
  width: var(--pg-right-width);
  min-width: var(--pg-right-width);
  background: var(--material-sidepane);
  border-left: 1px solid var(--pg-detail-divider);
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

/* ── Left panel: header ── */
.leadero-root .pg-left-header {
  padding: var(--space-3) var(--space-3) var(--space-2);
  flex-shrink: 0;
  border-bottom: 1px solid var(--pg-detail-divider);
}

.leadero-root .pg-left-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--fill-primary);
  margin: 0;
}

.leadero-root .pg-left-count {
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  margin-top: var(--space-0-5);
}

/* ── Left panel: related items list ── */
.leadero-root .pg-related-list {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-1) 0;
}

.leadero-root .pg-related-item {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--fill-quarternary);
  cursor: pointer;
  transition: background var(--transition-fast);
}

.leadero-root .pg-related-item:hover {
  background: var(--pg-item-hover);
}

.leadero-root .pg-related-item.selected {
  background: var(--pg-item-selected);
  border-left: 2px solid var(--pg-item-selected-border);
  padding-left: calc(var(--space-3) - 2px);
}

.leadero-root .pg-related-title {
  font-size: var(--text-sm);
  color: var(--fill-primary);
  font-weight: 500;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.leadero-root .pg-related-item.selected .pg-related-title {
  color: var(--accent-blue);
}

.leadero-root .pg-related-meta {
  font-size: var(--text-2xs);
  color: var(--fill-tertiary);
  margin-top: var(--space-0-5);
}

/* ── Left panel: edge type badges ── */
.leadero-root .pg-related-badge {
  display: inline-block;
  font-size: var(--text-2xs);
  font-weight: 500;
  padding: 1px var(--space-1);
  border-radius: var(--radius-xs);
  margin-top: var(--space-1);
  line-height: 1.4;
}

.leadero-root .pg-related-badge.cites {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.leadero-root .pg-related-badge.cited-by {
  background: var(--accent-red-bg);
  color: var(--accent-red);
}

.leadero-root .pg-related-badge.similar {
  background: var(--fill-quinary);
  color: var(--fill-secondary);
}

/* ── Right panel: detail ── */
.leadero-root .pg-detail-panel {
  padding: var(--space-4) var(--space-3);
}

.leadero-root .pg-detail-title {
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--fill-primary);
  font-family: var(--font-display);
  line-height: 1.5;
  margin-bottom: var(--space-3);
}

.leadero-root .pg-detail-meta {
  font-size: var(--text-xs);
  color: var(--fill-tertiary);
  margin-bottom: var(--space-2);
  line-height: 1.6;
}

.leadero-root .pg-detail-meta-row {
  display: flex;
  align-items: baseline;
  gap: var(--space-1);
  margin-bottom: var(--space-1);
}

.leadero-root .pg-detail-meta-label {
  font-weight: 500;
  color: var(--fill-secondary);
  flex-shrink: 0;
}

.leadero-root .pg-detail-meta-value {
  color: var(--fill-secondary);
  word-break: break-word;
}

.leadero-root .pg-detail-abstract {
  font-size: var(--text-sm);
  color: var(--fill-secondary);
  line-height: 1.7;
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--pg-detail-divider);
}

.leadero-root .pg-detail-actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.leadero-root .pg-detail-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1-5) var(--space-3);
  border-radius: var(--radius-sm);
  font-size: var(--text-base);
  font-weight: 500;
  cursor: pointer;
  border: none;
  transition: background var(--transition-fast), transform var(--transition-fast);
  text-decoration: none;
}

.leadero-root .pg-detail-btn-primary {
  background: var(--accent-blue);
  color: var(--text-on-accent);
}

.leadero-root .pg-detail-btn-primary:hover {
  filter: brightness(0.85);
}

.leadero-root .pg-detail-btn-secondary {
  background: var(--fill-quinary);
  color: var(--fill-secondary);
}

.leadero-root .pg-detail-btn-secondary:hover {
  background: var(--fill-quarternary);
}

.leadero-root .pg-detail-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--fill-tertiary);
  font-size: var(--text-sm);
  text-align: center;
  padding: var(--space-4);
}

/* ── Graph area: toolbar overlay ── */
.leadero-root .pg-graph-toolbar {
  position: absolute;
  top: var(--space-2);
  left: var(--space-2);
  z-index: var(--z-toolbar);
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  background: var(--material-sidepane);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  font-size: var(--text-2xs);
  color: var(--fill-secondary);
}

.leadero-root .pg-graph-toolbar button {
  min-width: 28px;
  padding: var(--space-0-5) var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--fill-secondary);
  font-size: var(--text-base);
  font-weight: 600;
  cursor: pointer;
  line-height: 1.6;
  transition: background var(--transition-fast);
}

.leadero-root .pg-graph-toolbar button:hover {
  background: var(--fill-quinary);
}

.leadero-root .pg-graph-info {
  margin-left: var(--space-2);
  white-space: nowrap;
}

/* ── Scrollbar ── */
.leadero-root .pg-related-list::-webkit-scrollbar,
.leadero-root .pg-right-panel::-webkit-scrollbar {
  width: 6px;
}

.leadero-root .pg-related-list::-webkit-scrollbar-thumb,
.leadero-root .pg-right-panel::-webkit-scrollbar-thumb {
  background: var(--fill-quarternary);
  border-radius: 3px;
}
```

- [ ] Create `src/react/components/PaperGraph/PaperGraphWindow.css` with the code above
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/react/components/PaperGraph/PaperGraphWindow.css
git commit -m "feat(paperGraph): add three-panel layout CSS"
```

---

### Task 5: RelatedPanel (left panel)

**Files:**
- Create: `src/react/components/PaperGraph/RelatedPanel.tsx`

Derives the related items list from `graphData.edges`. For each edge, the "other" node is a related item. Groups by edge type (cites / cited-by / similar).

```typescript
/**
 * RelatedPanel — Left panel: list of items related to the selected node.
 *
 * Derives related items from graphData.edges by finding all edges
 * that touch the selected node, then showing the "other" node in each edge.
 */

import React, { useMemo } from 'react';
import type { PaperGraphData, PaperNode, PaperEdge } from '../../../core/citation/CitationGraphBuilder';

interface Props {
  graphData: PaperGraphData;
  selectedNodeId: number | null;
  onSelect: (nodeId: number) => void;
}

type EdgeType = 'cites' | 'cited-by' | 'similar';

interface RelatedItem {
  node: PaperNode;
  edgeType: EdgeType;
  edgeStrength: number;
}

const EDGE_LABEL: Record<EdgeType, string> = {
  cites: '引用',
  'cited-by': '被引用',
  similar: '相似',
};

export function RelatedPanel({ graphData, selectedNodeId, onSelect }: Props): React.ReactElement {
  const relatedItems: RelatedItem[] = useMemo(() => {
    if (selectedNodeId === null) return [];
    const items: RelatedItem[] = [];
    for (const edge of graphData.edges) {
      if (edge.source === selectedNodeId && edge.target !== selectedNodeId) {
        const node = graphData.nodes.find(n => n.id === edge.target);
        if (node) items.push({ node, edgeType: edge.type, edgeStrength: edge.strength });
      } else if (edge.target === selectedNodeId && edge.source !== selectedNodeId) {
        const node = graphData.nodes.find(n => n.id === edge.source);
        if (node) items.push({ node, edgeType: edge.type, edgeStrength: edge.strength });
      }
    }
    // Sort: cites/cited-by first (stronger), then similar; within group by strength desc
    items.sort((a, b) => {
      const typeOrder: Record<EdgeType, number> = { cites: 0, 'cited-by': 1, similar: 2 };
      const t = typeOrder[a.edgeType] - typeOrder[b.edgeType];
      if (t !== 0) return t;
      return b.edgeStrength - a.edgeStrength;
    });
    return items;
  }, [graphData, selectedNodeId]);

  const selectedNode = useMemo(
    () => graphData.nodes.find(n => n.id === selectedNodeId) ?? null,
    [graphData, selectedNodeId],
  );

  return (
    <div className="pg-left-panel">
      <div className="pg-left-header">
        <div className="pg-left-title">关联文献</div>
        <div className="pg-left-count">
          {selectedNode
            ? `${selectedNode.title} — ${relatedItems.length} 条关联`
            : `${graphData.nodes.length} 篇论文 · ${graphData.edges.length} 条关系`}
        </div>
      </div>
      <div className="pg-related-list">
        {relatedItems.length === 0 && selectedNodeId !== null && (
          <div style={{ padding: 'var(--space-4)', color: 'var(--fill-tertiary)', fontSize: 'var(--text-sm)', textAlign: 'center' }}>
            该节点无直接关联
          </div>
        )}
        {relatedItems.map((item) => (
          <div
            key={item.node.id}
            className={`pg-related-item${item.node.id === selectedNodeId ? ' selected' : ''}`}
            onClick={() => onSelect(item.node.id)}
            onDoubleClick={() => {
              // Double-click: select + trigger navigation in parent
              onSelect(item.node.id);
            }}
          >
            <div className="pg-related-title">{item.node.title}</div>
            <div className="pg-related-meta">
              {item.node.year || '?'} · {item.node.citationCount} 次引用
            </div>
            <span className={`pg-related-badge ${item.edgeType}`}>
              {EDGE_LABEL[item.edgeType]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] Create `src/react/components/PaperGraph/RelatedPanel.tsx` with the code above
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/react/components/PaperGraph/RelatedPanel.tsx
git commit -m "feat(paperGraph): add RelatedPanel component"
```

---

### Task 6: DetailPanel (right panel)

**Files:**
- Create: `src/react/components/PaperGraph/DetailPanel.tsx`

Reads Zotero item metadata for the selected node. Works in the XUL window context where `Zotero.Items.get()` is available directly.

```typescript
/**
 * DetailPanel — Right panel: item metadata and abstract for the selected node.
 *
 * Reads Zotero item data directly (available in XUL window context).
 */

import React, { useMemo } from 'react';
import type { PaperNode } from '../../../core/citation/CitationGraphBuilder';

interface Props {
  node: PaperNode | null;
  onOpenItem: (itemId: number) => void;
}

export function DetailPanel({ node, onOpenItem }: Props): React.ReactElement {
  const item = useMemo(() => {
    if (!node) return null;
    try {
      return Zotero.Items.get(node.id) ?? null;
    } catch { return null; }
  }, [node]);

  if (!node) {
    return (
      <div className="pg-right-panel">
        <div className="pg-detail-empty">
          点击图节点或左侧条目<br/>查看文献详情
        </div>
      </div>
    );
  }

  const title = item?.getField('title') || node.title;
  const authors = item?.getCreators?.()?.map((c: any) => c.lastName || c.firstName || '').filter(Boolean).join(', ') || '';
  const date = item?.getField('date') || '';
  const year = node.year || (date ? parseInt(date.slice(0, 4)) : null);
  const journal = item?.getField('publicationTitle') || item?.getField('containerTitle') || '';
  const doi = (item?.getField('DOI') || '').trim();
  const abstract = item?.getField('abstractNote') || '';
  const url = item?.getField('url') || '';

  return (
    <div className="pg-right-panel">
      <div className="pg-detail-panel">
        <div className="pg-detail-title">{title}</div>

        <div className="pg-detail-meta">
          {authors && (
            <div className="pg-detail-meta-row">
              <span className="pg-detail-meta-label">作者</span>
              <span className="pg-detail-meta-value">{authors}</span>
            </div>
          )}
          {year && (
            <div className="pg-detail-meta-row">
              <span className="pg-detail-meta-label">年份</span>
              <span className="pg-detail-meta-value">{year}</span>
            </div>
          )}
          {journal && (
            <div className="pg-detail-meta-row">
              <span className="pg-detail-meta-label">期刊</span>
              <span className="pg-detail-meta-value">{journal}</span>
            </div>
          )}
          {node.citationCount > 0 && (
            <div className="pg-detail-meta-row">
              <span className="pg-detail-meta-label">引用</span>
              <span className="pg-detail-meta-value">{node.citationCount} 次</span>
            </div>
          )}
        </div>

        {abstract && (
          <div className="pg-detail-abstract">{abstract}</div>
        )}

        <div className="pg-detail-actions">
          <button className="pg-detail-btn pg-detail-btn-primary" onClick={() => onOpenItem(node.id)}>
            在 Zotero 中打开
          </button>
          {doi && (
            <a className="pg-detail-btn pg-detail-btn-secondary"
              href={`https://doi.org/${doi}`}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}>
              DOI
            </a>
          )}
          {url && !doi && (
            <a className="pg-detail-btn pg-detail-btn-secondary"
              href={url}
              target="_blank"
              rel="noopener"
              onClick={(e) => e.stopPropagation()}>
              链接
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] Create `src/react/components/PaperGraph/DetailPanel.tsx` with the code above
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/react/components/PaperGraph/DetailPanel.tsx
git commit -m "feat(paperGraph): add DetailPanel component"
```

---

### Task 7: PaperGraphWindow (main component + init handler)

**Files:**
- Create: `src/react/components/PaperGraph/PaperGraphWindow.tsx`
- Modify: `src/react/index.tsx:314` (add `leadero-paper-graph-init` handler)

#### Step 7a: Create `PaperGraphWindow.tsx`

```typescript
/**
 * PaperGraphWindow — Three-panel layout for standalone Paper Graph window.
 *
 * Panels:
 *   Left  : RelatedPanel — list of related items derived from graph edges
 *   Center: PaperGraph — force-directed citation graph (reused from Brain)
 *   Right : DetailPanel — item metadata and abstract
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PaperGraph from '../Brain/PaperGraph';
import { RelatedPanel } from './RelatedPanel';
import { DetailPanel } from './DetailPanel';
import type { PaperGraphData } from '../../../core/citation/CitationGraphBuilder';
import { sendToBackend } from '../../utils/bridge';
import { getStore } from '../../store';
import { activeSessionIdAtom, activeSoulIdAtom } from '../../atoms/chat';

type Status = 'idle' | 'building' | 'done' | 'error';

interface Props {
  seedItemId?: number | null;
}

export function PaperGraphWindow({ seedItemId }: Props): React.ReactElement {
  const [status, setStatus] = useState<Status>('idle');
  const [graphData, setGraphData] = useState<PaperGraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const versionRef = useRef(0);

  const buildGraph = useCallback(async (itemId: number, depth = 2): Promise<void> => {
    setStatus('building');
    setError(null);
    try {
      const data = await sendToBackend<PaperGraphData>('citation.buildGraph', { itemId, depth });
      if (versionRef.current === 0 || data?.nodes?.length > 0) {
        setGraphData(data);
        setStatus('done');
        // Auto-select seed node
        setSelectedNodeId(data.seedId ?? data.nodes[0]?.id ?? null);
      } else {
        // Stale request — a newer one replaced it
      }
    } catch (e: any) {
      setError(e?.message || String(e));
      setStatus('error');
    }
  }, []);

  // Initial graph build
  useEffect(() => {
    const seed = seedItemId ?? null;
    if (!seed) {
      // No seed: try to get the active item from Zotero
      try {
        const pane = Zotero.getActiveZoteroPane();
        const items = pane?.getSelectedItems?.() ?? [];
        const firstId = items.find((it: any) => it.isRegularItem?.())?.id ?? null;
        if (firstId) {
          const v = ++versionRef.current;
          buildGraph(firstId);
        } else {
          setStatus('done');
          setGraphData({ nodes: [], edges: [], seedId: 0 });
        }
      } catch {
        setStatus('done');
        setGraphData({ nodes: [], edges: [], seedId: 0 });
      }
      return;
    }
    const v = ++versionRef.current;
    buildGraph(seed);
  }, [seedItemId, buildGraph]);

  const handleNodeDoubleClick = useCallback((nodeId: number) => {
    const v = ++versionRef.current;
    buildGraph(nodeId);
  }, [buildGraph]);

  const handleOpenItem = useCallback((itemId: number) => {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (pane) pane.selectItem(itemId);
    } catch { /* no active pane */ }
  }, []);

  // Loading state
  if (status === 'idle' || status === 'building') {
    return (
      <div className="pg-layout">
        <div className="pg-left-panel" />
        <div className="pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--fill-tertiary)', fontSize: 'var(--text-base)' }}>
            正在构建引用图谱...
          </div>
        </div>
        <div className="pg-right-panel" />
      </div>
    );
  }

  // Error state
  if (status === 'error') {
    return (
      <div className="pg-layout">
        <div className="pg-left-panel" />
        <div className="pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <div style={{ color: 'var(--accent-red)' }}>{error}</div>
          <button className="pg-detail-btn pg-detail-btn-primary"
            onClick={() => seedItemId && buildGraph(seedItemId)}>
            重试
          </button>
        </div>
        <div className="pg-right-panel" />
      </div>
    );
  }

  // Empty state
  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="pg-layout">
        <div className="pg-left-panel" />
        <div className="pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--fill-tertiary)', fontSize: 'var(--text-base)' }}>
            未找到引用关系
          </div>
        </div>
        <div className="pg-right-panel">
          <div className="pg-detail-empty">
            未找到该论文的引用关系
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pg-layout">
      <RelatedPanel
        graphData={graphData}
        selectedNodeId={selectedNodeId}
        onSelect={setSelectedNodeId}
      />
      <div className="pg-graph-area">
        <PaperGraph
          nodes={graphData.nodes}
          edges={graphData.edges}
          onNodeClick={setSelectedNodeId}
          onNodeDoubleClick={handleNodeDoubleClick}
        />
      </div>
      <DetailPanel
        node={graphData.nodes.find(n => n.id === selectedNodeId) ?? null}
        onOpenItem={handleOpenItem}
      />
    </div>
  );
}
```

#### Step 7b: Add init handler to `src/react/index.tsx`

Add a new `leadero-paper-graph-init` case in the `onInit` message handler, after the existing `leadero-cross-domain-init` block (after line 313).

Insert after line 313:

```tsx
      // Paper Graph init
      if (e.data?.type === 'leadero-paper-graph-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-paper-graph-init',
          <PaperGraphWindow seedItemId={e.data.seedItemId} />, getString('error-sidebar-render'));
        return;
      }
```

- [ ] Add the import at top of `index.tsx`: `import { PaperGraphWindow } from '../components/PaperGraph/PaperGraphWindow';`
- [ ] Add the init handler case after line 313
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/react/index.tsx src/react/components/PaperGraph/PaperGraphWindow.tsx
git commit -m "feat(paperGraph): add PaperGraphWindow component and init handler"
```

---

### Task 8: Entry points

**Files:**
- Modify: `src/hooks/shortcuts/window.ts`
- Modify: `src/modules/menuManager.ts`

#### Step 8a: Add shortcut

In `src/hooks/shortcuts/window.ts`, add after line 35:

```typescript
  openPaperGraph: async (_ctx: ShortcutContext) => {
    await paperGraphWindowManager.openPaperGraph();
  },
```

Add import at top:

```typescript
import paperGraphWindowManager from '../ui/paperGraph/PaperGraphWindowManager';
```

#### Step 8b: Add Tools menu entry

In `src/modules/menuManager.ts`, add a new menu item in the `items` array (after the `open-brain` line):

```typescript
    { id: "open-paper-graph", l10n: "tools-open-paper-graph", action: "openPaperGraph" },
```

#### Step 8c: Add item context menu entry

In `src/modules/menuManager.ts`, add to `MENU_ITEMS` array:

```typescript
  { id: "build-graph", l10n: "menuitem-build-graph", action: "openPaperGraph", group: "analysis" },
```

Note: `openPaperGraph` shortcut receives no itemId context — the Paper Graph window resolves the active item itself.

- [ ] Modify `src/hooks/shortcuts/window.ts` with the import and shortcut
- [ ] Modify `src/modules/menuManager.ts` with both menu entries
- [ ] Run `npx tsc --noEmit` to verify
- [ ] Commit:

```bash
git add src/hooks/shortcuts/window.ts src/modules/menuManager.ts
git commit -m "feat(paperGraph): add tools menu and context menu entries"
```

---

### Task 9: Locale keys

**Files:**
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/zh-TW/addon.ftl`
- Modify: `src/locale-keys.generated.ts` (auto-regenerated)

Add the following keys to each FTL file:

**en-US (`addon/locale/en-US/addon.ftl`):**

```ftl
# ── Paper Graph Window ──
leadero-pg-window.title = Paper Graph
tools-open-paper-graph = Paper Graph
window-init-failed = { $name } failed to initialize.
window-init-failed-retry = Please try closing and reopening the window.
```

**zh-CN (`addon/locale/zh-CN/addon.ftl`):**

```ftl
# ── Paper Graph Window ──
leadero-pg-window.title = 引文图谱
tools-open-paper-graph = 引文图谱
window-init-failed = { $name } 初始化失败。
window-init-failed-retry = 请关闭后重新打开窗口。
```

**zh-TW (`addon/locale/zh-TW/addon.ftl`):**

```ftl
# ── Paper Graph Window ──
leadero-pg-window.title = 引文圖譜
tools-open-paper-graph = 引文圖譜
window-init-failed = { $name } 初始化失敗。
window-init-failed-retry = 請關閉後重新打開視窗。
```

- [ ] Add keys to all 3 FTL files
- [ ] Run `npm run gen-locale-keys` to regenerate `src/locale-keys.generated.ts`
- [ ] Commit:

```bash
git add addon/locale/en-US/addon.ftl addon/locale/zh-CN/addon.ftl addon/locale/zh-TW/addon.ftl src/locale-keys.generated.ts
git commit -m "feat(paperGraph): add locale keys for paper graph window"
```

---

### Task 10: Build verification

- [ ] Run `npm run build` and confirm exit code 0
- [ ] Run `npx tsc --noEmit` and confirm no new errors
- [ ] In Zotero, test: Tools → Paper Graph → window opens with three-panel layout
- [ ] In Zotero, test: right-click item → Leadero → 构建知识图谱 → window opens
- [ ] Verify: click graph node → left panel highlights + right panel shows item details
- [ ] Verify: double-click graph node → graph rebuilds centered on new node
- [ ] Verify: "在 Zotero 中打开" button selects item in main pane
- [ ] Verify: DOI link opens in browser

---

### Self-Review Checklist

- [ ] **Spec coverage:** All spec sections covered (window structure, components, interactions, entries, tokens, file list)
- [ ] **No placeholders:** All steps have actual code, no TBD/TODO/implement later
- [ ] **Type consistency:** `PaperGraphData`, `PaperNode`, `PaperEdge` types match existing `CitationGraphBuilder` exports
- [ ] **Pattern consistency:** `PaperGraphWindowManager` follows `BrainWindowManager` exactly; bridge follows `BrainWindowBridge` pattern
- [ ] **No duplicates:** `PaperGraphWindow.css` uses existing tokens only; no new token conflicts
