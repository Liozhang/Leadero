/**
 * Sidebar module — Mounts React sidebar in Zotero's item pane and context pane.
 *
 * Uses the same pattern as beaver-zotero:
 * - Library view: mounts a vbox into #zotero-item-pane
 * - Reader view: mounts a vbox into #zotero-context-pane
 * - When opened: hides Zotero's native content, shows Leadero sidebar
 * - When closed: restores Zotero's native content
 */

import { buildLeaderoAPI } from '../bridge/LeaderoAPI';
import { createSidebarBridge } from '../bridge/SidebarBridge';
import chatWindowManager from '../ui/chat/ChatWindowManager';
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
  reader: { isVisible: boolean; savedCollapsed: boolean | null; savedWidth: number | null; widthObserver: MutationObserver | null };
}>();

type SidebarLocation = 'library' | 'reader';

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
  const contextPane = doc.getElementById('zotero-context-pane');
  if (contextPane && !doc.getElementById(READER_PANE_ID)) {
    const readerPane = createMountPane(doc, READER_PANE_ID, READER_ROOT_ID);
    contextPane.appendChild(readerPane);
    elements.push(readerPane);
    mountReact(win, doc.getElementById(READER_ROOT_ID) as HTMLElement, 'reader');
  }

  // Initialize state
  sidebarState.set(win, {
    library: { isVisible: false, savedCollapsed: null },
    reader: { isVisible: false, savedCollapsed: null, savedWidth: null, widthObserver: null },
  });

  // Listen for openChat events from React sidebar
  const openChatHandler = (e: Event) => {
    const detail = (e as CustomEvent).detail || {};
    chatWindowManager.openChat({ sessionId: detail.sessionId });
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

  for (const el of elements) {
    el.remove();
  }
  registeredElements.delete(win);
  sidebarState.delete(win);
}

// ==================== Internal Helpers ====================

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
  state: { library: { savedCollapsed: boolean | null }; reader: { savedCollapsed: boolean | null; savedWidth: number | null; widthObserver: MutationObserver | null; isVisible: boolean } },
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
      // Stop observing width and persist current width
      if (state.reader.widthObserver) {
        state.reader.widthObserver.disconnect();
        state.reader.widthObserver = null;
      }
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
      } catch {}
    } else {
      // Expand context pane if collapsed (default in reader view)
      try {
        const ctxPane = (win as any).ZoteroContextPane;
        if (ctxPane?.collapsed) {
          state.reader.savedCollapsed = true;
          ctxPane.togglePane();
        }
      } catch {}

      // Preserve context-pane width from Zotero's native update() resets.
      // Only use the XUL 'width' attribute (NOT style.width) so splitter resize works.
      const contextPaneEl = win.document.getElementById('zotero-context-pane') as HTMLElement | null;
      if (contextPaneEl) {
        const currentWidth = contextPaneEl.getBoundingClientRect().width;
        const savedWidth = getPrefDynamic('reader.sidebar.width') as number;
        const targetWidth = savedWidth || currentWidth;
        if (targetWidth > 100) {
          state.reader.savedWidth = targetWidth;
          contextPaneEl.setAttribute('width', String(Math.round(targetWidth)));
        }

        // Watch for Zotero's update() resetting the width attribute
        const observer = new win.MutationObserver(() => {
          if (!state.reader.isVisible) return;
          const w = state.reader.savedWidth;
          if (w && w > 100) {
            const attr = contextPaneEl.getAttribute('width');
            if (attr !== String(Math.round(w))) {
              contextPaneEl.setAttribute('width', String(Math.round(w)));
            }
          }
        });
        observer.observe(contextPaneEl, { attributes: true, attributeFilter: ['width'] });
        state.reader.widthObserver = observer;
      }

      // Update saved width when user finishes dragging the splitter
      const splitter = win.document.getElementById('zotero-context-splitter');
      if (splitter) {
        const onSplitterDrop = () => {
          const w = contextPaneEl?.getBoundingClientRect().width;
          if (w && w > 100) {
            state.reader.savedWidth = w;
            setPrefDynamic('reader.sidebar.width', Math.round(w));
          }
        };
        splitter.addEventListener('command', onSplitterDrop);
      }
    }
    hideNativeChildren(win, containerId, paneId);
    pane.style.display = 'flex';
  }
}

/** Hide all native children of a container except the Leadero pane */
function hideNativeChildren(win: Window, containerId: string, paneId: string): void {
  const container = win.document.getElementById(containerId);
  if (!container) return;
  const children = container.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as HTMLElement;
    if (child.id !== paneId) {
      child.style.display = 'none';
    }
  }
}

/** Restore display of all native children of a container */
function restoreNativeChildren(win: Window, containerId: string, paneId: string): void {
  const container = win.document.getElementById(containerId);
  if (!container) return;
  const children = container.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as HTMLElement;
    if (child.id !== paneId) {
      child.style.display = '';
    }
  }
}

/** Restore Zotero item pane collapsed state */
function restoreCollapsedState(win: Window, savedCollapsed: boolean | null): void {
  if (savedCollapsed !== null) {
    try {
      (win as any).ZoteroPane.itemPane.collapsed = savedCollapsed;
    } catch {}
  }
}

/** Mount React into a container with the given location */
function mountReact(win: Window, container: HTMLElement, location: SidebarLocation): void {
  // Expose API once (shared by both mounts)
  if (!(win as any).leaderoAPI) {
    (win as any).leaderoAPI = buildLeaderoAPI();
  }

  const tryMount = (): boolean => {
    const LeaderoReact = (win as any).LeaderoReact;
    if (LeaderoReact && typeof LeaderoReact.renderSidebar === 'function') {
      LeaderoReact.renderSidebar(container, location);
      return true;
    }
    return false;
  };

  if (!tryMount()) {
    let attempts = 0;
    const poll = setInterval(() => {
      if (tryMount() || attempts > 50) {
        clearInterval(poll);
      }
      attempts++;
    }, 200);
  }
}
