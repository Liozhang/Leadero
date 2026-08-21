/**
 * splitview/readerConfig — Construct the config object passed to reader.html's
 * internal `createReader()` global, plus the Fluent localization it requires.
 *
 * Ported from zotero-split-viewer's ZoteroReaderAdapter (zoteroReaderAdapter.ts:45-132).
 * The reader.html page exposes a `createReader(config)` global (NOT a Zotero
 * xpcom API); we reach it via the browser's contentWindow.wrappedJSObject and
 * pass a cloneInto'd config so the content realm can read it without Xray
 * wrappers. See research doc §4.3.
 *
 * @module core/pdf/splitview/readerConfig
 */

/**
 * Build the Fluent (.ftl) file *contents* array the Zotero 8/9 reader iterates
 * in `options.ftl`. Locales are reversed so the primary locale overrides its
 * fallbacks. Missing files are skipped; on any failure we return [] (still
 * iterable, so createReader won't crash with "options.ftl is undefined").
 *
 * Mirrors Zotero itself (chrome://zotero/content/xpcom/reader.js) and
 * zoteroReaderAdapter.ts:45-68.
 */
export function buildReaderFtl(): string[] {
  try {
    const services: any = (globalThis as any).Services;
    const locales: string[] = (services.locale.appLocalesAsBCP47 || []).slice().reverse();
    const ftlURLs: string[] = [];
    for (const locale of locales) {
      ftlURLs.push(
        `resource://app/localization/${locale}/branding/brand.ftl`,
        `resource://app/localization/${locale}/zotero.ftl`,
        `resource://app/localization/${locale}/reader.ftl`,
      );
    }
    const ftl: string[] = [];
    for (const url of ftlURLs) {
      try {
        ftl.push((Zotero as any).File.getContentsFromURL(url));
      } catch (e) {
        Zotero.debug("[Leadero] readerConfig: " + e);
        /* locale file missing — skip */
      }
    }
    return ftl;
  } catch (e) {
    Zotero.debug("[Leadero] readerConfig: " + e);
    return [];
  }
}

export interface ReaderConfigOptions {
  /** Saved view state to restore (page/scale/scroll), or undefined. */
  initialState?: any;
  onOpenContextMenu?: (params: { x: number; y: number }) => void;
  /** Called when reader's view state changes (scroll/page change). */
  onChangeViewState?: (state: any) => void;
}

/**
 * Build the config object for createReader(). The attachment is loaded via the
 * `zotero://attachment/` protocol — reader.html's pdf.js resolves it back to
 * Zotero for the file stream (no explicit getFilePathAsync needed).
 *
 * `readOnly: true` + empty annotations → a clean view, no annotation editing.
 * This suits the translated-PDF pane; the source pane could later allow edits.
 */
export function buildReaderConfig(item: any, opts: ReaderConfigOptions = {}): Record<string, any> {
  return {
    type: "pdf",
    data: {
      url: `zotero://attachment/${(Zotero as any).API.getLibraryPrefix(item.libraryID)}/items/${item.key}/`,
    },
    annotations: [],
    readOnly: true,
    // Zotero 8/9 reader iterates options.ftl to localize UI; missing → blank pane.
    ftl: buildReaderFtl(),
    primaryViewState: opts.initialState || undefined,
    onOpenContextMenu: (params: { x: number; y: number }) => {
      opts.onOpenContextMenu?.(params);
    },
    // view-state callback: reader calls this on page change (debounced). It fires
    // from inside the content realm, so it crosses realms safely (no cross-realm
    // scroll-event issues). NOTE: it fires on page-flip but NOT reliably on
    // within-page scrollbar drag — so split-view sync is driven by a polling
    // loop (startSyncLoop in splitViewFactory), and this callback just nudges
    // that loop to run an immediate check on a page change.
    onChangeViewState: (state: any) => {
      opts.onChangeViewState?.(state);
    },
    onOpenLink: (url: string) => (Zotero as any).launchURL(url),
  };
}

/**
 * Clone a config object from the privileged realm into the reader content realm
 * so createReader() can iterate/call it. wrapReflectors lets returned DOM
 * reflectors come back; cloneFunctions makes the callbacks callable from content.
 *
 * Mirrors zoteroReaderAdapter.ts:127-132 (Components.utils.cloneInto).
 */
export function cloneIntoConfig(config: Record<string, any>, contentWin: any): any {
  const Cu = (Components as any).utils;
  // Cu.cloneInto exists in Gecko; if absent (very old), fall back to the raw
  // object — createReader may still work for plain data, though callbacks won't.
  if (Cu && typeof Cu.cloneInto === "function") {
    return Cu.cloneInto(config, contentWin, {
      wrapReflectors: true,
      cloneFunctions: true,
    });
  }
  return config;
}
