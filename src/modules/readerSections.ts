/**
 * readerSections — Register Translate and Paper Graph as Zotero native sections
 * in the PDF reader sidebar, alongside Info, Abstract, Tags, etc.
 */

import { getLocaleID } from '../utils/locale';

const registeredPaneIDs: string[] = [];
let translateListenerAttached = false;

export function registerReaderSections(win: Window): void {
  const mgr = Zotero.ItemPaneManager;
  const pluginID = _globalThis.addon.data.config.addonID;

  // Translate section
  const translatePaneID = mgr.registerSection({
    paneID: 'leadero-translate',
    pluginID,
    header: {
      l10nID: getLocaleID('translate-section-header'),
      icon: 'chrome://leadero/content/icons/globe.svg',
    },
    sidenav: {
      l10nID: getLocaleID('translate-section-tooltip'),
      icon: 'chrome://leadero/content/icons/globe.svg',
    },
    onItemChange: ({ tabType, setEnabled }) => {
      setEnabled(tabType === 'reader');
    },
    onRender: ({ body, item }) => {
      waitForReactAndMount(win, body, 'translate', item.id);
    },
    onDestroy: ({ body }) => {
      (win as any).LeaderoReact?.unmountFromElement?.(body);
    },
  });
  if (typeof translatePaneID === 'string') registeredPaneIDs.push(translatePaneID);

  // Paper Graph section
  const graphPaneID = mgr.registerSection({
    paneID: 'leadero-paper-graph',
    pluginID,
    header: {
      l10nID: getLocaleID('paper-graph-section-header'),
      icon: 'chrome://leadero/content/icons/graph.svg',
    },
    sidenav: {
      l10nID: getLocaleID('paper-graph-section-tooltip'),
      icon: 'chrome://leadero/content/icons/graph.svg',
    },
    onItemChange: ({ tabType, setEnabled }) => {
      setEnabled(tabType === 'reader');
    },
    onRender: ({ body, item }) => {
      waitForReactAndMount(win, body, 'graph', item.id);
    },
    onDestroy: ({ body }) => {
      (win as any).LeaderoReact?.unmountFromElement?.(body);
    },
  });
  if (typeof graphPaneID === 'string') registeredPaneIDs.push(graphPaneID);

  // Global listener: translate selection events → push text into React atom
  if (!translateListenerAttached) {
    translateListenerAttached = true;
    win.addEventListener('leadero:translateSelection', ((e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.text) {
        (win as any).LeaderoReact?.triggerTranslate?.(detail.text, detail.itemId);
      }
    }) as EventListener);
  }
}

/**
 * Poll for React bundle readiness before mounting (max ~10s).
 * Mirrors the pattern in sidebar.ts:333-356.
 */
function waitForReactAndMount(
  win: Window,
  body: HTMLElement,
  type: 'translate' | 'graph',
  itemId: number,
): void {
  const tryMount = (): boolean => {
    const React = (win as any).LeaderoReact;
    if (!React) return false;
    if (type === 'translate' && typeof React.renderTranslatePanel === 'function') {
      React.renderTranslatePanel(body, { itemId });
      return true;
    }
    if (type === 'graph' && typeof React.renderPaperGraphPanel === 'function') {
      React.renderPaperGraphPanel(body, { itemId });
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

export function unregisterReaderSections(): void {
  for (const paneID of registeredPaneIDs) {
    try {
      Zotero.ItemPaneManager.unregisterSection(paneID);
    } catch {}
  }
  registeredPaneIDs.length = 0;
  translateListenerAttached = false;
}
