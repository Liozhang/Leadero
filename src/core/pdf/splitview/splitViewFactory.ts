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
import { createReaderBrowser, ReaderPane } from "./readerPaneAdapter";
import { getPrefDynamic } from "../../../utils/prefs";

// ─── Module state: one entry per open split-view tab ──────────────────

const stateMap = new Map<string, SplitTabState>();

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
  // Wait for Zotero to create the container DOM node.
  await (Zotero as any).Promise.delay(50);
  const ok = await buildSplitPanes(tabID, win, leftItem, rightItem);
  return ok ? tabID : null;
}

/**
 * Build the split-view DOM inside the tab container and start both readers.
 * Returns true on success (container found + both panes attached).
 */
async function buildSplitPanes(
  tabID: string,
  win: any,
  leftItem: any,
  rightItem: any,
): Promise<boolean> {
  const doc = win.document;
  const container = doc.getElementById(tabID);
  if (!container) return false;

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

  const mainHbox = doc.createXULElement("hbox");
  mainHbox.style.cssText =
    "display:flex;flex-direction:row;flex:1 1 100%;width:100%;height:100%;overflow:hidden;";

  const leftBrowser = createReaderBrowser(win);
  const rightBrowser = createReaderBrowser(win);

  // Resizer (splitView.ts:582-585): 5px fixed flex item between the browsers.
  const resizer = doc.createXULElement("box");
  resizer.className = "leadero-split-resizer";
  resizer.style.cssText =
    "width:5px;min-width:5px;max-width:5px;flex:0 0 5px;cursor:ew-resize;" +
    "background:var(--fill-quarternary, rgba(0,0,0,0.1));position:relative;z-index:100;box-sizing:border-box;";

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
    primarySide: "left",
    lastPrimaryScroll: { top: 0, left: 0 },
    syncPaused: false,
    scrollHandler: null,
    scrollHandlerEl: null,
    scrollSyncRAFPending: false,
    lastScrollSyncTime: 0,
    eventListeners: [],
    timeoutIds: [],
    isCleaningUp: false,
  };
  stateMap.set(tabID, state);

  // Start both readers. Failures here surface in the returned promise.
  await Promise.all([
    state.leftAdapter!.attach(leftBrowser, { tabID, side: "left" }),
    state.rightAdapter!.attach(rightBrowser, { tabID, side: "right" }),
  ]);

  // Wire resizer + scroll sync (now that readers are ready).
  installResizer(state);
  startViewStateSync(state);

  return true;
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
    // Resume sync after a short delay, resetting the scroll baseline so the
    // pause-time delta doesn't surge through.
    trackTimeout(
      state,
      () => {
        state.syncPaused = false;
      },
      200,
    );
  };

  addTrackedListener(state, state.resizer, "mousedown", onMouseDown);
  // move/up on the window so dragging beyond the resizer still tracks.
  addTrackedListener(state, state.win, "mousemove", onMouseMove);
  addTrackedListener(state, state.win, "mouseup", onMouseUp);
}

// ─── View-state sync (replaces cross-realm scroll event approach) ──────
//
// Root cause of old scroll sync failure: addEventListener('scroll') on a
// content-realm DOM element (#viewerContainer) doesn't reliably fire in the
// chrome realm (where leadero.js runs). Instead, we use reader's built-in
// onChangeViewState callback — it fires from inside the content realm (where
// pdf.js lives) on every scroll/page change (debounced by reader internally),
// and the callback crosses realms safely (cloneInto with cloneFunctions).
//
// This gives us {pageIndex, scale, top, left} — enough for page-level sync
// plus within-page offset. We apply it via _setState (also runs in content
// realm), avoiding any direct DOM manipulation from chrome.

const SYNC_MIN_INTERVAL = 100; // ms — reader already debounces, this prevents flooding

/**
 * Wire onChangeViewState on BOTH adapters to drive bidirectional sync.
 * When either side scrolls/changes page, the other side is updated.
 */
function startViewStateSync(state: SplitTabState): void {
  if (!state.leftAdapter || !state.rightAdapter) return;

  // The factory already called attach() which passed onChangeViewState via
  // readerConfig. But attach() was called by buildSplitPanes without our
  // callback — we need to inject the sync callback. We do this by re-setting
  // the internal reader's onChangeViewState via the adapter.
  //
  // Simpler approach: poll the primary adapter's getPreciseState() on a timer,
  // and apply to secondary. This avoids needing to re-wire attach().
  //
  // But the BEST approach (per research) is: reader's onChangeViewState already
  // fires on scroll. We just need to hook it. Since attach() didn't pass our
  // callback, we use a polling fallback that reads getPreciseState periodically.

  let lastPageIndex = -1;
  let lastSyncTime = 0;
  let lastSource: "left" | "right" | null = null;

  const pollAndSync = () => {
    if (state.isCleaningUp || state.syncPaused) return;

    const now = Date.now();
    if (now - lastSyncTime < SYNC_MIN_INTERVAL) return;

    // Check both sides — sync from whichever changed
    const leftState = state.leftAdapter?.getPreciseState();
    const rightState = state.rightAdapter?.getPreciseState();
    if (!leftState || !rightState) return;

    if (leftState.pageIndex !== lastPageIndex && lastSource !== "right") {
      // Left changed → sync right
      lastSource = "left";
      lastPageIndex = leftState.pageIndex;
      lastSyncTime = now;
      state.rightAdapter?.applyPreciseState(leftState);
    } else if (
      rightState.pageIndex !== lastPageIndex &&
      lastSource !== "left"
    ) {
      // Right changed → sync left
      lastSource = "right";
      lastPageIndex = rightState.pageIndex;
      lastSyncTime = now;
      state.leftAdapter?.applyPreciseState(rightState);
    }
  };

  // Poll every 200ms — lightweight (just reads _location, no DOM manipulation)
  const intervalId = (state.win as any).setInterval(pollAndSync, 200);
  state.timeoutIds.push(intervalId);
}

/**
 * Convert raw pdf2zh error messages to user-friendly Chinese.
 */
function friendlyPdf2zhError(msg: string): string {
  const m = msg.toLowerCase();
  if (
    m.includes("未安装") ||
    m.includes("not installed") ||
    m.includes("not ready")
  )
    return "pdf2zh 未安装。请在 Leadero 设置 → PDFMathTranslate 中点击「创建/安装环境」";
  if (
    m.includes("网络") ||
    m.includes("network") ||
    m.includes("timeout") ||
    m.includes("连接") ||
    m.includes("translate.google") ||
    m.includes("bing")
  )
    return (
      "翻译服务网络错误：" +
      msg.slice(0, 100) +
      "\n请检查网络连接，或在设置中换一个翻译服务"
    );
  if (m.includes("permission") || m.includes("denied"))
    return "权限不足：" + msg.slice(0, 100);
  if (m.includes("exit 1") || m.includes("return code: 1"))
    return "pdf2zh 执行失败（exit 1）。可能原因：PDF 损坏、翻译服务不可用、或缺少运行时依赖";
  if (msg.length > 200) return msg.slice(0, 200) + "…";
  return msg;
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
export function registerSplitViewMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    Reader.registerEventListener(
      "createViewContextMenu",
      (event: any) => {
        const { reader, append } = event;
        if (!append) return;

        append({
          label: "Split View (Leadero)",
          onCommand: async () => {
            try {
              await handleSplitFromReader(reader);
            } catch (e) {
              Zotero.debug("[Leadero splitView] open failed: " + e);
              (Zotero as any).alert?.(
                "Split View",
                "无法打开分屏: " + String(e),
              );
            }
          },
        });
      },
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero splitView] menu registration error: " + e);
  }
}

/**
 * Resolve the current reader's attachment + a sibling PDF attachment, then
 * openSplitView. LEFT = current reader's PDF; RIGHT = another PDF under the
 * same parent item (first one found that isn't the left).
 */
async function handleSplitFromReader(reader: any): Promise<void> {
  const leftItemID: number = reader?.itemID;
  if (!leftItemID) throw new Error("reader has no itemID");
  const leftItem = (Zotero as any).Items.get(leftItemID);
  if (!leftItem) throw new Error("left attachment not found");

  // Find a sibling PDF attachment under the same parent.
  const parentItemID = leftItem.parentItemID;
  let rightItem: any = null;
  if (parentItemID) {
    const parent = (Zotero as any).Items.get(parentItemID);
    const attachmentIDs = parent?.getAttachments?.() || [];
    for (const id of attachmentIDs) {
      if (id === leftItemID) continue;
      const att = (Zotero as any).Items.get(id);
      if (att && att.attachmentContentType === "application/pdf") {
        rightItem = att;
        break;
      }
    }
  }
  if (!rightItem) {
    throw new Error(
      "未找到可分屏的第二个 PDF 附件（需同一文献下有两个 PDF）。自动翻译生成译文的功能尚未接入。",
    );
  }

  const win = (Zotero as any).getMainWindow();
  await openSplitView(win, leftItem, rightItem);
}

/** Unregister the split-view menu (plugin shutdown). Best-effort. */
export function unregisterSplitViewMenu(): void {
  // Zotero.Reader.unregisterEventListener exists in newer versions; the menu
  // auto-clears on plugin unload via pluginID scoping. Left as a no-op hook.
}

/**
 * Register a "Translate & Split (pdf2zh)" item in the reader's context menu.
 * This drives the pdf2zh (Python subprocess) translation path — appears only
 * when pdf2zh.enabled pref is true. Retained as a high-fidelity fallback to the
 * OpenDataLoader path (pdf2zh injects content streams into the original PDF,
 * preserving figures, while ODL renders text on fresh pages).
 */
export function registerPdf2zhMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    Reader.registerEventListener(
      "createViewContextMenu",
      (event: any) => {
        const { reader, append } = event;
        if (!append) return;
        // Check if pdf2zh is enabled — only show menu item if so
        if (!getPrefDynamic("pdf2zh.enabled")) return;

        append({
          label: "Translate & Split (pdf2zh, 高保真备选)",
          onCommand: async () => {
            const sourceItemID: number = reader?.itemID;
            if (!sourceItemID) return;
            const sourceItem = (Zotero as any).Items.get(sourceItemID);
            if (!sourceItem) return;

            let progress: any = null;
            try {
              progress = new (Zotero as any).ProgressWindow();
              progress.changeHeadline("Leadero: pdf2zh 翻译中…");
              progress.addDescription("准备…");
              progress.show();

              const { translateAndSplitWithPdf2zh } =
                await import("../translation/pdf2zhAdapter");
              const result = await translateAndSplitWithPdf2zh({
                sourceItem,
                onProgress: (msg: string) => {
                  try {
                    progress.addDescription(msg);
                  } catch {
                    /* best-effort */
                  }
                },
                openSplitView,
              });

              try {
                progress.addDescription(
                  `完成：已分屏打开（attachment ${result.translatedAttachmentId}）`,
                );
                progress.startCloseTimer?.(4000);
              } catch {
                /* ignore */
              }
            } catch (e: any) {
              Zotero.debug("[Leadero pdf2zh] failed: " + e);
              const rawMsg = e?.message || String(e);
              const friendly = friendlyPdf2zhError(rawMsg);
              try {
                progress?.addDescription("✗ " + friendly);
                progress?.startCloseTimer?.(10000);
              } catch {
                /* ignore */
              }
              (Zotero as any).alert?.("Translate & Split (pdf2zh)", friendly);
            }
          },
        });
      },
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero pdf2zh] menu registration error: " + e);
  }
}

/**
 * Convert raw OpenDataLoader translation error messages to user-friendly Chinese.
 * Distinct from friendlyPdf2zhError because the failure modes differ (JVM vs
 * Python, no subprocess exit codes).
 */
function friendlyOdlError(msg: string): string {
  const m = msg.toLowerCase();
  if (
    m.includes("java") ||
    m.includes("jvm") ||
    m.includes("需要安装 java")
  )
    return (
      "需要安装 Java 11+ 才能使用 OpenDataLoader 翻译。\n" +
      "请从 https://adoptium.net 下载安装后重试，或在设置中启用 pdf2zh 备选方案。"
    );
  if (m.includes("jar") || m.includes("opendataloader-pdf-cli"))
    return "OpenDataLoader 解析组件缺失（jar 文件未找到）。请重新安装插件。";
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
 * Register a "Translate & Split (OpenDataLoader)" item in the reader's context
 * menu. This is the DEFAULT translation path (no ORT dependency, no Python —
 * only needs Java + the Leadero-configured translation model). Appears only
 * when opendataloader.translate.enabled pref is true.
 */
export function registerOpenDataLoaderMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.registerEventListener !== "function") return;
  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    Reader.registerEventListener(
      "createViewContextMenu",
      (event: any) => {
        const { reader, append } = event;
        if (!append) return;
        // Gate: only show when the ODL translation feature is enabled.
        if (!getPrefDynamic("opendataloader.translate.enabled")) return;

        append({
          label: "翻译并分屏 (OpenDataLoader)",
          onCommand: async () => {
            const sourceItemID: number = reader?.itemID;
            if (!sourceItemID) return;
            const sourceItem = (Zotero as any).Items.get(sourceItemID);
            if (!sourceItem) return;

            let progress: any = null;
            try {
              progress = new (Zotero as any).ProgressWindow();
              progress.changeHeadline("Leadero: OpenDataLoader 翻译中…");
              progress.addDescription("准备…");
              progress.show();

              const { translateAndSplitWithOpenDataLoader } = await import(
                "../translation/opendataloaderSplitAdapter"
              );
              const result = await translateAndSplitWithOpenDataLoader({
                sourceItem,
                onProgress: (msg: string) => {
                  try {
                    progress.addDescription(msg);
                  } catch {
                    /* best-effort */
                  }
                },
                openSplitView,
              });

              try {
                progress.addDescription(
                  `完成：已分屏打开（attachment ${result.translatedAttachmentId}）`,
                );
                progress.startCloseTimer?.(4000);
              } catch {
                /* ignore */
              }
            } catch (e: any) {
              Zotero.debug("[Leadero odl] failed: " + e);
              const rawMsg = e?.message || String(e);
              const friendly = friendlyOdlError(rawMsg);
              try {
                progress?.addDescription("✗ " + friendly);
                progress?.startCloseTimer?.(10000);
              } catch {
                /* ignore */
              }
              (Zotero as any).alert?.(
                "翻译并分屏 (OpenDataLoader)",
                friendly,
              );
            }
          },
        });
      },
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero odl] menu registration error: " + e);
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
  state.isCleaningUp = true;

  // Remove tracked listeners + timeouts (avoids post-close callback fires).
  for (const { target, type, listener, options } of state.eventListeners) {
    try {
      target.removeEventListener(type, listener, options);
    } catch {
      /* best-effort */
    }
  }
  for (const id of state.timeoutIds) {
    try {
      (state.win as any).clearTimeout(id);
    } catch {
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
