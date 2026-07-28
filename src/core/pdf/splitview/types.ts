/**
 * splitview/types — Shared types for the XUL split-view reader module.
 *
 * The split view injects an hbox with two <browser> elements (each loading
 * Zotero's reader.html) into a reader tab, so two PDFs (source + translated)
 * display side by side. These types are the contract between the factory
 * (splitViewFactory.ts) and the per-pane adapter (readerPaneAdapter.ts).
 *
 * Ported from zotero-split-viewer's types.ts + SplitTabState (splitView.ts:56),
 * narrowed to PDF-only (the original supports epub/snapshot/markdown too).
 *
 * @module core/pdf/splitview/types
 */

/** One side of a split view. */
export type SplitSide = "left" | "right";

/**
 * Per-tab state for an open split view. Mirrors zotero-split-viewer's
 * SplitTabState (splitView.ts:56-100). All event listeners and timeouts are
 * tracked so cleanupTabResources() can remove them without leaks (XUL leaks
 * cause callbacks to fire after tab close → crashes).
 */
export interface SplitTabState {
  tabID: string;
  win: Window;
  /** The cloned container <elem id=tabID> that we re-purposed into an hbox. */
  container: any;
  /** The hbox holding leftBrowser + resizer + rightBrowser. */
  mainHbox: any;
  leftBrowser: any;
  rightBrowser: any;
  resizer: any;
  leftAdapter: ReaderPaneAdapter | null;
  rightAdapter: ReaderPaneAdapter | null;

  /** Current split ratio in [0.1, 0.9] — left share of total width. */
  splitRatio: number;

  // ── Scroll sync state (splitView.ts startSyncPolling + syncViews) ──
  /** Primary side whose scroll drives the secondary. */
  primarySide: SplitSide;
  lastPrimaryScroll: { top: number; left: number };
  /** True while dragging the resizer / zooming — pauses sync. */
  syncPaused: boolean;
  scrollHandler: ((e: Event) => void) | null;
  scrollHandlerEl: any;
  scrollSyncRAFPending: boolean;
  lastScrollSyncTime: number;

  // ── Tracked resources for leak-free cleanup ──
  eventListeners: Array<{
    target: any;
    type: string;
    listener: any;
    options?: any;
  }>;
  timeoutIds: number[];

  /** Set true during cleanup so async callbacks bail out early. */
  isCleaningUp: boolean;
}

/** Options passed to a pane adapter's attach(). */
export interface ReaderPaneAttachOptions {
  tabID: string;
  side: SplitSide;
  /** Optional saved view state (page index/scale/scroll) to restore. */
  initialState?: any;
  /** Called when the reader raises its context menu. */
  onOpenContextMenu?: (params: { x: number; y: number }) => void;
  /** Called when the reader's view state changes (scroll/page change). */
  onChangeViewState?: (state: any) => void;
}

/**
 * Interface a pane adapter implements. Mirrors zotero-split-viewer's ViewAdapter
 * (types.ts:44-73), narrowed to PDF. The factory only talks to panes through
 * this interface, so it doesn't know each side is a reader.html instance.
 */
export interface ReaderPaneAdapter {
  readonly item: any;
  /** The underlying <browser> element. */
  browser: any;
  /** True once createReader has finished and _reader is available. */
  ready: boolean;
  /**
   * When true, the pane's onChangeViewState callback will ignore view-state
   * changes. Used to suppress ping-pong when applyPreciseState is driving the
   * other pane programmatically.
   */
  suppressOnChangeViewState?: boolean;

  attach(browser: any, opts: ReaderPaneAttachOptions): Promise<void>;
  /** The single scroll DOM element sync listens on (pdf.js #viewerContainer). */
  getScrollContainer(): any;
  /** Cheap per-tick scroll snapshot. */
  getPosition(): {
    scrollTop: number;
    scrollLeft: number;
    scrollHeight: number;
    scrollWidth: number;
    clientHeight: number;
    clientWidth: number;
  } | null;
  /** Read precise view state (pageIndex, scale, top, left) from pdf.js. */
  getPreciseState(): { pageIndex: number; scale: number; top: number; left: number } | null;
  /** Apply precise view state to this pane (jump to page + offset). */
  applyPreciseState(state: { pageIndex: number; scale: number; top: number; left: number }): Promise<void>;
  zoomIn(): void;
  zoomOut(): void;
  zoomReset(): void;
  destroy(): void;
}
