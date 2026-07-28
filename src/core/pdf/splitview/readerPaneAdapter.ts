/**
 * splitview/readerPaneAdapter — Wraps one <browser> loading Zotero's reader.html
 * into a ReaderPaneAdapter, so the split-view factory can treat each side
 * uniformly (load PDF, get scroll container, zoom, destroy).
 *
 * Ported from zotero-split-viewer's ZoteroReaderAdapter (zoteroReaderAdapter.ts),
 * narrowed to PDF. The hard parts — createReader config + cloneInto + ftl — live
 * in readerConfig.ts; this file orchestrates browser load → createReader → poll
 * for the internal _reader, and exposes the scroll container the sync engine
 * listens on.
 *
 * Cross-realm access pattern (used throughout):
 *   browser.contentWindow → wrappedJSObject (unwraps XPCNativeWrapper) → content globals
 *
 * @module core/pdf/splitview/readerPaneAdapter
 */

import type { ReaderPaneAdapter, ReaderPaneAttachOptions } from "./types";
import { buildReaderConfig, cloneIntoConfig } from "./readerConfig";

// ─── Browser creation (zoteroReaderAdapter.ts:70-82) ─────────────────

/**
 * Create a <browser> pointing at Zotero's reader.html. Each browser is an
 * independent JS compartment that will host one reader instance.
 */
export function createReaderBrowser(win: Window): any {
  const doc = (win as any).document;
  const browser = doc.createXULElement("browser");
  browser.setAttribute("type", "content");
  browser.setAttribute("transparent", "true");
  browser.setAttribute("src", "resource://zotero/reader/reader.html");
  browser.style.flex = "1 1 0";
  browser.style.minWidth = "200px";
  browser.style.maxWidth = "none";
  browser.style.overflow = "hidden";
  browser.style.boxSizing = "border-box";
  return browser;
}

// ─── Adapter ─────────────────────────────────────────────────────────

export class ReaderPane implements ReaderPaneAdapter {
  readonly item: any;
  browser: any;
  ready = false;
  suppressOnChangeViewState = false;

  private tabID = "";
  private side: "left" | "right" = "left";

  constructor(item: any) {
    this.item = item;
  }

  /**
   * Load reader.html and start a reader instance via the page's createReader
   * global. Await resolves once the internal _reader is available.
   */
  async attach(browser: any, opts: ReaderPaneAttachOptions): Promise<void> {
    this.browser = browser;
    this.tabID = opts.tabID;
    this.side = opts.side;

    await this.waitForBrowserLoad(browser);
    const win: any = browser.contentWindow;
    const wrappedWin = win.wrappedJSObject || win;

    const config = buildReaderConfig(this.item, {
      initialState: opts.initialState,
      onOpenContextMenu: opts.onOpenContextMenu,
      onChangeViewState: opts.onChangeViewState,
    });

    wrappedWin.createReader(cloneIntoConfig(config, win));
    await this.waitForInternalReader();
    this.ready = true;
  }

  /** Wait for the <browser> to finish loading reader.html. */
  private waitForBrowserLoad(browser: any): Promise<void> {
    return new Promise((resolve) => {
      if (browser.contentDocument?.readyState === "complete") {
        resolve();
        return;
      }
      const listener = () => {
        browser.removeEventListener("load", listener, true);
        resolve();
      };
      browser.addEventListener("load", listener, true);
    });
  }

  /** Poll up to 10s for the content-side _reader to appear. */
  private async waitForInternalReader(): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < 10000) {
      if (this.getInternalReader()) return;
      await (Zotero as any).Promise.delay(50);
    }
  }

  /** The content-side reader instance living inside reader.html's own window. */
  private getInternalReader(): any {
    if (!this.browser?.contentWindow) return null;
    const win: any = this.browser.contentWindow;
    const wrappedWin = win.wrappedJSObject || win;
    return wrappedWin._reader || null;
  }

  /** The outer Zotero.Reader wrapper registered in Zotero.Reader._readers. */
  private getOuterReader(): any {
    const readers = (Zotero.Reader as any)._readers || [];
    return readers.find((r: any) => r._iframe === this.browser) || null;
  }

  /**
   * The scroll DOM element the sync engine listens on. Reaches four levels deep:
   * browser → reader.html → internal iframe → pdf.js's #viewerContainer.
   */
  getScrollContainer(): any {
    const internalReader = this.getInternalReader();
    const primaryView = internalReader?._primaryView;
    const iframe = primaryView?._iframe;
    const iframeWin: any = iframe?.contentWindow;
    if (!iframeWin) return null;
    const wrappedWin = iframeWin.wrappedJSObject || iframeWin;
    const doc = wrappedWin.document;
    if (!doc) return null;
    // pdf.js names its scroll wrapper #viewerContainer.
    return doc.getElementById("viewerContainer") || doc.scrollingElement || doc.documentElement || null;
  }

  getPosition(): {
    scrollTop: number;
    scrollLeft: number;
    scrollHeight: number;
    scrollWidth: number;
    clientHeight: number;
    clientWidth: number;
  } | null {
    const el = this.getScrollContainer();
    if (!el) return null;
    return {
      scrollTop: el.scrollTop,
      scrollLeft: el.scrollLeft,
      scrollHeight: el.scrollHeight,
      scrollWidth: el.scrollWidth,
      clientHeight: el.clientHeight,
      clientWidth: el.clientWidth,
    };
  }

  zoomIn(): void {
    this.getInternalReader()?.zoomIn?.();
  }
  zoomOut(): void {
    this.getInternalReader()?.zoomOut?.();
  }
  zoomReset(): void {
    this.getInternalReader()?.zoomReset?.();
  }

  /**
   * Read precise view state (pageIndex, scale, top, left) from pdf.js.
   * Ported from zotero-split-viewer ZoteroReaderAdapter.getPreciseState (218-245).
   * Uses pdfViewer._location which is updated on every scroll (debounced).
   */
  getPreciseState(): { pageIndex: number; scale: number; top: number; left: number } | null {
    const pdfViewer = this.getPdfViewer();
    if (!pdfViewer) return null;
    const location = pdfViewer._location;
    if (!location) return null;
    return {
      pageIndex: (location.pageNumber || 1) - 1,
      scale: location.scale ?? pdfViewer.currentScaleValue ?? 1,
      top: location.top ?? 0,
      left: location.left ?? 0,
    };
  }

  /**
   * Apply precise view state to this pane (jump to page + offset).
   * Ported from zotero-split-viewer ZoteroReaderAdapter.applyPreciseState (247-295).
   * Uses _setState which internally calls pdfViewer.scrollPageIntoView — this runs
   * inside the content realm via cloneInto, so no direct DOM manipulation.
   *
   * NOTE: pdf.js _setState expects `pageNumber` (1-indexed), while our internal
   * state uses `pageIndex` (0-indexed). We add 1 before passing it in.
   *
   * The sync callback sets `suppressOnChangeViewState = true` on this pane BEFORE
   * calling applyPreciseState, and clears it after a short delay once _setState
   * completes. That flag prevents the _setState-triggered onChangeViewState from
   * ping-ponging back to the source pane.
   */
  async applyPreciseState(state: { pageIndex: number; scale: number; top: number; left: number }): Promise<void> {
    const internalReader = this.getInternalReader();
    const primaryView = internalReader?._primaryView;
    if (!primaryView?._setState) return;
    // Clamp pageIndex to valid range and convert to 1-indexed pageNumber
    const pdfViewer = this.getPdfViewer();
    const maxPage = pdfViewer?.pagesCount ?? 999;
    const clamped = {
      pageNumber: Math.max(1, Math.min(maxPage, state.pageIndex + 1)),
      scale: state.scale,
      top: state.top,
      left: state.left,
    };
    // cloneInto: _setState runs in content realm, needs a content-realm object
    const win: any = this.browser?.contentWindow;
    if (!win) return;
    const Cu = (Components as any).utils;
    const cloned = Cu.cloneInto
      ? Cu.cloneInto(clamped, win, { wrapReflectors: true })
      : clamped;
    try {
      await primaryView._setState(cloned);
    } catch (e: any) {
      Zotero.debug?.("[Leadero splitView] applyPreciseState _setState failed: " + (e?.message || String(e)));
    }
  }

  /** Get the pdf.js PDFViewer instance from the reader's iframe. */
  private getPdfViewer(): any {
    const internalReader = this.getInternalReader();
    const primaryView = internalReader?._primaryView;
    const iframe = primaryView?._iframe;
    const iframeWin: any = iframe?.contentWindow;
    if (!iframeWin) return null;
    const wrappedWin = iframeWin.wrappedJSObject || iframeWin;
    return wrappedWin?.PDFViewerApplication?.pdfViewer || null;
  }

  /**
   * Tear down: uninit the internal reader, remove it from Zotero.Reader._readers,
   * and blank the browser to release the content process. Mirrors
   * zoteroReaderAdapter.ts:307-328.
   */
  destroy(): void {
    try {
      const internal = this.getInternalReader();
      internal?.uninit?.();
      const outer = this.getOuterReader();
      if (outer) {
        const readers = (Zotero.Reader as any)._readers;
        const idx = readers?.indexOf(outer);
        if (idx !== undefined && idx >= 0) readers.splice(idx, 1);
      }
    } catch {
      /* best-effort */
    }
    if (this.browser) {
      try {
        this.browser.setAttribute("src", "about:blank");
      } catch {
        /* best-effort */
      }
    }
    this.ready = false;
  }
}
