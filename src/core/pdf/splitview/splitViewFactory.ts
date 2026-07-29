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

// ─── Sync helpers (exported for unit testing) ─────────────────────────

/**
 * Convert a content-realm onChangeViewState payload into the internal
 * {pageIndex, scale, top, left} shape.
 *
 * pdf.js reports `pageNumber` (1-indexed); our internal state uses `pageIndex`
 * (0-indexed). `top`/`left` are normalised 0-1 scroll fractions in both
 * the viewState callback and _setState, so they pass through unchanged.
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
 * Used by the legacy polling path; the event-driven path calls
 * `applyPreciseState` unconditionally (the reader already debounces
 * onChangeViewState).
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

  // Event-driven sync callbacks: each pane's onChangeViewState drives the other.
  // Uses suppressOnChangeViewState to prevent ping-pong when _setState triggers
  // the target pane's onChangeViewState.
  const makeSyncCallback = (
    sourceAdapter: ReaderPaneAdapter,
    targetAdapter: ReaderPaneAdapter,
  ): ((viewState: any) => void) => {
    return (viewState: any) => {
      if (sourceAdapter.suppressOnChangeViewState) return;
      const targetState = viewStateToInternal(viewState);
      // null = reader is tearing down / switching tab; skip sync silently.
      if (!targetState) return;
      // Set target's suppress flag BEFORE applyPreciseState so that any
      // onChangeViewState fired by _setState is ignored.
      targetAdapter.suppressOnChangeViewState = true;
      targetAdapter.applyPreciseState(targetState).then(
        () => {
          // Clear after a short delay to cover async callback firing.
          setTimeout(() => {
            targetAdapter.suppressOnChangeViewState = false;
          }, 50);
        },
        () => {
          // applyPreciseState rejected — clear flag anyway.
          targetAdapter.suppressOnChangeViewState = false;
        },
      );
    };
  };

  // Start both readers SERIALLY (left then right). The previous Promise.all
  // launched both createReader calls concurrently inside the same tab, which
  // raced Zotero's internal tab bookkeeping and produced a flurry of
  // "can't access property 'type', tab is undefined" errors from
  // tabs.js:849 during split-view init. Sequential attach lets each reader
  // fully register before the next starts.
  await state.leftAdapter!.attach(leftBrowser, {
    tabID,
    side: "left",
    onChangeViewState: makeSyncCallback(state.leftAdapter!, state.rightAdapter!),
  });
  await state.rightAdapter!.attach(rightBrowser, {
    tabID,
    side: "right",
    onChangeViewState: makeSyncCallback(state.rightAdapter!, state.leftAdapter!),
  });

  // Wire resizer (sync is event-driven via onChangeViewState above).
  installResizer(state);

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
          label: "分屏对照（不翻译）",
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
    // Collect ALL candidate PDF attachments, then pick the most recently added
    // one. The previous code took the FIRST in the (unspecified) iteration
    // order, which after multiple translations could open an OLD translation
    // instead of the latest. dateAdded descending = newest first.
    const candidates: any[] = [];
    for (const id of attachmentIDs) {
      if (id === leftItemID) continue;
      const att = (Zotero as any).Items.get(id);
      if (att && att.attachmentContentType === "application/pdf") {
        candidates.push(att);
      }
    }
    candidates.sort((a, b) => {
      const da = a?.dateAdded || "";
      const db = b?.dateAdded || "";
      return db < da ? -1 : db > da ? 1 : 0; // descending (newest first)
    });
    if (candidates.length > 0) rightItem = candidates[0];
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
 * Convert raw OpenDataLoader translation error messages to user-friendly Chinese.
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
      "请从 https://adoptium.net 下载安装后重试。"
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
 * Whether an error message indicates a missing/failed Java runtime (vs other
 * ODL failures like missing jar, network, or unconfigured translation model).
 */
function isJavaMissingError(msg: string): boolean {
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
  const wantInstall = Services.prompt.confirm(
    win,
    "需要安装 Java",
    body,
  );
  if (!wantInstall) {
    // User chose Cancel — open the manual download page for them.
    try {
      (Zotero as any).launchURL?.("https://adoptium.net");
    } catch {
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
      } catch {
        /* best-effort */
      }
    });
    progress.addDescription("✓ Java 安装完成。请再次点击「翻译并分屏」。");
    progress.startCloseTimer?.(8000);
    return true;
  } catch (e: any) {
    Zotero.debug("[Leadero odl] JRE install failed: " + e);
    const failMsg =
      "Java 安装失败：" +
      (e?.message || String(e)) +
      "\n请手动从 https://adoptium.net 下载安装后重试。";
    progress.addDescription("✗ " + failMsg);
    progress.startCloseTimer?.(15000);
    try {
      (Zotero as any).launchURL?.("https://adoptium.net");
    } catch {
      /* best-effort */
    }
    return false;
  }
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

        append({
          label: "翻译并分屏 (OpenDataLoader, 需 Java + 翻译模型)",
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
              // Close the in-flight translation progress so it doesn't linger
              // behind the install dialog.
              try {
                progress?.startCloseTimer?.(1000);
              } catch {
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
