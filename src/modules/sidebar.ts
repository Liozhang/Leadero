/**
 * Sidebar module — Mounts React sidebar in Zotero's item pane and context pane.
 *
 * - Library view: mounts a vbox into #zotero-item-pane
 * - Reader view: mounts a vbox into #zotero-context-pane
 * - When opened: hides Zotero's native content, shows Leadero sidebar
 * - When closed: restores Zotero's native content
 */

import { buildLeaderoAPI } from '../bridge/LeaderoAPI';
import { createSidebarBridge } from '../bridge/SidebarBridge';
import chatWindowManager from '../ui/chat/ChatWindowManager';
import { hubWindowManager } from '../ui/hub/HubWindowManager';
import { pollUntilReady } from '../utils/pollUntilReady';
import { getPrefDynamic, setPrefDynamic } from '../utils/prefs';

// Library sidebar (item pane)
const LIBRARY_PANE_ID = 'leadero-pane-library';
const LIBRARY_ROOT_ID = 'leadero-react-root';
// Reader sidebar (context pane)
const READER_PANE_ID = 'leadero-pane-reader';
const READER_ROOT_ID = 'leadero-react-root-reader';

/** Track registered elements per window for cleanup */
const registeredElements = new Map<Window, Array<HTMLElement | { remove: () => void }>>();

/** Track sidebar state per window, per location */
const sidebarState = new Map<Window, {
  library: { isVisible: boolean; savedCollapsed: boolean | null };
  reader: { isVisible: boolean; savedCollapsed: boolean | null; savedWidth: number | null };
  readerObserver?: MutationObserver;
  mountAbort?: () => void;
}>();

type SidebarLocation = 'library' | 'reader';

/** Try to mount reader sidebar into #zotero-context-pane. Returns true on success. */
function mountReaderSidebar(win: Window): boolean {
  const doc = win.document;
  const contextPane = doc.getElementById('zotero-context-pane');
  if (!contextPane || doc.getElementById(READER_PANE_ID)) return false;

  const readerPane = createMountPane(doc, READER_PANE_ID, READER_ROOT_ID);
  contextPane.appendChild(readerPane);
  registeredElements.get(win)?.push(readerPane);
  mountReact(win, doc.getElementById(READER_ROOT_ID) as HTMLElement, 'reader');
  return true;
}

/**
 * Register sidebar panes in a Zotero main window.
 * Mounts into both #zotero-item-pane (library) and #zotero-context-pane (reader).
 */
export function registerSidebar(win: _ZoteroTypes.MainWindow): void {
  const doc = win.document;
  const elements: Array<HTMLElement | { remove: () => void }> = [];

  // Create SidebarBridge once per window (shared by library + reader sidebars)
  if (!(win as any).__bridgeTransport) {
    createSidebarBridge(win);
  }

  // --- Library sidebar in #zotero-item-pane ---
  const itemPane = doc.getElementById('zotero-item-pane');
  if (itemPane && !doc.getElementById(LIBRARY_PANE_ID)) {
    const libraryPane = createMountPane(doc, LIBRARY_PANE_ID, LIBRARY_ROOT_ID);
    itemPane.appendChild(libraryPane);
    elements.push(libraryPane);
    mountReact(win, doc.getElementById(LIBRARY_ROOT_ID) as HTMLElement, 'library');
  }

  // --- Reader sidebar in #zotero-context-pane ---
  const readerMounted = mountReaderSidebar(win);

  // Initialize state
  sidebarState.set(win, {
    library: { isVisible: false, savedCollapsed: null },
    reader: { isVisible: false, savedCollapsed: null, savedWidth: null },
  });

  // If reader context-pane was not yet available, watch for it via MutationObserver
  if (!readerMounted) {
    const observer = new MutationObserver(() => {
      if (mountReaderSidebar(win)) {
        observer.disconnect();
        const st = sidebarState.get(win);
        if (st) delete st.readerObserver;
      }
    });
    const zoteroPane = doc.getElementById('zotero-pane');
    if (zoteroPane) {
      observer.observe(zoteroPane, { childList: true, subtree: true });
    } else if (doc.body) {
      observer.observe(doc.body, { childList: true, subtree: true });
    }
    // Auto-disconnect after 30s to avoid permanent listening
    setTimeout(() => {
      observer.disconnect();
      const st = sidebarState.get(win);
      if (st) delete st.readerObserver;
    }, 30_000);
    sidebarState.set(win, { ...sidebarState.get(win)!, readerObserver: observer });
  }

  // openChat events now redirect to Hub (Chat is a Hub func, not a standalone window)
  const openChatHandler = (e: Event) => {
    hubWindowManager.openHub();
  };
  win.addEventListener('leadero:openChat', openChatHandler);
  elements.push({ remove: () => win.removeEventListener('leadero:openChat', openChatHandler) });

  registeredElements.set(win, elements);
}

/**
 * Toggle sidebar visibility for a specific location.
 */
export function toggleSidebar(win: Window, location: SidebarLocation = 'library'): void {
  const state = sidebarState.get(win);
  if (!state) return;

  const locState = state[location];
  const wasVisible = locState.isVisible;

  if (location === 'library') {
    togglePane(win, LIBRARY_PANE_ID, 'zotero-item-pane', wasVisible, state);
  } else {
    togglePane(win, READER_PANE_ID, 'zotero-context-pane', wasVisible, state);
  }

  locState.isVisible = !wasVisible;
}

/**
 * Ensure sidebar is visible for a specific location.
 * Unlike toggleSidebar(), this is idempotent — no-op if already visible.
 */
export function ensureSidebarVisible(win: Window, location: SidebarLocation): void {
  const state = sidebarState.get(win);
  if (!state) return;
  if (state[location].isVisible) return;
  toggleSidebar(win, location);
}

/**
 * Unregister sidebar from a window (cleanup on unload).
 * Restores Zotero native content if any sidebar was visible.
 */
export function unregisterSidebar(win: Window): void {
  const elements = registeredElements.get(win);
  const state = sidebarState.get(win);
  if (!elements) return;

  // Restore Zotero content for library pane if it was visible
  if (state?.library.isVisible) {
    restoreNativeChildren(win, 'zotero-item-pane', LIBRARY_PANE_ID);
    restoreCollapsedState(win, state.library.savedCollapsed);
  }
  // Restore Zotero content for reader pane if it was visible
  if (state?.reader.isVisible) {
    restoreNativeChildren(win, 'zotero-context-pane', READER_PANE_ID);
  }
  // Disconnect reader observer if still listening
  state?.readerObserver?.disconnect();
  // Cancel any pending React mount poll
  state?.mountAbort?.();

  for (const el of elements) {
    if (el instanceof HTMLElement) {
      const root = el.querySelector('#leadero-react-root') as HTMLElement | null;
      if (root) (win as any).LeaderoReact?.unmountFromElement?.(root);
    }
    el.remove();
  }
  registeredElements.delete(win);
  sidebarState.delete(win);
}

/** Track original display values per container for safe restore */
const savedDisplayValues = new Map<string, Map<string, string>>();

/** Known Zotero-native child IDs in #zotero-item-pane (never touch other plugins) */
const NATIVE_ITEM_PANE_CHILDREN = new Set([
  'zotero-item-pane-content',
  'zotero-view-item-sidenav',
]);

/** Known Zotero-native child IDs in #zotero-context-pane */
const NATIVE_CONTEXT_PANE_CHILDREN = new Set([
  'zotero-context-pane-inner',
  'zotero-context-pane-sidenav',
]);

/** Tracked splitter handlers to prevent accumulation on repeated toggle */
const splitterHandlers = new WeakMap<Element, () => void>();

/** Create a XUL vbox with an XHTML div mount point inside */
function createMountPane(doc: Document, paneId: string, rootId: string): HTMLElement {
  const vbox = doc.createElementNS(
    'http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul',
    'vbox',
  ) as HTMLElement;
  vbox.setAttribute('id', paneId);
  vbox.setAttribute('class', 'leadero-root leadero-chat-root');
  vbox.setAttribute('style', 'display: none; flex-direction: column; width: 100%; height: 100%; overflow: hidden;');

  const div = doc.createElementNS(
    'http://www.w3.org/1999/xhtml',
    'div',
  ) as HTMLElement;
  div.setAttribute('id', rootId);
  div.setAttribute('class', 'display-flex flex-1 flex-col h-full min-w-0');
  vbox.appendChild(div);

  return vbox;
}

/** Toggle a sidebar pane: hide native children, show Leadero pane (or vice versa) */
function togglePane(
  win: Window,
  paneId: string,
  containerId: string,
  wasVisible: boolean,
  state: { library: { savedCollapsed: boolean | null }; reader: { savedCollapsed: boolean | null; savedWidth: number | null; isVisible: boolean } },
): void {
  const doc = win.document;
  const container = doc.getElementById(containerId);
  const pane = doc.getElementById(paneId) as HTMLElement | null;
  if (!container || !pane) return;

  const isLibrary = paneId === LIBRARY_PANE_ID;

  if (wasVisible) {
    // Closing — restore Zotero's native content
    pane.style.display = 'none';
    restoreNativeChildren(win, containerId, paneId);
    if (isLibrary) {
      restoreCollapsedState(win, state.library.savedCollapsed);
    } else {
      // Re-collapse context pane if we expanded it
      if (state.reader.savedCollapsed) {
        const ctxPane = (win as any).ZoteroContextPane;
        if (ctxPane && !ctxPane.collapsed) {
          ctxPane.togglePane();
        }
        state.reader.savedCollapsed = null;
      }
      // Persist current width
      const contextPaneEl = win.document.getElementById('zotero-context-pane') as HTMLElement | null;
      if (contextPaneEl) {
        const w = contextPaneEl.getBoundingClientRect().width;
        if (w > 100) {
          setPrefDynamic('reader.sidebar.width', Math.round(w));
        }
      }
    }
  } else {
    // Opening — hide Zotero's native content, show Leadero
    if (isLibrary) {
      try {
        const zoteroPane = (win as any).ZoteroPane;
        if (zoteroPane?.itemPane) {
          state.library.savedCollapsed = zoteroPane.itemPane.collapsed || null;
          if (zoteroPane.itemPane.collapsed) {
            zoteroPane.itemPane.collapsed = false;
          }
        }
      } catch (e) {
        Zotero.debug('[Leadero] sidebar: save library itemPane collapsed state failed: ' + e);
      }
    } else {
      // Expand context pane if collapsed (default in reader view)
      try {
        const ctxPane = (win as any).ZoteroContextPane;
        if (ctxPane?.collapsed) {
          state.reader.savedCollapsed = true;
          ctxPane.togglePane();
        }
      } catch (e) {
        Zotero.debug('[Leadero] sidebar: expand context pane failed: ' + e);
      }

      // Set initial width from saved prefs so sidebar opens at consistent size
      const contextPaneEl = win.document.getElementById('zotero-context-pane') as HTMLElement | null;
      if (contextPaneEl) {
        const currentWidth = contextPaneEl.getBoundingClientRect().width;
        const savedWidth = getPrefDynamic('reader.sidebar.width') as number;
        const targetWidth = savedWidth || currentWidth;
        if (targetWidth > 100) {
          state.reader.savedWidth = targetWidth;
          contextPaneEl.setAttribute('width', String(Math.round(targetWidth)));
        }

        // Update saved width when user finishes dragging the splitter
        const splitter = win.document.getElementById('zotero-context-splitter');
        if (splitter) {
          // Remove previous handler if any to prevent accumulation
          const prevHandler = splitterHandlers.get(splitter);
          if (prevHandler) {
            splitter.removeEventListener('command', prevHandler);
          }
          const onSplitterDrop = () => {
            const el = win.document.getElementById('zotero-context-pane') as HTMLElement | null;
            if (!el) return;
            const w = el.getBoundingClientRect().width;
            if (w && w > 100) {
              state.reader.savedWidth = w;
              setPrefDynamic('reader.sidebar.width', Math.round(w));
            }
          };
          splitterHandlers.set(splitter, onSplitterDrop);
          splitter.addEventListener('command', onSplitterDrop);
        }
      }
    }
    hideNativeChildren(win, containerId, paneId);
    pane.style.display = 'flex';
  }
}

/** Hide only known Zotero-native children of a container, saving their original display values */
function hideNativeChildren(win: Window, containerId: string, paneId: string): void {
  const container = win.document.getElementById(containerId);
  if (!container) return;

  const nativeIds = containerId === 'zotero-item-pane'
    ? NATIVE_ITEM_PANE_CHILDREN
    : NATIVE_CONTEXT_PANE_CHILDREN;

  // Save original display values for restore
  const saved = new Map<string, string>();

  const children = container.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as HTMLElement;
    // Skip our own pane, and skip elements that belong to other plugins
    if (child.id === paneId) continue;
    if (nativeIds.has(child.id)) {
      const computedDisplay = (win as any).getComputedStyle(child).display;
      saved.set(child.id, child.style.display || computedDisplay);
      child.style.display = 'none';
    }
    // Also hide plugin custom sections registered via ItemPaneManager (e.g. Translate, Paper Graph)
    if (child.tagName === 'item-pane-custom-section') {
      const computedDisplay = (win as any).getComputedStyle(child).display;
      saved.set(child.id, child.style.display || computedDisplay);
      child.style.display = 'none';
    }
  }

  savedDisplayValues.set(containerId, saved);
}

/** Restore display of only the Zotero-native children that were hidden, using saved values */
function restoreNativeChildren(win: Window, containerId: string, _paneId: string): void {
  const container = win.document.getElementById(containerId);
  if (!container) return;

  const saved = savedDisplayValues.get(containerId);
  if (!saved) return;

  for (const [childId, originalDisplay] of saved.entries()) {
    const child = win.document.getElementById(childId) as HTMLElement | null;
    if (child) {
      // Restore the original display value (e.g., "flex", "-moz-box") instead of ""
      child.style.display = originalDisplay;
    }
  }

  savedDisplayValues.delete(containerId);
}

/** Restore Zotero item pane collapsed state */
function restoreCollapsedState(win: Window, savedCollapsed: boolean | null): void {
  if (savedCollapsed !== null) {
    try {
      (win as any).ZoteroPane.itemPane.collapsed = savedCollapsed;
    } catch (e) {
      Zotero.debug('[Leadero] sidebar: restore ZoteroPane itemPane collapsed state failed: ' + e);
    }
  }
}

/**
 * Ensure leaderoAPI is initialized on the window (idempotent).
 * Shared by sidebar mount and reader section registration so that
 * reader sections work even when the chat sidebar was never mounted.
 */
export function ensureLeaderoAPI(win: Window): void {
  if (!(win as any).leaderoAPI) {
    (win as any).leaderoAPI = buildLeaderoAPI();
  }
}

/** Mount React into a container with the given location */
function mountReact(win: Window, container: HTMLElement, location: SidebarLocation): void {
  // Expose API once (shared by both mounts)
  ensureLeaderoAPI(win);

  const tryMount = (): boolean => {
    if (!container.isConnected) return true; // container detached — stop polling
    const LeaderoReact = (win as any).LeaderoReact;
    if (LeaderoReact && typeof LeaderoReact.renderChatSidebar === 'function') {
      LeaderoReact.renderChatSidebar(container, location);
      return true;
    }
    return false;
  };

  // Cancel any previously pending mount poll for this window before starting a new one.
  const state = sidebarState.get(win);
  state?.mountAbort?.();

  const abort = pollUntilReady(tryMount, () => {
    // Mount succeeded — clear the abort slot so unregister won't call a stale no-op.
    const st = sidebarState.get(win);
    if (st && st.mountAbort === abort) st.mountAbort = undefined;
  });
  if (state) state.mountAbort = abort;
}
