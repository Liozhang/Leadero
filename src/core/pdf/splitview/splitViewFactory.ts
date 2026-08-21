/**
 * splitview/splitViewFactory — Orchestrates the tab-internal split-view reader.
 *
 * Injects an hbox with two <browser> elements (each loading reader.html) into a
 * reader tab, so two PDFs display side by side. This is the "ability layer 2"
 * from the research doc — the split-view reader itself (translation pipeline is
 * layer 1, already done).
 *
 * Ported from zotero-split-viewer's splitView.ts (1202 lines), narrowed to
 * PDF-only and rewritten to fit Leadero's architecture. Core mechanism:
 *   1. Zotero_Tabs.add({type:"reader"}) → creates an empty tab container
 *      <elem id=tabID> that we re-purpose.
 *   2. cloneNode(false) the container to strip prior reader listeners, re-attach
 *      the shim methods Zotero's contextPane expects, restyle as a flex row.
 *   3. Two createReaderBrowser() + a 5px resizer <box> into an <hbox>.
 *   4. Each browser loads reader.html; we call its createReader() global with a
 *      cloneInto'd config to start a reader instance per pane.
 *
 * Sync (Step 4) and menu registration (Step 5) are added incrementally; this
 * first version focuses on the existence-gate: can two readers load side by
 * side in a real Zotero tab?
 *
 * @module core/pdf/splitview/splitViewFactory
 */

import type { SplitTabState, ReaderPaneAdapter, SplitSide } from "./types";
import { getString } from "../../../utils/locale";
import { createReaderBrowser, ReaderPane } from "./readerPaneAdapter";

/** Zotero.debug 受调试输出开关控制；无 Zotero 上下文（node 测试）时静默丢弃。
 *  常规失败（JRE 安装失败等）不该占 console.error 恒刷错误通道。 */
function zoteroDebug(msg: string): void {
  try {
    (globalThis as any).Zotero?.debug?.(msg);
  } catch (e) {
    Zotero.debug("[Leadero] splitViewFactory: " + e);
    /* best-effort */
  }
}

// ─── Sync helpers (exported for unit testing) ─────────────────────────

/**
 * Convert a content-realm onChangeViewState payload into the internal
 * {pageIndex, scale, top, left} shape.
 *
 * pdf.js reports `pageNumber` (1-indexed); our internal state uses `pageIndex`
 * (0-indexed). `top`/`left` are pixel offsets within the page (the same units
 * pdf.js stores in `PDFViewer._location` and consumes in `_setState`), so they
 * pass through unchanged.
 */
export function viewStateToInternal(viewState: any): {
  pageIndex: number;
  scale: number;
  top: number;
  left: number;
} | null {
  // Zotero's reader fires onChangeViewState with a null payload during tab
  // close / switch / teardown. Without this guard we threw
  // "can't access property 'pageNumber', viewState is null" (repeated in the
  // console during split-view teardown). Returning null lets callers no-op.
  if (!viewState || typeof viewState !== "object") return null;
  return {
    pageIndex: (viewState.pageNumber || 1) - 1,
    scale: viewState.scale ?? 1,
    top: viewState.top ?? 0,
    left: viewState.left ?? 0,
  };
}

/**
 * Return true when `curr` differs from `prev` by more than trivial jitter.
 *
 * `top`/`left` are pixel offsets (per pdf.js _location), so the default
 * threshold of 8px ignores sub-pixel/CSS rounding noise but still catches a
 * real scrollbar drag. A page change always counts as a difference.
 */
export function statesDiffer(
  curr: { pageIndex: number; top: number; left: number },
  prev: { pageIndex: number; top: number; left: number } | null,
  threshold = 8,
): boolean {
  if (!prev) return true;
  if (curr.pageIndex !== prev.pageIndex) return true;
  if (Math.abs((curr.top ?? 0) - (prev.top ?? 0)) > threshold) return true;
  if (Math.abs((curr.left ?? 0) - (prev.left ?? 0)) > threshold) return true;
  return false;
}

// ─── Module state: one entry per open split-view tab ──────────────────

const stateMap = new Map<string, SplitTabState>();

// ─── Scroll sync: fraction-based mirror (two-tier) ────────────────────
//
// WHY MIRROR scrollTop (not _setState): the page+offset approach went through
// pdf.js _setState → scrollPageIntoView, which (a) runs a SMOOTH-SCROLL
// animation → perceptible lag, and (b) blended a real-time currentPageNumber
// with a debounced _location.top into an impossible state on page boundaries →
// the pane jumped back to page 1. Mirroring scrollTop directly is INSTANT (no
// animation), crosses page boundaries automatically, and needs no page math.
//
// We mirror by FRACTION (scrollTop / scrollable range) so the two panes stay
// aligned even when their total heights differ (different page counts / fonts
// in a source-vs-translated pair). getScrollFraction()/setScrollFraction() do
// the work; both read live bounds, so it stays correct after resizer drags.
//
// FAST PATH: a 'scroll' listener injected INTO each pane's pdf.js content realm
// (Cu.exportFunction) bridges back to chrome and calls requestSync(), which
// rAF-batches the burst into one doSyncCheck per frame.
// SLOW PATH: a ~400ms backstop interval, in case injection failed or an event
// was missed.
//
// Ping-pong prevention: mirrorGuard is set while our own setScrollFraction is
// propagating, so the target pane's resulting scroll event is ignored as a
// "user move". The fraction thresholds in doSyncCheck also ignore sub-pixel
// noise.

const SYNC_INTERVAL = 400; // ms — backstop poll only; fast path is event-driven
/** Ignore fraction deltas below this (sub-pixel / rounding noise). */
const FRACTION_THRESHOLD = 0.002;
/** Ignore scale deltas below this (float noise in pdf.js scale math). */
const SCALE_THRESHOLD = 0.001;
/** pdf.js named zoom modes — mirrored as MODES, not resolved numbers. */
const NAMED_ZOOM_MODES = new Set([
  "auto",
  "page-actual",
  "page-fit",
  "page-width",
]);
/**
 * How long to pause scroll mirroring after a zoom change. pdf.js re-renders
 * pages asynchronously after a scale change: scrollHeight grows in steps,
 * scrollTop re-anchors late, and mid-render scroll events carry transient
 * garbage fractions. Mirroring during that window (a) yanks the other pane to
 * a wrong position and (b) its delayed settle events escape the one-tick
 * mirrorGuard and ping-pong back. Pause, let it settle, re-prime baselines.
 */
const ZOOM_SETTLE_MS = 350;

/**
 * Schedule one doSyncCheck on the next animation frame (16ms debounce). Scroll
 * events fire in bursts; this coalesces them into a single check per frame.
 */
function requestSync(state: SplitTabState): void {
  if (state.isCleaningUp || state.syncScheduled || state.mirrorGuard) return;
  state.syncScheduled = true;
  const raf =
    (state.win as any).requestAnimationFrame ||
    ((cb: () => void) => (state.win as any).setTimeout(cb, 16));
  state.syncRAFId = raf(() => {
    state.syncScheduled = false;
    state.syncRAFId = null;
    doSyncCheck(state);
  });
}

/**
 * Fraction-based mirror sync. Reads each pane's scroll fraction; if one moved
 * beyond the threshold since last check, mirrors its fraction to the other via
 * setScrollFraction(). mirrorGuard suppresses the echo from our own apply.
 *
 * ZOOM LAYER (runs first): a zoom on either pane changes scrollHeight/scrollTop
 * asynchronously (pdf.js re-renders progressively), so scroll events during a
 * zoom carry transient fractions that must NOT be mirrored. Instead: mirror the
 * new scale to the other pane, pause scroll mirroring for ZOOM_SETTLE_MS, then
 * re-prime both baselines when layout has settled.
 *
 * Exported for unit tests (mock adapters + fake win; see split-sync.spec.ts).
 */
export function doSyncCheck(state: SplitTabState): void {
  if (state.isCleaningUp || state.syncPaused || state.mirrorGuard) return;
  const left = state.leftAdapter;
  const right = state.rightAdapter;
  if (!left || !right) return;

  // ── Zoom mirroring (before any scroll logic) ─────────────────────────────
  const ls = left.getScale?.();
  const rs = right.getScale?.();
  if (ls != null && rs != null) {
    const lv = left.getScaleValue?.() ?? "";
    const rv = right.getScaleValue?.() ?? "";
    const leftZoomed =
      (state.lastLeftScale != null &&
        Math.abs(ls - state.lastLeftScale) > SCALE_THRESHOLD) ||
      (NAMED_ZOOM_MODES.has(lv) && lv !== state.lastLeftScaleValue);
    const rightZoomed =
      (state.lastRightScale != null &&
        Math.abs(rs - state.lastRightScale) > SCALE_THRESHOLD) ||
      (NAMED_ZOOM_MODES.has(rv) && rv !== state.lastRightScaleValue);
    if (leftZoomed || rightZoomed) {
      const srcScale = leftZoomed ? ls : rs;
      const srcValue = leftZoomed ? lv : rv;
      const zoomTarget = leftZoomed ? right : left;
      state.lastLeftScale = srcScale;
      state.lastRightScale = srcScale;
      state.lastLeftScaleValue = srcValue;
      state.lastRightScaleValue = srcValue;
      // Named mode → mirror the MODE so each pane resolves it against its own
      // width; numeric zoom → mirror the resolved number (exact parity).
      if (NAMED_ZOOM_MODES.has(srcValue)) {
        zoomTarget.setScaleValue?.(srcValue);
      } else {
        zoomTarget.setScale?.(srcScale);
      }
      // The target's post-mode resolved scale may differ from srcScale; the
      // settle re-prime records actuals, and syncPaused blocks checks meanwhile.
      pauseSyncForZoomSettle(state);
      return;
    }
    state.lastLeftScale = ls;
    state.lastRightScale = rs;
    state.lastLeftScaleValue = lv;
    state.lastRightScaleValue = rv;
  }

  const lf = left.getScrollFraction();
  const rf = right.getScrollFraction();
  if (lf == null || rf == null) return;

  // Horizontal fractions: null = pane has no h-range (page fits) → skip h.
  const lhf = left.getHScrollFraction?.() ?? null;
  const rhf = right.getHScrollFraction?.() ?? null;

  const leftMoved =
    fractionMoved(lf, state.lastLeftFraction) ||
    hFractionMoved(lhf, state.lastLeftHFraction);
  const rightMoved =
    fractionMoved(rf, state.lastRightFraction) ||
    hFractionMoved(rhf, state.lastRightHFraction);

  // Both moved (or neither beyond threshold) — no clear source; just re-baseline.
  if (leftMoved === rightMoved) {
    state.lastLeftFraction = lf;
    state.lastRightFraction = rf;
    state.lastLeftHFraction = lhf;
    state.lastRightHFraction = rhf;
    return;
  }

  // Mirror the moved side's fractions (vertical + horizontal) to the other.
  const src = leftMoved ? lf : rf;
  const srcH = leftMoved ? lhf : rhf;
  const target = leftMoved ? right : left;
  state.mirrorGuard = true;
  try {
    target.setScrollFraction(src);
    if (srcH != null) target.setHScrollFraction?.(srcH);
  } finally {
    // Clear on the next tick so the target's scroll event (fired synchronously
    // by setting scrollTop) is caught by the guard.
    (state.win as any).setTimeout(() => {
      state.mirrorGuard = false;
    }, 0);
  }
  // Re-baseline BOTH sides to the source fractions: the target is now at `src`
  // (we just set it), so recording `src` for it prevents the next check from
  // treating our own apply as a new move and ping-ponging back.
  state.lastLeftFraction = src;
  state.lastRightFraction = src;
  state.lastLeftHFraction = srcH;
  state.lastRightHFraction = srcH;
}

/**
 * Pause scroll mirroring for ZOOM_SETTLE_MS after a zoom change, then re-prime
 * the fraction baselines from the settled layout. Mirrors the resizer's
 * pause/resume pattern (installResizer).
 */
function pauseSyncForZoomSettle(state: SplitTabState): void {
  state.syncPaused = true;
  trackTimeout(
    state,
    () => {
      if (state.isCleaningUp) return;
      state.syncPaused = false;
      primeSyncBaselines(state);
    },
    ZOOM_SETTLE_MS,
  );
}

/** Did a fraction change beyond the threshold since the last snapshot? */
function fractionMoved(curr: number, prev: number | null): boolean {
  if (prev == null) return false; // first read after prime — not a user move
  return Math.abs(curr - prev) > FRACTION_THRESHOLD;
}

/**
 * Horizontal counterpart. Null on either side means "no h-range / unread" —
 * never counts as a move (a zoom-settle prime or a page that fits horizontally
 * legitimately produces nulls).
 */
function hFractionMoved(curr: number | null, prev: number | null): boolean {
  if (curr == null || prev == null) return false;
  return Math.abs(curr - prev) > FRACTION_THRESHOLD;
}

/** Prime the fraction baselines from the current positions (no spurious sync). */
function primeSyncBaselines(state: SplitTabState): void {
  state.lastLeftFraction = state.leftAdapter?.getScrollFraction?.() ?? null;
  state.lastRightFraction = state.rightAdapter?.getScrollFraction?.() ?? null;
  state.lastLeftHFraction = state.leftAdapter?.getHScrollFraction?.() ?? null;
  state.lastRightHFraction = state.rightAdapter?.getHScrollFraction?.() ?? null;
  // Re-prime scales too: after a settle (zoom / resize), the current values are
  // the new normal — not a change to mirror again.
  const ls = state.leftAdapter?.getScale?.();
  const rs = state.rightAdapter?.getScale?.();
  if (ls != null) state.lastLeftScale = ls;
  if (rs != null) state.lastRightScale = rs;
  const lv = state.leftAdapter?.getScaleValue?.();
  const rv = state.rightAdapter?.getScaleValue?.();
  if (lv != null) state.lastLeftScaleValue = lv;
  if (rv != null) state.lastRightScaleValue = rv;
}

/**
 * Inject scroll triggers into both panes and start the backstop interval.
 * Call after both readers are ready. Injection failure is non-fatal — the
 * backstop interval still drives sync (just at ~400ms instead of real-time).
 */
function installSync(state: SplitTabState): void {
  primeSyncBaselines(state);

  // FAST PATH: inject a content-realm scroll listener on each pane. The
  // listener calls requestSync() (via exportFunction) on every scroll.
  if (state.leftAdapter) {
    const cleanup = state.leftAdapter.installScrollTrigger(() =>
      requestSync(state),
    );
    state.leftTriggerCleanup = cleanup;
    if (!cleanup) {
      Zotero.debug?.(
        "[Leadero splitView] left scroll-trigger injection failed — relying on backstop poll",
      );
    }
  }
  if (state.rightAdapter) {
    const cleanup = state.rightAdapter.installScrollTrigger(() =>
      requestSync(state),
    );
    state.rightTriggerCleanup = cleanup;
    if (!cleanup) {
      Zotero.debug?.(
        "[Leadero splitView] right scroll-trigger injection failed — relying on backstop poll",
      );
    }
  }

  // SLOW PATH: backstop poll in case injection failed or an event was missed.
  const id = (state.win as any).setInterval(
    () => doSyncCheck(state),
    SYNC_INTERVAL,
  );
  state.syncIntervalId = id;
  state.timeoutIds.push(id);
}

/**
 * The onChangeViewState handler attached to each pane. It does NOT apply state
 * directly — it just nudges requestSync so a page-flip syncs without waiting
 * for the backstop tick. (onChangeViewState fires on page-flip; the injected
 * scroll listener covers within-page scroll.)
 */
function makeSyncTrigger(state: SplitTabState): (viewState: any) => void {
  return (_viewState: any) => {
    // viewState may be null during tab teardown; requestSync/doSyncCheck no-op.
    requestSync(state);
  };
}

// ─── Tracked-resource helpers (avoid XUL event/timeout leaks) ─────────

function addTrackedListener(
  state: SplitTabState,
  target: any,
  type: string,
  listener: any,
  options?: any,
): void {
  target.addEventListener(type, listener, options);
  state.eventListeners.push({ target, type, listener, options });
}

function trackTimeout(
  state: SplitTabState,
  fn: () => void,
  ms: number,
): number {
  const id = (state.win as any).setTimeout(fn, ms);
  state.timeoutIds.push(id);
  return id;
}

// ─── Public API ───────────────────────────────────────────────────────

/**
 * Open a split view showing leftItem and rightItem side by side in a new tab.
 *
 * Caller passes two already-existing Zotero Items (typically PDF attachments).
 * Returns the new tabID, or null if the container couldn't be built.
 */
export async function openSplitView(
  win: any,
  leftItem: any,
  rightItem: any,
): Promise<string | null> {
  const Zotero_Tabs = win.Zotero_Tabs || (Zotero as any).Tabs;
  const title = `${leftItem.getField?.("title") || "left"} | ${rightItem.getField?.("title") || "right"}`;
  const { id: tabID } = Zotero_Tabs.add({
    type: "reader",
    title,
    data: { itemID: leftItem.id, isSplitView: true },
    select: true,
  });
  await buildSplitPanes(tabID, win, leftItem, rightItem);
  return tabID;
}

/**
 * Build the split-view DOM inside the tab container and start both readers.
 * Returns true on success (container found + both panes attached).
 * Throws when the container never appears (Zotero tab creation lag).
 */
async function buildSplitPanes(
  tabID: string,
  win: any,
  leftItem: any,
  rightItem: any,
): Promise<boolean> {
  const doc = win.document;
  // Poll up to 2s for Zotero to create the tab container DOM node. A fixed
  // short delay (previously 50ms) fails on slower machines / large libraries,
  // silently returning false and leaving the user with no split view and no
  // error feedback.
  const start = Date.now();
  while (Date.now() - start < 2000) {
    const container = doc.getElementById(tabID);
    if (container) {
      await populateSplitPanes(container, win, leftItem, rightItem, tabID);
      return true;
    }
    await (Zotero as any).Promise.delay(50);
  }
  throw new Error(`分屏容器（${tabID}）在 2s 内未出现在 DOM 中`);
}

/**
 * Populate an already-present tab container with the split-view DOM (two
 * reader browsers + resizer) and start both reader instances. Extracted from
 * buildSplitPanes so the poll loop can call it once the container appears.
 */
async function populateSplitPanes(
  container: any,
  win: any,
  leftItem: any,
  rightItem: any,
  tabID: string,
): Promise<void> {
  // Clone to strip prior reader listeners, then re-attach shims Zotero's
  // contextPane machinery expects (cloneNode(false) drops custom methods).
  const newContainer = container.cloneNode(false);
  container.parentNode?.replaceChild(newContainer, container);
  (newContainer as any).setContextPaneOpen = function (open: boolean) {
    this.dispatchEvent(
      new win.CustomEvent("tab-context-pane-toggle", { detail: { open } }),
    );
  };
  (newContainer as any).setBottomPlaceholderHeight = function (height: number) {
    this.dispatchEvent(
      new win.CustomEvent("tab-bottom-placeholder-resize", {
        detail: { height },
      }),
    );
  };
  (newContainer as any).onTabSelectionChanged = function (selected: boolean) {
    this.dispatchEvent(
      new win.CustomEvent("tab-selection-change", { detail: { selected } }),
    );
  };
  newContainer.style.display = "flex";
  newContainer.style.flexDirection = "row";
  newContainer.style.height = "100%";
  newContainer.style.overflow = "hidden";

  const mainHbox = win.document.createXULElement("hbox");
  mainHbox.style.cssText =
    "display:flex;flex-direction:row;flex:1 1 100%;width:100%;height:100%;overflow:hidden;";

  const leftBrowser = createReaderBrowser(win);
  const rightBrowser = createReaderBrowser(win);

  // Resizer (splitView.ts:582-585): 5px fixed flex item between the browsers.
  // All styling lives in addon/content/css/leadero-splitview.css (registered
  // via registerStyleSheet); the factory only assigns the class.
  const resizer = win.document.createXULElement("box");
  resizer.className = "leadero-split-resizer";

  // Initial 50/50 split. flexGrow = ratio*1000, flexBasis = 0 (splitView.ts:590-593).
  const initialRatio = 0.5;
  leftBrowser.style.flexGrow = String(initialRatio * 1000);
  rightBrowser.style.flexGrow = String((1 - initialRatio) * 1000);
  leftBrowser.style.flexBasis = "0";
  rightBrowser.style.flexBasis = "0";

  mainHbox.appendChild(leftBrowser);
  mainHbox.appendChild(resizer);
  mainHbox.appendChild(rightBrowser);
  newContainer.appendChild(mainHbox);

  const state: SplitTabState = {
    tabID,
    win,
    container: newContainer,
    mainHbox,
    leftBrowser,
    rightBrowser,
    resizer,
    leftAdapter: new ReaderPane(leftItem),
    rightAdapter: new ReaderPane(rightItem),
    splitRatio: initialRatio,
    syncPaused: false,
    mirrorGuard: false,
    syncScheduled: false,
    lastLeftFraction: null,
    lastRightFraction: null,
    lastLeftHFraction: null,
    lastRightHFraction: null,
    lastLeftScale: null,
    lastRightScale: null,
    lastLeftScaleValue: null,
    lastRightScaleValue: null,
    syncIntervalId: null,
    syncRAFId: null,
    leftTriggerCleanup: null,
    rightTriggerCleanup: null,
    eventListeners: [],
    timeoutIds: [],
    isCleaningUp: false,
  };
  stateMap.set(tabID, state);

  // Auto-cleanup when the user closes the tab (X button / Ctrl+W).
  // Zotero doesn't expose a tab-close event, so we observe the DOM: when the
  // tab container is removed from its parent, call cleanupTabResources.
  const tabObserver = new (win as any).MutationObserver((mutations: any[]) => {
    for (const m of mutations) {
      for (const removed of m.removedNodes || []) {
        if (removed === newContainer || removed.contains?.(newContainer)) {
          tabObserver.disconnect();
          cleanupTabResources(tabID);
          return;
        }
      }
    }
  });
  tabObserver.observe(newContainer.parentNode, { childList: true });
  // Stash on the state so cleanupTabResources can disconnect (avoids
  // double-fire when cleanup is called explicitly, e.g., from tests).
  (state as any)._tabObserver = tabObserver;

  // onChangeViewState is shared by both panes — it nudges requestSync so a
  // page-flip syncs immediately (the injected scroll listener covers within-
  // page scroll; onChangeViewState covers page-flips that may not fire 'scroll').
  const syncTrigger = makeSyncTrigger(state);

  // Start both readers IN PARALLEL. Each <browser> already began loading
  // reader.html (its src was set at creation); attach() waits for that load +
  // createReader + internal _reader to appear. Awaiting them serially wastes an
  // entire reader-init's worth of time, since the two are independent — each
  // createReader runs in its own <browser> JS compartment and doesn't touch
  // Zotero's tab bookkeeping (that was finalized back in openSplitView).
  await Promise.all([
    state.leftAdapter!.attach(leftBrowser, {
      tabID,
      side: "left",
      onChangeViewState: syncTrigger,
    }),
    state.rightAdapter!.attach(rightBrowser, {
      tabID,
      side: "right",
      onChangeViewState: syncTrigger,
    }),
  ]);

  // Install two-tier sync now that both readers are ready: inject content-realm
  // scroll listeners (fast path) + start the backstop poll, and prime baselines
  // so the first check doesn't yank a pane to the other's page.
  installSync(state);

  // Wire resizer (sets syncPaused while dragging).
  installResizer(state);
}

// ─── Resizer (splitView.ts:670-707) ───────────────────────────────────

/** Wire the 5px resizer box to drag-adjust the split ratio. */
function installResizer(state: SplitTabState): void {
  let dragging = false;

  const onMouseDown = (e: any) => {
    dragging = true;
    state.resizer.classList.add("dragging");
    e.preventDefault();
  };
  const onMouseMove = (e: any) => {
    if (!dragging) return;
    const rect = state.mainHbox.getBoundingClientRect();
    let ratio = (e.clientX - rect.left) / rect.width;
    ratio = Math.min(0.9, Math.max(0.1, ratio)); // clamp [0.1, 0.9]
    state.splitRatio = ratio;
    state.leftBrowser.style.flexGrow = String(ratio * 1000);
    state.rightBrowser.style.flexGrow = String((1 - ratio) * 1000);
    state.syncPaused = true; // pause sync while dragging
  };
  const onMouseUp = () => {
    if (!dragging) return;
    dragging = false;
    state.resizer.classList.remove("dragging");
    // Resume sync after a short delay, re-priming the scroll baselines so the
    // pause-time delta (and any pdf.js reflow from the width change) doesn't
    // surge through and yank a pane.
    trackTimeout(
      state,
      () => {
        state.syncPaused = false;
        primeSyncBaselines(state);
      },
      200,
    );
  };

  addTrackedListener(state, state.resizer, "mousedown", onMouseDown);
  // move/up on the window so dragging beyond the resizer still tracks.
  addTrackedListener(state, state.win, "mousemove", onMouseMove);
  addTrackedListener(state, state.win, "mouseup", onMouseUp);
}

// ─── Menu registration (reader context menu) ──────────────────────────

/**
 * Register a "Split View" item in the reader's blank-area context menu.
 *
 * On click: takes the current reader's PDF as the LEFT pane, then looks for
 * another PDF attachment under the same parent item to use as the RIGHT pane
 * (this is the manual path until translation orchestration auto-generates the
 * translated PDF). If none found, alerts the user.
 *
 * Mirrors zotero-split-viewer's createViewContextMenu registration (splitView.ts:68-89).
 * Must be called once per plugin lifecycle (registerEventListener is global).
 */
/**
 * Handler kept at module scope so unregisterSplitViewMenu() can revoke it by
 * reference via Reader.unregisterEventListener.
 */
let _splitViewMenuHandler: ((event: any) => void) | null = null;

export function registerSplitViewMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    _splitViewMenuHandler = (event: any) => {
      const { reader, append } = event;
      if (!append) return;

      append({
        label: getString("splitview-menu-compare"),
        // best-effort 品牌图标（补 T）：reader append 未文档化 icon 字段，不支持时忽略
        icon: "chrome://leadero/content/icons/icon.svg",
        onCommand: async () => {
          try {
            const currentItemID = getCurrentReaderItemID(reader);
            if (!currentItemID) {
              throw new Error("reader has no itemID");
            }
            await handleSplitFromReader({ itemID: currentItemID });
          } catch (e) {
            Zotero.debug("[Leadero splitView] open failed: " + e);
            try {
              Components.classes["@mozilla.org/prompt-service;1"]
                .getService(Components.interfaces.nsIPromptService)
                .alert(null, "Split View", "无法打开分屏: " + String(e));
            } catch (e) {
              Zotero.debug("[Leadero] splitViewFactory: " + e);
              /* best-effort */
            }
          }
        },
      });
    };
    Reader.registerEventListener(
      "createViewContextMenu",
      _splitViewMenuHandler,
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero splitView] menu registration error: " + e);
  }
}

/**
 * Find the best right-pane PDF under `parentItemID`, preferring previously
 * translated attachments (titled `译文 (...)` or `Translated (...)`).
 * Falls back to the newest PDF sibling when no translation exists.
 */
function findLatestTranslation(
  parentItemID: number,
  excludeItemID: number,
): any {
  const parent = (Zotero as any).Items.get(parentItemID);
  const attachmentIDs = parent?.getAttachments?.() || [];
  const candidates: any[] = [];
  for (const id of attachmentIDs) {
    if (id === excludeItemID) continue;
    const att = (Zotero as any).Items.get(id);
    if (att && att.attachmentContentType === "application/pdf") {
      candidates.push(att);
    }
  }
  const translationRegex = /^(译文|Translated)\s*\(/i;
  const translations = candidates.filter((c) =>
    translationRegex.test(c?.getField?.("title") || ""),
  );
  const pool = translations.length > 0 ? translations : candidates;
  pool.sort((a, b) => {
    const da = a?.dateAdded || "";
    const db = b?.dateAdded || "";
    return db < da ? -1 : db > da ? 1 : 0;
  });
  return pool[0] || null;
}

/**
 * Resolve the current reader's attachment + a sibling PDF attachment, then
 * openSplitView. LEFT = current reader's PDF; RIGHT = another PDF under the
 * same parent item (prefers previous translations, then newest by dateAdded).
 * Falls back to the same PDF on both sides when no sibling exists.
 */
async function handleSplitFromReader(opts: { itemID: number }): Promise<void> {
  const leftItemID: number = opts.itemID;
  if (!leftItemID) throw new Error("reader has no itemID");
  const leftItem = (Zotero as any).Items.get(leftItemID);
  if (!leftItem) throw new Error("left attachment not found");

  const parentItemID = leftItem.parentItemID;
  let rightItem: any = null;
  if (parentItemID) {
    rightItem = findLatestTranslation(parentItemID, leftItemID);
  }
  if (!rightItem) {
    rightItem = leftItem;
  }

  const win = (Zotero as any).getMainWindow();
  const tabID = await openSplitView(win, leftItem, rightItem);
  if (!tabID) {
    throw new Error("分屏标签页创建失败（容器未就绪）");
  }
}

/**
 * Resolve the current reader's attachment itemID from the main window.
 *
 * Uses the codebase-standard pattern (PageExtractor / ReaderState /
 * CurrentContextResolver / ReadingTimeTracker / useReaderTextSelection):
 *   `Reader.getByTabID(Zotero_Tabs.selectedID).itemID`
 *
 * Falls back to the captured reader object only when the window API is
 * genuinely unavailable (e.g. the call is made before Zotero_Tabs is exposed
 * to the chrome realm). The stale-reader symptom (context-menu handler
 * captures a reader whose `.itemID` is undefined) is fixed by reading the
 * *current* tab's reader instance rather than the possibly-stale closure
 * reference.
 */
function getCurrentReaderItemID(reader: any): number | undefined {
  try {
    const win = (Zotero as any).getMainWindow();
    const Zotero_Tabs = win.Zotero_Tabs || (Zotero as any).Tabs;
    const tabID = Zotero_Tabs?.selectedID;
    if (tabID) {
      const currentReader = (Zotero as any).Reader?.getByTabID?.(tabID);
      if (currentReader?.itemID) return currentReader.itemID;
    }
  } catch (e) {
    Zotero.debug("[Leadero splitView] getCurrentReaderItemID failed: " + e);
  }
  // Last resort: the reader object passed by the context-menu handler may
  // still carry the right itemID in cases where the window API is
  // unavailable (e.g. certain overlay / dialog contexts).
  // Log when this fires so we can detect silent fallback to a stale reader.
  if (!reader?.itemID) {
    Zotero.debug(
      "[Leadero splitView] getCurrentReaderItemID: window API path failed, fallback reader.itemID is also undefined",
    );
  } else {
    Zotero.debug(
      "[Leadero splitView] getCurrentReaderItemID: window API path failed, falling back to reader.itemID = " +
        reader.itemID,
    );
  }
  return reader?.itemID;
}

/** Revoke the split-view reader context-menu listener (plugin shutdown / disable). Best-effort. */
export function unregisterSplitViewMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.unregisterEventListener !== "function") return;
  if (_splitViewMenuHandler) {
    try {
      Reader.unregisterEventListener(
        "createViewContextMenu",
        _splitViewMenuHandler,
      );
    } catch (e) {
      Zotero.debug("[Leadero splitView] menu unregister error: " + e);
    }
    _splitViewMenuHandler = null;
  }
}

/**
 * Convert raw OpenDataLoader translation error messages to user-friendly Chinese.
 */
export function friendlyOdlError(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("java") || m.includes("jvm") || m.includes("需要安装 java"))
    return (
      "需要安装 Java 11+ 才能使用 OpenDataLoader 翻译。\n" +
      "请从 https://adoptium.net 下载安装后重试。"
    );
  if (m.includes("jar") || m.includes("opendataloader-pdf-cli"))
    return "OpenDataLoader 解析组件缺失（jar 文件未找到）。请重新安装插件。";
  // XPCOM nsIFile / nsIError file-path failures — replace the raw
  // `Component returned failure code: 0x... [nsIFile.initWithPath]` string
  // that otherwise leaks through to the user.
  if (/nsifile\.|ns_error_file/i.test(msg)) {
    return "文件路径错误：PDF 或 Java 路径无效。请检查 Zotero 数据目录权限，或尝试重启 Zotero。";
  }
  if (
    m.includes("网络") ||
    m.includes("network") ||
    m.includes("timeout") ||
    m.includes("连接")
  )
    return (
      "翻译服务网络错误：" +
      msg.slice(0, 100) +
      "\n请检查网络连接或 AI 模型配置。"
    );
  if (m.includes("翻译未配置") || m.includes("未配置"))
    return "未配置翻译模型。请在 Leadero 设置 → AI 模型 中为「翻译」功能选择一个模型。";
  if (m.includes("解析未返回") || m.includes("未提取到任何文本"))
    return msg + "\n（该 PDF 可能是扫描件或纯图片，OpenDataLoader 无法解析）";
  if (msg.length > 200) return msg.slice(0, 200) + "…";
  return msg;
}

/**
 * Whether an error message indicates a missing/failed Java runtime (vs other
 * ODL failures like missing jar, network, or unconfigured translation model).
 */
export function isJavaMissingError(msg: string): boolean {
  const m = (msg || "").toLowerCase();
  return (
    m.includes("java") ||
    m.includes("jvm") ||
    m.includes("需要安装 java") ||
    m.includes("java runtime not found")
  );
}

/**
 * Guide the user through downloading a bundled JRE when Java is missing.
 *
 * Flow: confirm dialog (下载安装 / 手动打开下载页 / 取消) → if download chosen,
 * run JavaRuntimeManager.downloadJRE with a ProgressWindow showing download +
 * extract progress → on success tell the user to retry the menu item. Returns
 * true if a JRE is now available (so the caller can hint at retry).
 */
async function handleMissingJava(): Promise<boolean> {
  const Services = (globalThis as any).Services;
  const win = (Zotero as any).getMainWindow();
  // Services.prompt.confirm gives OK/Cancel. We overload: OK = download, and
  // offer the manual download URL in the body for Cancel users.
  const body =
    "需要 Java 11+ 才能使用「翻译并分屏」。\n\n" +
    "点击「确定」自动下载安装 Java（约 40MB，解压到插件目录，无需管理员权限）；\n" +
    "或点击「取消」后手动访问 https://adoptium.net 下载。";
  const wantInstall = Services.prompt.confirm(win, "需要安装 Java", body);
  if (!wantInstall) {
    // User chose Cancel — open the manual download page for them.
    try {
      (Zotero as any).launchURL?.("https://adoptium.net");
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
    return false;
  }

  // Download + extract with progress.
  const progress = new (Zotero as any).ProgressWindow();
  progress.changeHeadline("Leadero: 正在安装 Java 运行时…");
  progress.addDescription("准备下载…");
  progress.show();
  try {
    const { downloadJRE } = await import("../JavaRuntimeManager");
    await downloadJRE(17, (p) => {
      try {
        progress.addDescription(`${p.message || p.phase} (${p.percent}%)`);
      } catch (e) {
        Zotero.debug("[Leadero] splitViewFactory: " + e);
        /* best-effort */
      }
    });
    progress.addDescription("✓ Java 安装完成。请再次点击「翻译并分屏」。");
    progress.startCloseTimer?.(8000);
    return true;
  } catch (e: any) {
    zoteroDebug("[Leadero odl] JRE install failed: " + e);
    const failMsg =
      "Java 安装失败：" +
      (e?.message || String(e)) +
      "\n请手动从 https://adoptium.net 下载安装后重试。";
    progress.addDescription("✗ " + failMsg);
    progress.startCloseTimer?.(15000);
    try {
      (Zotero as any).launchURL?.("https://adoptium.net");
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
    return false;
  }
}

/**
 * Handler kept at module scope so unregisterOpenDataLoaderMenu() can revoke it
 * by reference via Reader.unregisterEventListener.
 */
let _openDataLoaderMenuHandler: ((event: any) => void) | null = null;

/**
 * Currently active translation AbortController, or null when no translation
 * is in progress. The "取消正在进行的翻译" context-menu item calls .abort()
 * on this for cooperative cancellation.
 */
let activeTranslationController: AbortController | null = null;

/**
 * Register a "翻译并分屏" (Translate & Split) item in the reader's context
 * menu. This is the DEFAULT translation path (no ORT dependency, no Python —
 * only needs Java + the Leadero-configured translation model). Registration
 * is unconditional; no preference gate controls visibility.
 */
export function registerOpenDataLoaderMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    _openDataLoaderMenuHandler = (event: any) => {
      const { reader, append } = event;
      if (!append) return;

      // Conditional cancel item — only shown when a translation is in progress.
      if (activeTranslationController) {
        append({
          label: getString("splitview-menu-cancel"),
          onCommand: () => {
            activeTranslationController?.abort();
          },
        });
      }

      append({
        label: getString("splitview-menu-translate"),
        icon: "chrome://leadero/content/icons/icon.svg",
        onCommand: async () => {
          // Defensive guard: if a translation is already in flight, don't start
          // another. The user should see "取消正在进行的翻译" above this item
          // in the context menu, but if this fires anyway the debug log will
          // tell us the menu entry-point assumption is wrong.
          if (activeTranslationController) {
            Zotero.debug(
              "[Leadero splitView] translation already in progress, ignoring duplicate request",
            );
            return;
          }
          const sourceItemID: number | undefined =
            getCurrentReaderItemID(reader);
          if (!sourceItemID) {
            Zotero.debug(
              "[Leadero splitView] cannot resolve source itemID from reader",
            );
            return;
          }
          const sourceItem = (Zotero as any).Items.get(sourceItemID);
          if (!sourceItem) return;

          // Reuse an existing translation if one is already attached to the
          // same parent item — avoids redundant re-translation.
          const parentItemID = sourceItem.parentItemID;
          if (parentItemID) {
            const existing = findLatestTranslation(parentItemID, sourceItemID);
            if (existing) {
              const win = (Zotero as any).getMainWindow?.() || null;
              try {
                await openSplitView(win, sourceItem, existing);
              } catch (e) {
                // b755af8d 后 openSplitView 带超时，复用译文路径同样可能抛错
                // ——按本文件惯例（~513 行）debug + nsIPromptService 提示。
                Zotero.debug(
                  "[Leadero splitView] reuse-translation open failed: " + e,
                );
                try {
                  Components.classes["@mozilla.org/prompt-service;1"]
                    .getService(Components.interfaces.nsIPromptService)
                    .alert(null, "Split View", "无法打开分屏: " + String(e));
                } catch (e) {
                  Zotero.debug("[Leadero] splitViewFactory: " + e);
                  /* best-effort */
                }
                return;
              }
              try {
                const p = new (Zotero as any).ProgressWindow();
                p.changeHeadline("Leadero");
                p.addDescription(`已复用已有译文（attachment ${existing.id}）`);
                p.show();
                p.startCloseTimer?.(3000);
              } catch (e) {
                Zotero.debug("[Leadero] splitViewFactory: " + e);
                /* best-effort */
              }
              return;
            }
          }

          let progress: any = null;
          try {
            progress = new (Zotero as any).ProgressWindow();
            progress.changeHeadline("Leadero: OpenDataLoader 翻译中…");
            progress.addDescription("准备…");
            progress.show();

            const { translateAndSplitWithOpenDataLoader } =
              await import("../translation/opendataloaderSplitAdapter");
            const controller = new AbortController();
            activeTranslationController = controller;
            const result = await translateAndSplitWithOpenDataLoader({
              sourceItem,
              onProgress: (msg: string) => {
                try {
                  progress.addDescription(msg);
                } catch (e) {
                  Zotero.debug("[Leadero] splitViewFactory: " + e);
                  /* best-effort */
                }
              },
              openSplitView,
              signal: controller.signal,
            });

            try {
              progress.addDescription(
                `完成：已分屏打开（attachment ${result.translatedAttachmentId}）`,
              );
              progress.startCloseTimer?.(4000);
            } catch (e) {
              Zotero.debug("[Leadero] splitViewFactory: " + e);
              /* ignore */
            }
          } catch (e: any) {
            zoteroDebug("[Leadero odl] failed: " + e);
            const rawMsg = e?.message || String(e);
            // User cancellation — not an error, just stop gracefully.
            if (rawMsg === "翻译已取消") {
              try {
                progress?.addDescription("翻译已取消");
                progress?.startCloseTimer?.(3000);
              } catch (e) {
                Zotero.debug("[Leadero] splitViewFactory: " + e);
                /* ignore */
              }
              return;
            }
            // Close the in-flight translation progress so it doesn't linger
            // behind the install dialog.
            try {
              progress?.startCloseTimer?.(1000);
            } catch (e) {
              Zotero.debug("[Leadero] splitViewFactory: " + e);
              /* ignore */
            }
            // Special-case missing Java: offer to download a bundled JRE
            // instead of a dead-end blocking alert.
            if (isJavaMissingError(rawMsg)) {
              await handleMissingJava();
              return;
            }
            const friendly = friendlyOdlError(rawMsg);
            try {
              progress?.addDescription("✗ " + friendly);
              progress?.startCloseTimer?.(10000);
            } catch (e) {
              Zotero.debug("[Leadero] splitViewFactory: " + e);
              /* ignore */
            }
            try {
              Components.classes["@mozilla.org/prompt-service;1"]
                .getService(Components.interfaces.nsIPromptService)
                .alert(null, "翻译并分屏 (OpenDataLoader)", friendly);
            } catch (e) {
              Zotero.debug("[Leadero] splitViewFactory: " + e);
              /* progress window already shows the error; this dialog is best-effort */
            }
          } finally {
            activeTranslationController = null;
          }
        },
      });
    };
    Reader.registerEventListener(
      "createViewContextMenu",
      _openDataLoaderMenuHandler,
      pluginID,
    );
  } catch (e) {
    zoteroDebug("[Leadero odl] menu registration error: " + e);
  }
}

/** Revoke the OpenDataLoader reader context-menu listener (plugin shutdown / disable). Best-effort. */
export function unregisterOpenDataLoaderMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.unregisterEventListener !== "function") return;
  if (_openDataLoaderMenuHandler) {
    try {
      Reader.unregisterEventListener(
        "createViewContextMenu",
        _openDataLoaderMenuHandler,
      );
    } catch (e) {
      zoteroDebug("[Leadero odl] menu unregister error: " + e);
    }
    _openDataLoaderMenuHandler = null;
  }
}

// ─── Cleanup ──────────────────────────────────────────────────────────

/**
 * Tear down a split-view tab: stop sync, remove all tracked listeners/timeouts,
 * destroy both reader panes, clear state. Safe to call multiple times.
 */
export function cleanupTabResources(tabID: string): void {
  const state = stateMap.get(tabID);
  if (!state) return;
  // Disconnect the tab-close observer first so it doesn't re-enter after
  // we've started tearing down readers.
  try {
    (state as any)._tabObserver?.disconnect();
  } catch (e) {
    Zotero.debug("[Leadero] splitViewFactory: " + e);
    /* ignore */
  }
  state.isCleaningUp = true;

  // Stop the sync poller first (also covered by timeoutIds below, but clear it
  // explicitly so a final tick can't fire after we start destroying readers).
  if (state.syncIntervalId != null) {
    try {
      (state.win as any).clearInterval(state.syncIntervalId);
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
  }
  // Cancel any pending rAF-batched sync check (fast path).
  if (state.syncRAFId != null) {
    try {
      const caf = (state.win as any).cancelAnimationFrame;
      if (typeof caf === "function") caf(state.syncRAFId);
      else (state.win as any).clearTimeout(state.syncRAFId);
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
    state.syncRAFId = null;
  }
  // Tear down the injected content-realm scroll listeners (fast path). Must
  // happen before the readers are destroyed (the listener references the
  // content element).
  try {
    state.leftTriggerCleanup?.();
  } catch (e) {
    Zotero.debug("[Leadero] splitViewFactory: " + e);
    /* best-effort */
  }
  try {
    state.rightTriggerCleanup?.();
  } catch (e) {
    Zotero.debug("[Leadero] splitViewFactory: " + e);
    /* best-effort */
  }
  state.leftTriggerCleanup = null;
  state.rightTriggerCleanup = null;

  // Remove tracked listeners + timeouts (avoids post-close callback fires).
  for (const { target, type, listener, options } of state.eventListeners) {
    try {
      target.removeEventListener(type, listener, options);
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
  }
  for (const id of state.timeoutIds) {
    try {
      (state.win as any).clearTimeout(id);
    } catch (e) {
      Zotero.debug("[Leadero] splitViewFactory: " + e);
      /* best-effort */
    }
  }

  state.leftAdapter?.destroy();
  state.rightAdapter?.destroy();
  stateMap.delete(tabID);
}

/** Get the state for a tab (for testing / sync wiring). */
export function getSplitTabState(tabID: string): SplitTabState | undefined {
  return stateMap.get(tabID);
}

/** True if tabID is an open split view. */
export function isSplitViewTab(tabID: string): boolean {
  return stateMap.has(tabID);
}

/** Re-exported for the factory's later use (Step 4 will add sync wiring here). */
export type { ReaderPaneAdapter, SplitSide };
