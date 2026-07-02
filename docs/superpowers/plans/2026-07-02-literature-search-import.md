# 文献搜索导入页面 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a standalone literature search & import window (Tools → Leadero → Search Literature) that lets users search academic databases and import results into Zotero.

**Architecture:** Follow the existing Dashboard window pattern (XUL window + iframe + React + BaseWindowBridge). Reuse `callSearchAPI`/`deduplicateArticles`/`importArticle` from the academic-search module — no reimplementation.

**Tech Stack:** TypeScript, React, XUL, BaseWindowBridge, PostMessage

---

## File Structure

```
src/
  modules/menuManager.ts                          ← modify (add menu item)
  shortcuts/window.ts                             ← modify (add shortcut handler)
  ui/literature-search/
    LiteratureSearchWindowManager.ts              ← create (singleton)
    LiteratureSearchWindowBridge.ts               ← create (Bridge)
  react/
    index.tsx                                     ← modify (register init message)
    components/LiteratureSearch/
      LiteratureSearchDashboard.tsx               ← create (main component)
      types.ts                                    ← create (types)
  bridge/LeaderoAPI.ts                            ← modify (add literature namespace)
  bridge/types.ts                                 ← modify (add types)

addon/
  content/literature-search/
    literatureSearchWindow.xhtml                  ← create (XUL window)
    literatureSearchWindow.js                     ← create (window script)
    literature-search.html                        ← create (iframe HTML)
  content/chat/react/leadero-literature-search.css ← create (styles)
  locale/zh-CN/addon.ftl                          ← modify (i18n keys)
  locale/en-US/addon.ftl                          ← modify (i18n keys)

typings/i10n.d.ts                                 ← modify (add key types)
src/locale-keys.generated.ts                      ← modify (re-generate)
```

---

### Task 1: Menu + Shortcut Registration

**Files:**
- Modify: `src/modules/menuManager.ts:131-150` (add menu item)
- Modify: `src/shortcuts/window.ts:1-50` (add handler)

- [ ] **Step 1: Add menu item in menuManager.ts**

Add `search-literature` between `open-semantic-search` and `open-usage`:

```typescript
    { id: "open-search-literature", l10n: "tools-open-search-literature", action: "openSearchLiterature" },
```

Insert it at line 143 (after `open-semantic-search`, before the `sep-3` separator). The tools array section should look like:

```typescript
    // ── Research & Search ──
    { id: "open-research", l10n: "tools-open-research", action: "openResearchDashboard" },
    { id: "open-discovery", l10n: "tools-open-discovery", action: "openDiscoveryDashboard" },
    { id: "open-tracking", l10n: "tools-open-tracking", action: "openTrackingDashboard" },
    { id: "open-semantic-search", l10n: "tools-open-semantic-search", action: "semanticSearch" },
    { id: "open-search-literature", l10n: "tools-open-search-literature", action: "openSearchLiterature" },
    { id: "sep-3", type: "separator" },
```

- [ ] **Step 2: Add shortcut handler in window.ts**

Add the import and handler:

```typescript
import literatureSearchWindowManager from "../ui/literature-search/LiteratureSearchWindowManager";
```

Add to `windowShortcuts`:

```typescript
  openSearchLiterature: async (_ctx: ShortcutContext) => {
    await literatureSearchWindowManager.openSearchLiterature();
  },
```

- [ ] **Step 3: Verify no errors**

Run: `npx tsc --noEmit`
Expected: compilation passes (new import will error until Task 2 creates the file, that's expected)

---

### Task 2: WindowManager

**Files:**
- Create: `src/ui/literature-search/LiteratureSearchWindowManager.ts`

- [ ] **Step 1: Create WindowManager**

Copy the `SemanticSearchWindowManager.ts` pattern exactly, adapting names:

```typescript
/**
 * LiteratureSearchWindowManager — Singleton manager for the Literature Search standalone window.
 *
 * @module ui/literature-search/LiteratureSearchWindowManager
 */

import { LiteratureSearchWindowBridge } from './LiteratureSearchWindowBridge';

class LiteratureSearchWindowManager {
  private searchWin: Window | null = null;
  private bridge: LiteratureSearchWindowBridge | null = null;

  async openSearchLiterature(): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.searchWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper.
    // 也不走 _initFailed 的 close+reopen.
    const existing = wm.getMostRecentWindow('leadero:literature');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] literature search window focus error: " + _e);
      }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    const bridge = new LiteratureSearchWindowBridge();
    this.bridge = bridge;

    const searchWin = mainWindow.openDialog(
      'chrome://leadero/content/literature-search/literatureSearchWindow.xhtml',
      `leadero-literature-search-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=900,height=700',
    );

    if (!searchWin) return;

    this.searchWin = searchWin;
    bridge.initialize(searchWin);
    (searchWin as any).__literatureSearchBridge = bridge;

    searchWin.addEventListener(
      'unload',
      () => {
        if (this.searchWin === searchWin) {
          this.searchWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closeSearch(): void {
    if (this.searchWin && !(this.searchWin as any).closed) {
      try {
        this.searchWin.close();
      } catch { /* Ignore */ }
    }
    this.searchWin = null;
    this.bridge = null;
  }
}

export default new LiteratureSearchWindowManager();
```

- [ ] **Step 2: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes

---

### Task 3: XUL Window

**Files:**
- Create: `addon/content/literature-search/literatureSearchWindow.xhtml`
- Create: `addon/content/literature-search/literatureSearchWindow.js`

- [ ] **Step 1: Create .xhtml file**

```xml
<?xml version="1.0"?>
<?xml-stylesheet href="chrome://global/skin/" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/zotero.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero/skin/overlay.css" type="text/css"?>
<?xml-stylesheet href="chrome://zotero-platform/content/zotero.css" type="text/css"?>
<!DOCTYPE window>
<window
  id="leadero-literature-search-window"
  orient="vertical"
  width="900"
  height="700"
  minwidth="600"
  minheight="400"
  data-l10n-id="leadero-literature-search-window"
  persist="screenX screenY width height"
  windowtype="leadero:literature"
  xmlns="http://www.w3.org/keymaster/gatekeeper/there.is.only.xul"
  xmlns:html="http://www.w3.org/1999/xhtml">

  <linkset><html:link rel="localization" href="leadero-addon.ftl"/></linkset>
  <script type="application/javascript" src="chrome://leadero/content/literature-search/literatureSearchWindow.js"/>

  <html:div id="leadero-literature-iframe-container" class="leadero-root"
    style="position:absolute;top:0;left:0;right:0;bottom:0;display:flex;flex-direction:column;overflow:hidden;">
  </html:div>

</window>
```

- [ ] **Step 2: Create .js file**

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

function createLiteratureSearchIframe() {
  var container = document.getElementById("leadero-literature-iframe-container");
  if (!container) return;

  var initialized = false;
  var initRetries = 0;
  var MAX_INIT_RETRIES = 100;
  _initFailed = false;

  function initialize() {
    if (initialized) return;
    _bridge = _bridge || window.__literatureSearchBridge;
    if (!_bridge) {
      if (++initRetries < MAX_INIT_RETRIES && !window.__literatureDestroyed) {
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
        type: "leadero-literature-search-init",
      }, "*");
    } catch(ex) {
      initialized = false;
      _initError = ex.message || String(ex);
      if (++initRetries < MAX_INIT_RETRIES && !window.__literatureDestroyed) {
        clearTimeout(_initTimerId);
        _initTimerId = setTimeout(initialize, 100);
      }
    }
  }

  var iframe = document.createElementNS(_XHTML, "iframe");
  iframe.setAttribute("src", "chrome://leadero/content/literature-search/literature-search.html");
  iframe.setAttribute("style", "width:100%;height:100%;border:none;display:block;flex:1;");
  iframe.setAttribute("id", "leadero-literature-iframe");

  var readyHandler = function(e) {
    if (e.data && e.data.type === "leadero-literature-search-ready") {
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
    var container = document.getElementById("leadero-literature-iframe-container");
    try {
      var winName = document.l10n.formatValueSync("leadero-literature-search-window.title") || "Leadero";
      var failMsg = document.l10n.formatValueSync("window-init-failed", { name: winName }) || (winName + " failed to initialize.");
      var retryMsg = document.l10n.formatValueSync("window-init-failed-retry") || "Please try closing and reopening the window.";
      var root = _iframe ? _iframe.contentDocument && _iframe.contentDocument.getElementById("root") : null;
      if (root) {
        var detail = _initError ? '<br><br>Error: ' + _initError : '';
        root.innerHTML = '<div style="padding:40px;color:#dc2626;font-family:sans-serif;text-align:center;">' +
          '<b>' + failMsg + '</b>' +
          detail +
          '<br><br>' + retryMsg + '</div>';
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

  var bridge = _bridge || window.__literatureSearchBridge;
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
      var litTitle = document.l10n.formatValueSync("leadero-literature-search-window.title");
      if (litTitle) document.title = litTitle;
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

  _bridge = window.__literatureSearchBridge || null;

  window.addEventListener("message", onIframeMessage);
  createLiteratureSearchIframe();
}

function onUnload() {
  window.__literatureDestroyed = true;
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

- [ ] **Step 3: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes (Bridge import will error until Task 5, expected)

---

### Task 4: HTML iframe entry

**Files:**
- Create: `addon/content/literature-search/literature-search.html`

- [ ] **Step 1: Create HTML file**

```html
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Leadero Literature Search</title>
  <style>html,body{margin:0;padding:0;overflow:hidden;}</style>
</head>
<body style="background:var(--material-sidepane);">
  <div id="root" style="position:fixed;top:0;left:0;right:0;bottom:0;background:var(--material-sidepane);"></div>
  <script src="chrome://leadero/content/reactBundle.js"></script>
  <script>
    if (window.parent !== window.self) {
      window.parent.postMessage({ type: 'leadero-literature-search-ready' }, '*');
    }
    if (typeof LeaderoReact === 'undefined') {
      document.getElementById('root').innerHTML =
        '<div style="padding:20px;color:#dc2626;font-family:sans-serif;">' +
        'reactBundle.js failed to execute.</div>';
    }
  </script>
</body>
</html>
```

---

### Task 5: Bridge Implementation

**Files:**
- Create: `src/ui/literature-search/LiteratureSearchWindowBridge.ts`

- [ ] **Step 1: Create Bridge**

```typescript
/**
 * LiteratureSearchWindowBridge — Communication bridge for Literature Search iframe.
 *
 * Handles academic search (via callSearchAPI) and article import (via importArticle).
 *
 * @module ui/literature-search/LiteratureSearchWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import { getString } from '../../utils/locale';
import type { FluentMessageId } from '../../../typings/i10n';

// Academic search functions — imported from existing module
import {
  callSearchAPI,
  deduplicateArticles,
  importArticle as doImportArticle,
} from '../../core/tool/builtin/handlers/academic-search/index';

export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
}

export interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}

export class LiteratureSearchWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'literatureSearchBridge');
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
        case 'literature.search': {
          if (!payload?.query) { error = 'literature.search: missing query'; break; }

          const api = buildLeaderoAPI();
          const maxResults = payload.maxResults ?? 20;

          // Search each requested source (or all if none specified)
          const sources = payload.sources || [
            'openalex', 'semantic-scholar', 'crossref', 'arxiv',
            'biorxiv', 'core', 'europe-pmc', 'pubmed'
          ];

          const allArticles: any[] = [];
          for (const src of sources) {
            try {
              const resp = await callSearchAPI(src, payload.query, payload.year, maxResults, {
                author: payload.author,
                journal: payload.journal,
                sort: payload.sort || 'relevance',
              });
              if (resp?.articles) {
                allArticles.push(...resp.articles);
              }
            } catch { /* skip failed source */ }
          }

          // Deduplicate by DOI, then title
          const deduped = deduplicateArticles(allArticles);

          // Map to UI-friendly format
          result = deduped.slice(0, maxResults).map((a: any) => ({
            title: a.title || '',
            authors: a.authors || '',
            journal: a.journal || '',
            year: a.year || '',
            doi: a.doi || '',
            citationCount: a.citationCount ?? a.citations ?? 0,
            pdfUrl: a.pdfUrl || a.pdf_url || '',
            isOpenAccess: a.isOpenAccess || a.openAccess || false,
            abstract: a.abstract || '',
            source: a.source || '',
          }));
          break;
        }

        case 'literature.import': {
          if (!payload?.identifiers || !Array.isArray(payload.identifiers) || payload.identifiers.length === 0) {
            error = 'literature.import: missing identifiers array'; break;
          }

          const importResults: ImportResult[] = [];
          for (const rawId of payload.identifiers) {
            const id = String(rawId).trim();
            if (!id) {
              importResults.push({ success: false, title: rawId, error: 'Empty identifier', imported: false });
              continue;
            }
            try {
              const r = await doImportArticle({ identifiers: [id], type: payload.type });
              const itemResult = r.results?.[0];
              importResults.push({
                success: itemResult?.success || false,
                itemId: itemResult?.itemId,
                title: itemResult?.title || id,
                error: itemResult?.error,
                imported: itemResult?.imported || false,
              });
            } catch (e: any) {
              importResults.push({ success: false, title: id, error: e.message || String(e), imported: false });
            }
          }
          result = importResults;
          break;
        }

        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }

        default:
          error = `Unknown literature method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
```

- [ ] **Step 2: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes

---

### Task 6: React index.tsx Registration

**Files:**
- Modify: `src/react/index.tsx` (add init handler)

- [ ] **Step 1: Add init handler**

In the `onInit` function (around line 285, after the semantic init block), add:

```typescript
      // Literature Search init
      if (e.data?.type === 'leadero-literature-search-init') {
        mountDashboard(root, store, cleanup, e, 'leadero-literature-search-init',
          <LiteratureSearchDashboard />, 'Literature Search failed to render');
        return;
      }
```

Also add the import at the top:

```typescript
import { LiteratureSearchDashboard } from './components/LiteratureSearch/LiteratureSearchDashboard';
```

- [ ] **Step 2: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes

---

### Task 7: Types

**Files:**
- Create: `src/react/components/LiteratureSearch/types.ts`

- [ ] **Step 1: Create types file**

```typescript
/**
 * Shared types for Literature Search Dashboard.
 *
 * @module react/components/LiteratureSearch/types
 */

export interface ArticleResult {
  title: string;
  authors: string;
  journal: string;
  year: string;
  doi: string;
  citationCount?: number;
  pdfUrl?: string;
  isOpenAccess: boolean;
  abstract?: string;
  source: string;
}

export interface ImportResult {
  success: boolean;
  itemId?: number;
  title: string;
  error?: string;
  imported: boolean;
}

export interface SearchFilters {
  yearRange?: string;
  sources?: string[];
  sort?: 'relevance' | 'published' | 'cited';
  maxResults?: number;
  author?: string;
  journal?: string;
}

export const AVAILABLE_SOURCES: { value: string; labelKey: string }[] = [
  { value: 'openalex', labelKey: 'lit-source-openalex' },
  { value: 'semantic-scholar', labelKey: 'lit-source-semantic-scholar' },
  { value: 'crossref', labelKey: 'lit-source-crossref' },
  { value: 'arxiv', labelKey: 'lit-source-arxiv' },
  { value: 'biorxiv', labelKey: 'lit-source-biorxiv' },
  { value: 'core', labelKey: 'lit-source-core' },
  { value: 'europe-pmc', labelKey: 'lit-source-europe-pmc' },
  { value: 'pubmed', labelKey: 'lit-source-pubmed' },
];

export const SORT_OPTIONS: { value: string; labelKey: string }[] = [
  { value: 'relevance', labelKey: 'lit-sort-relevance' },
  { value: 'published', labelKey: 'lit-sort-published' },
  { value: 'cited', labelKey: 'lit-sort-cited' },
];
```

---

### Task 8: Dashboard Component

**Files:**
- Create: `src/react/components/LiteratureSearch/LiteratureSearchDashboard.tsx`

- [ ] **Step 1: Create Dashboard component**

```typescript
/**
 * LiteratureSearchDashboard — React UI for literature search and import.
 *
 * Search across academic databases, browse results, and import into Zotero.
 *
 * @module react/components/LiteratureSearch/LiteratureSearchDashboard
 */

import React, { useState, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import { semanticRequest } from '../../utils/semanticBridge';
import Button from '../ui/Button';
import ErrorBanner from '../ui/ErrorBanner';
import EmptyState from '../ui/EmptyState';
import { ArticleResult, ImportResult, SearchFilters, AVAILABLE_SOURCES, SORT_OPTIONS } from './types';

export function LiteratureSearchDashboard(): React.ReactElement {
  // Search state
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<ArticleResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchPerformed, setSearchPerformed] = useState(false);

  // Filters state
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [yearRange, setYearRange] = useState('');
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<string>('relevance');
  const [maxResults, setMaxResults] = useState(20);
  const [authorFilter, setAuthorFilter] = useState('');
  const [journalFilter, setJournalFilter] = useState('');

  // Selection + import state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [importingIds, setImportingIds] = useState<Set<number>>(new Set());
  const [importResults, setImportResults] = useState<Map<number, ImportResult>>(new Map());
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const requestId = useRef(0);

  // Derived: use all sources if none selected
  const activeSources = selectedSources.length > 0 ? selectedSources : undefined;

  const handleSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) return;

    const myId = ++requestId.current;
    setIsSearching(true);
    setSearchError(null);
    setResults([]);
    setSearchPerformed(true);
    setSelectedIds(new Set());
    setImportResults(new Map());

    try {
      const data = await semanticRequest<ArticleResult[]>('literature.search', {
        query: trimmed,
        year: yearRange || undefined,
        sources: activeSources,
        maxResults,
        sort: sortBy,
        author: authorFilter || undefined,
        journal: journalFilter || undefined,
      }, 30000);

      if (myId !== requestId.current) return;
      if (data) {
        setResults(data);
      }
    } catch (e: unknown) {
      if (myId !== requestId.current) return;
      setSearchError(e instanceof Error ? e.message : String(e));
    } finally {
      if (myId === requestId.current) setIsSearching(false);
    }
  }, [query, yearRange, activeSources, maxResults, sortBy, authorFilter, journalFilter]);

  const handleClear = useCallback(() => {
    requestId.current++;
    setIsSearching(false);
    setQuery('');
    setResults([]);
    setSearchPerformed(false);
    setSearchError(null);
    setSelectedIds(new Set());
    setImportResults(new Map());
    setYearRange('');
    setSelectedSources([]);
    setSortBy('relevance');
    setMaxResults(20);
    setAuthorFilter('');
    setJournalFilter('');
  }, []);

  const toggleSource = useCallback((source: string) => {
    setSelectedSources(prev =>
      prev.includes(source) ? prev.filter(s => s !== source) : [...prev, source]
    );
  }, []);

  const toggleSelect = useCallback((index: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(results.map((_, i) => i)));
  }, [results]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleImport = useCallback(async (article: ArticleResult, index: number) => {
    if (!article.doi) {
      setToastMessage(getString('lit-import-no-doi'));
      setTimeout(() => setToastMessage(null), 3000);
      return;
    }

    setImportingIds(prev => new Set(prev).add(index));

    try {
      const data = await semanticRequest<ImportResult[]>('literature.import', {
        identifiers: [article.doi],
      }, 30000);

      const result = data?.[0];
      if (result) {
        setImportResults(prev => new Map(prev).set(index, result));
        if (result.imported) {
          setToastMessage(getString('lit-import-success', { args: { title: article.title.slice(0, 40) } }));
          setTimeout(() => setToastMessage(null), 3000);
        }
      }
    } catch (e: unknown) {
      setImportResults(prev => new Map(prev).set(index, {
        success: false, title: article.title, error: e instanceof Error ? e.message : String(e), imported: false,
      }));
    } finally {
      setImportingIds(prev => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  }, []);

  const handleBatchImport = useCallback(async () => {
    const selectedArticles = selectedIds
      .map(i => results[i])
      .filter(a => a.doi && !importingIds.has(results.indexOf(a)));

    if (selectedArticles.length === 0) return;

    // Confirm dialog
    if (!confirm(getString('lit-batch-import-confirm', { args: { count: selectedArticles.length } }))) {
      return;
    }

    const dois = selectedArticles.map(a => a.doi!).filter(Boolean);
    const indices = Array.from(selectedIds);

    // Mark all as importing
    setImportingIds(new Set(indices));

    try {
      const data = await semanticRequest<ImportResult[]>('literature.import', {
        identifiers: dois,
      }, 60000);

      const resultsMap = new Map(importResults);
      data?.forEach((r: ImportResult, i: number) => {
        if (i < indices.length) {
          resultsMap.set(indices[i], r);
        }
      });
      setImportResults(resultsMap);

      const successCount = data?.filter((r: ImportResult) => r.imported).length ?? 0;
      setToastMessage(getString('lit-batch-import-done', { args: { count: successCount, total: dois.length } }));
      setTimeout(() => setToastMessage(null), 4000);
    } catch (e: unknown) {
      setToastMessage(getString('lit-batch-import-error', { args: { error: e instanceof Error ? e.message : String(e) } }));
      setTimeout(() => setToastMessage(null), 4000);
    } finally {
      setImportingIds(new Set());
    }
  }, [selectedIds, results, importingIds, importResults]);

  const selectedCount = selectedIds.size;
  const importCount = Array.from(importResults.values()).filter(r => r.imported).length;

  return (
    <div className="literature-search-dashboard">
      {/* Search bar */}
      <div className="lit-search-row">
        <input
          className="leadero-form-input lit-search-input"
          type="text"
          placeholder={getString('lit-search-placeholder')}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !isSearching) handleSearch();
          }}
        />
        <Button
          variant="solid"
          size="md"
          disabled={isSearching || !query.trim()}
          onClick={handleSearch}
        >
          {isSearching ? getString('common-searching') : getString('common-search')}
        </Button>
        <Button
          variant="outline"
          size="md"
          onClick={handleClear}
        >
          {getString('btn-clear')}
        </Button>
      </div>

      {/* Advanced filters toggle */}
      <button
        className="lit-advanced-toggle"
        onClick={() => setShowAdvanced(v => !v)}
      >
        {showAdvanced ? getString('lit-advanced-hide') : getString('lit-advanced-show')}
      </button>

      {showAdvanced && (
        <div className="lit-advanced-filters">
          <div className="lit-filter-group">
            <label className="leadero-form-label">{getString('lit-year-range')}</label>
            <input
              className="leadero-form-input"
              type="text"
              placeholder="e.g. 2022-2024"
              value={yearRange}
              onChange={e => setYearRange(e.target.value)}
            />
          </div>
          <div className="lit-filter-group">
            <label className="leadero-form-label">{getString('lit-filter-sources')}</label>
            <div className="lit-source-chips">
              {AVAILABLE_SOURCES.map(s => (
                <button
                  key={s.value}
                  className={`lit-source-chip ${selectedSources.includes(s.value) ? 'active' : ''}`}
                  onClick={() => toggleSource(s.value)}
                >
                  {getString(s.labelKey)}
                </button>
              ))}
            </div>
          </div>
          <div className="lit-filter-row">
            <div className="lit-filter-group">
              <label className="leadero-form-label">{getString('lit-sort')}</label>
              <select
                className="leadero-form-input"
                value={sortBy}
                onChange={e => setSortBy(e.target.value)}
              >
                {SORT_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{getString(o.labelKey)}</option>
                ))}
              </select>
            </div>
            <div className="lit-filter-group">
              <label className="leadero-form-label">{getString('lit-max-results')}</label>
              <input
                className="leadero-form-input"
                type="number"
                min={1}
                max={50}
                value={maxResults}
                onChange={e => setMaxResults(Math.max(1, Math.min(50, parseInt(e.target.value) || 20)))}
              />
            </div>
            <div className="lit-filter-group">
              <label className="leadero-form-label">{getString('lit-filter-author')}</label>
              <input
                className="leadero-form-input"
                type="text"
                placeholder={getString('lit-filter-author-placeholder')}
                value={authorFilter}
                onChange={e => setAuthorFilter(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Error banner */}
      {searchError && (
        <ErrorBanner message={searchError} onDismiss={() => setSearchError(null)} />
      )}

      {/* Toast */}
      {toastMessage && (
        <div className="lit-toast">{toastMessage}</div>
      )}

      {/* Results header + actions */}
      {searchPerformed && results.length > 0 && (
        <div className="lit-results-header">
          <span className="lit-results-count">
            {getString('lit-results-count', { args: { count: results.length } })}
          </span>
          <div className="lit-results-actions">
            <Button variant="ghost" size="compact" onClick={selectAll}>
              {getString('lit-select-all')}
            </Button>
            <Button variant="ghost" size="compact" onClick={clearSelection}>
              {getString('lit-clear-selection')}
            </Button>
            <Button
              variant="solid"
              size="md"
              disabled={selectedCount === 0}
              onClick={handleBatchImport}
            >
              {getString('lit-import-selected', { args: { count: selectedCount } })}
            </Button>
          </div>
        </div>
      )}

      {/* Import status footer */}
      {importCount > 0 && (
        <div className="lit-import-status">
          {getString('lit-imported-count', { args: { count: importCount } })}
        </div>
      )}

      {/* Search results */}
      {isSearching ? (
        <EmptyState icon={<div className="leadero-spinner" />} />
      ) : results.length === 0 && searchPerformed ? (
        <div className="lit-empty">
          <div className="leadero-empty-desc">{getString('lit-no-results')}</div>
        </div>
      ) : results.length > 0 ? (
        <div className="lit-results-list">
          {results.map((article, index) => {
            const importResult = importResults.get(index);
            const isImporting = importingIds.has(index);
            const isSelected = selectedIds.has(index);
            const isImported = importResult?.imported;

            return (
              <div
                key={`${article.doi || index}-${index}`}
                className={`lit-result-card ${isSelected ? 'selected' : ''} ${isImported ? 'imported' : ''}`}
              >
                <div className="lit-result-main">
                  <input
                    type="checkbox"
                    className="lit-result-checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(index)}
                    disabled={isImporting || isImported}
                  />
                  <div className="lit-result-content">
                    <div className="lit-result-title">{article.title}</div>
                    <div className="lit-result-authors">{article.authors}</div>
                    <div className="lit-result-meta">
                      <span className="lit-result-journal">{article.journal}</span>
                      <span className="lit-result-year">({article.year})</span>
                      {article.citationCount != null && (
                        <span className="lit-result-citations">
                          {getString('lit-citations', { args: { count: article.citationCount } })}
                        </span>
                      )}
                    </div>
                    {article.doi && (
                      <div className="lit-result-doi">DOI: {article.doi}</div>
                    )}
                    <div className="lit-result-tags">
                      {article.pdfUrl && (
                        <span className="lit-tag lit-tag-pdf">{getString('lit-tag-pdf')}</span>
                      )}
                      {article.isOpenAccess && (
                        <span className="lit-tag lit-tag-oa">{getString('lit-tag-oa')}</span>
                      )}
                      <span className="lit-tag lit-tag-source">{article.source}</span>
                    </div>
                  </div>
                  <div className="lit-result-action">
                    {isImported ? (
                      <span className="lit-imported-badge">{getString('lit-imported')}</span>
                    ) : isImporting ? (
                      <Button variant="outline" size="compact" disabled>
                        <span className="leadero-spinner-sm" />
                        {getString('lit-importing')}
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="compact"
                        disabled={!article.doi}
                        onClick={() => handleImport(article, index)}
                      >
                        {getString('lit-import-btn')}
                      </Button>
                    )}
                  </div>
                </div>
                {importResult?.error && (
                  <div className="lit-result-error">{importResult.error}</div>
                )}
              </div>
            );
          })}
        </div>
      ) : !searchPerformed ? (
        <div className="lit-initial">
          <div className="leadero-empty-desc">{getString('lit-initial-hint')}</div>
        </div>
      ) : null}
    </div>
  );
}

export default LiteratureSearchDashboard;
```

- [ ] **Step 2: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes (getString keys will be missing until i18n is added, that's handled in Task 10)

---

### Task 9: CSS

**Files:**
- Create: `addon/content/chat/react/leadero-literature-search.css`

- [ ] **Step 1: Create CSS file**

```css
/*
 * leadero-literature-search.css
 * Styles for the Literature Search & Import Dashboard.
 * Uses design tokens from leadero-tokens.css.
 */

/* ==================== Layout ==================== */

.literature-search-dashboard {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: var(--space-4);
  gap: var(--space-3);
  overflow: hidden;
}

/* ==================== Search Bar ==================== */

.lit-search-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.lit-search-input {
  flex: 1;
  min-width: 0;
}

/* ==================== Advanced Filters ==================== */

.lit-advanced-toggle {
  background: none;
  border: none;
  color: var(--accent-blue);
  font-size: var(--text-sm);
  cursor: pointer;
  padding: var(--space-1) 0;
  text-align: left;
  font-family: var(--font-sans);
}

.lit-advanced-toggle:hover {
  text-decoration: underline;
}

.lit-advanced-filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: var(--fill-secondary);
  border-radius: var(--radius-md);
}

.lit-filter-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.lit-filter-row {
  display: flex;
  gap: var(--space-3);
}

.lit-filter-row .lit-filter-group {
  flex: 1;
  min-width: 120px;
}

.lit-source-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1-5);
}

.lit-source-chip {
  padding: var(--space-1) var(--space-2-5);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-sm);
  background: var(--fill-primary);
  color: var(--fill-secondary);
  font-size: var(--text-xs);
  cursor: pointer;
  font-family: var(--font-sans);
  transition: background 0.15s, color 0.15s;
}

.lit-source-chip:hover {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.lit-source-chip.active {
  background: var(--accent-blue);
  color: #fff;
  border-color: var(--accent-blue);
}

/* ==================== Results Header ==================== */

.lit-results-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--fill-quarternary);
  border-bottom: 1px solid var(--fill-quarternary);
}

.lit-results-count {
  font-size: var(--text-sm);
  color: var(--fill-secondary);
  font-weight: 500;
}

.lit-results-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

/* ==================== Import Status ==================== */

.lit-import-status {
  font-size: var(--text-sm);
  color: var(--accent-green);
  padding: var(--space-1) 0;
}

/* ==================== Toast ==================== */

.lit-toast {
  padding: var(--space-2-5) var(--space-4);
  background: var(--fill-secondary);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  color: var(--fill-primary);
  box-shadow: var(--shadow-sm);
  animation: lit-fade-in 0.2s ease;
}

@keyframes lit-fade-in {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}

/* ==================== Result Cards ==================== */

.lit-results-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  overflow-y: auto;
  flex: 1;
  padding-right: var(--space-1);
}

.lit-result-card {
  background: var(--fill-primary);
  border: 1px solid var(--fill-quarternary);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.15s, background 0.15s;
}

.lit-result-card:hover {
  border-color: var(--accent-blue-ring);
}

.lit-result-card.selected {
  border-color: var(--accent-blue);
  background: var(--accent-blue-bg);
}

.lit-result-card.imported {
  border-color: var(--accent-green);
  background: var(--accent-green-bg);
}

.lit-result-main {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
}

.lit-result-checkbox {
  margin-top: var(--space-1);
  accent-color: var(--accent-blue);
  cursor: pointer;
  width: 16px;
  height: 16px;
}

.lit-result-checkbox:disabled {
  opacity: 0.4;
  cursor: default;
}

.lit-result-content {
  flex: 1;
  min-width: 0;
}

.lit-result-title {
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--accent-blue);
  line-height: 1.4;
  margin-bottom: var(--space-1);
  word-break: break-word;
}

.lit-result-authors {
  font-size: var(--text-sm);
  color: var(--fill-secondary);
  margin-bottom: var(--space-1);
}

.lit-result-meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--text-xs);
  color: var(--fill-secondary);
  margin-bottom: var(--space-1);
  opacity: 0.8;
}

.lit-result-journal {
  font-style: italic;
}

.lit-result-year {
  opacity: 0.7;
}

.lit-result-citations {
  color: var(--accent-yellow-text);
}

.lit-result-doi {
  font-size: var(--text-xs);
  color: var(--fill-secondary);
  opacity: 0.6;
  font-family: var(--font-mono);
  margin-bottom: var(--space-1-5);
}

.lit-result-tags {
  display: flex;
  gap: var(--space-1-5);
}

.lit-tag {
  font-size: var(--text-2xs);
  padding: 1px var(--space-1-5);
  border-radius: var(--radius-xs);
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.lit-tag-pdf {
  background: var(--accent-green-bg);
  color: var(--accent-green);
}

.lit-tag-oa {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
}

.lit-tag-source {
  background: var(--fill-quarternary);
  color: var(--fill-secondary);
}

.lit-result-action {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.lit-imported-badge {
  font-size: var(--text-sm);
  color: var(--accent-green);
  font-weight: 500;
}

.lit-result-error {
  margin-top: var(--space-2);
  padding: var(--space-2);
  background: var(--accent-red-bg);
  color: var(--accent-red);
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
}

/* ==================== Empty States ==================== */

.lit-initial,
.lit-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-8);
}

/* ==================== Spinner helpers ==================== */

.leadero-spinner-sm {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid var(--fill-quarternary);
  border-top-color: var(--accent-blue);
  border-radius: 50%;
  animation: leadero-spin 0.6s linear infinite;
}

@keyframes leadero-spin {
  to { transform: rotate(360deg); }
}

/* ==================== Scrollbar ==================== */

.lit-results-list::-webkit-scrollbar {
  width: 6px;
}

.lit-results-list::-webkit-scrollbar-thumb {
  background: var(--fill-quarternary);
  border-radius: 3px;
}

.lit-results-list::-webkit-scrollbar-track {
  background: transparent;
}
```

- [ ] **Step 2: Register CSS in react/index.tsx**

Add to the imports and injectStyles call:

```typescript
import literatureSearchCss from '../../addon/content/chat/react/leadero-literature-search.css';
```

And in `injectStyles(...)`:
```typescript
    literatureSearchCss,
```

Add it right after `semanticDashboardCss` in both places.

- [ ] **Step 3: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes

---

### Task 10: i18n

**Files:**
- Modify: `addon/locale/zh-CN/addon.ftl`
- Modify: `addon/locale/en-US/addon.ftl`
- Modify: `typings/i10n.d.ts`
- Modify: `src/locale-keys.generated.ts`

- [ ] **Step 1: Add zh-CN keys to addon.ftl**

Append at the end of `addon/locale/zh-CN/addon.ftl`:

```ftl
# ============================================================
# Literature Search Window
# ============================================================

leadero-literature-search-window = 文献搜索

# Tools menu
tools-open-search-literature = 搜索文献

# Search
lit-search-placeholder = 输入关键词、DOI 或论文标题...
lit-initial-hint = 输入关键词搜索学术文献，结果可直接导入 Zotero
lit-no-results = 未找到匹配结果，请尝试调整关键词或筛选条件
lit-results-count = 结果 ({ $count })
lit-select-all = 全选
lit-clear-selection = 清除选择
lit-import-selected = 导入选中 ({ $count })
lit-imported-count = 已导入 { $count } 篇

# Advanced filters
lit-advanced-show = 高级筛选
lit-advanced-hide = 收起筛选
lit-year-range = 年份范围
lit-filter-sources = 数据源
lit-sort = 排序
lit-sort-relevance = 相关度
lit-sort-published = 最新发表
lit-sort-cited = 引用最多
lit-max-results = 结果数
lit-filter-author = 作者
lit-filter-author-placeholder = 按作者筛选（可选）

# Sources
lit-source-openalex = OpenAlex
lit-source-semantic-scholar = Semantic Scholar
lit-source-crossref = CrossRef
lit-source-arxiv = arXiv
lit-source-biorxiv = bioRxiv
lit-source-core = CORE
lit-source-europe-pmc = Europe PMC
lit-source-pubmed = PubMed

# Result card
lit-citations = 引用 { $count }
lit-tag-pdf = PDF
lit-tag-oa = OA

# Import
lit-import-btn = 导入
lit-importing = 导入中...
lit-imported = 已导入
lit-import-success = 已导入: { $title }
lit-import-no-doi = 该条目缺少 DOI，无法导入
lit-import-error = 导入失败: { $error }

# Batch import
lit-batch-import-confirm = 确定导入选中的 { $count } 篇文献到 Zotero？
lit-batch-import-done = 批量导入完成: { $count }/{ $total } 篇成功
lit-batch-import-error = 批量导入出错: { $error }
```

- [ ] **Step 2: Add en-US keys to addon.ftl**

Append at the end of `addon/locale/en-US/addon.ftl`:

```ftl
# ============================================================
# Literature Search Window
# ============================================================

leadero-literature-search-window = Search Literature

# Tools menu
tools-open-search-literature = Search Literature

# Search
lit-search-placeholder = Enter keywords, DOI, or paper title...
lit-initial-hint = Search academic literature and import results directly into Zotero
lit-no-results = No results found. Try adjusting your query or filters.
lit-results-count = Results ({ $count })
lit-select-all = Select All
lit-clear-selection = Clear Selection
lit-import-selected = Import Selected ({ $count })
lit-imported-count = Imported { $count }

# Advanced filters
lit-advanced-show = Advanced Filters
lit-advanced-hide = Hide Filters
lit-year-range = Year Range
lit-filter-sources = Data Sources
lit-sort = Sort By
lit-sort-relevance = Relevance
lit-sort-published = Recent
lit-sort-cited = Most Cited
lit-max-results = Max Results
lit-filter-author = Author
lit-filter-author-placeholder = Filter by author (optional)

# Sources
lit-source-openalex = OpenAlex
lit-source-semantic-scholar = Semantic Scholar
lit-source-crossref = CrossRef
lit-source-arxiv = arXiv
lit-source-biorxiv = bioRxiv
lit-source-core = CORE
lit-source-europe-pmc = Europe PMC
lit-source-pubmed = PubMed

# Result card
lit-citations = { $count } citations
lit-tag-pdf = PDF
lit-tag-oa = OA

# Import
lit-import-btn = Import
lit-importing = Importing...
lit-imported = Imported
lit-import-success = Imported: { $title }
lit-import-no-doi = This entry has no DOI and cannot be imported
lit-import-error = Import failed: { $error }

# Batch import
lit-batch-import-confirm = Import { $count } selected articles into Zotero?
lit-batch-import-done = Batch import complete: { $count }/{ $total } succeeded
lit-batch-import-error = Batch import error: { $error }
```

- [ ] **Step 3: Add types to i10n.d.ts**

Find `typings/i10n.d.ts` and add the new keys to the appropriate sections. The keys to add are:

```
leadero-literature-search-window
tools-open-search-literature
lit-search-placeholder
lit-initial-hint
lit-no-results
lit-results-count
lit-select-all
lit-clear-selection
lit-import-selected
lit-imported-count
lit-advanced-show
lit-advanced-hide
lit-year-range
lit-filter-sources
lit-sort
lit-sort-relevance
lit-sort-published
lit-sort-cited
lit-max-results
lit-filter-author
lit-filter-author-placeholder
lit-source-openalex
lit-source-semantic-scholar
lit-source-crossref
lit-source-arxiv
lit-source-biorxiv
lit-source-core
lit-source-europe-pmc
lit-source-pubmed
lit-citations
lit-tag-pdf
lit-tag-oa
lit-import-btn
lit-importing
lit-imported
lit-import-success
lit-import-no-doi
lit-import-error
lit-batch-import-confirm
lit-batch-import-done
lit-batch-import-error
```

- [ ] **Step 4: Re-generate locale-keys.generated.ts**

Run: `node scripts/gen-locale-keys.cjs`

- [ ] **Step 5: Verify compilation**

Run: `npx tsc --noEmit`
Expected: passes

---

## Verification Checklist

After all tasks complete:

- [ ] `npx tsc --noEmit` passes with zero errors
- [ ] `Tools → Leadero → 搜索文献` menu item appears
- [ ] Clicking it opens a new XUL window (900x700)
- [ ] Window loads React Dashboard with GlobeSpinner → renders LiteratureSearchDashboard
- [ ] Search box accepts input, Enter triggers search
- [ ] Advanced filters toggle works (year, sources, sort, max results, author)
- [ ] Results display as cards with title, authors, journal, year, DOI, tags
- [ ] Checkbox selection works (single + select all + clear)
- [ ] Single import button imports to Zotero and shows "已导入" badge
- [ ] Batch import with confirmation works
- [ ] Toast messages appear for success/error
- [ ] Theme injection works (dark/light mode)
- [ ] Ctrl+W closes window
- [ ] Re-opening window focuses existing (nsIWindowMediator)
- [ ] No `var(--xxx, fallback)` patterns in CSS
- [ ] No `console.log` in new code
- [ ] All i18n keys present in zh-CN and en-US FTL files
- [ ] No bare locale key strings in React (all via `getString()`)
