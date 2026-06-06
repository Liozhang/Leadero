/**
 * readerSections — Register native Zotero item pane sections.
 *
 * - Translate: PDF reader sidebar (disabled by default, enable via pref)
 * - Paper Graph: Library item pane, shows citation graph for selected item
 */

import { getLocaleID } from '../utils/locale';
import { getPrefDynamic } from '../utils/prefs';

const registeredPaneIDs: string[] = [];

export function registerReaderSections(win: Window): void {
  const mgr = Zotero.ItemPaneManager;
  const pluginID = _globalThis.addon.data.config.addonID;

  // Translate section — reader only, disabled by default
  if (getPrefDynamic('translate.enabled')) {
    const translatePaneID = mgr.registerSection({
      paneID: 'leadero-translate',
      pluginID,
      header: {
        l10nID: getLocaleID('translate-section-header'),
        icon: 'chrome://leadero/content/icons/translate.svg',
      },
      sidenav: {
        l10nID: getLocaleID('translate-section-tooltip'),
        icon: 'chrome://leadero/content/icons/translate-20.svg',
      },
      onItemChange: ({ tabType, setEnabled }) => {
        setEnabled(tabType === 'reader');
      },
      onRender: ({ body, item }) => {
        waitForReactAndMount(win, body, item.id);
      },
      onDestroy: ({ body }) => {
        (win as any).LeaderoReact?.unmountFromElement?.(body);
      },
    });
    if (typeof translatePaneID === 'string') registeredPaneIDs.push(translatePaneID);
  }

  // Paper Graph section — library mode, always enabled
  const graphPaneID = mgr.registerSection({
    paneID: 'leadero-paper-graph',
    pluginID,
    header: {
      l10nID: getLocaleID('graph-section-header'),
      icon: 'chrome://leadero/content/icons/citation-graph.svg',
    },
    sidenav: {
      l10nID: getLocaleID('graph-section-tooltip'),
      icon: 'chrome://leadero/content/icons/citation-graph-20.svg',
    },
    onItemChange: ({ tabType, setEnabled }) => {
      setEnabled(tabType === 'library');
    },
    onRender: ({ body, item }) => {
      waitForReactAndMountGraph(win, body, item.id);
    },
    onDestroy: ({ body }) => {
      (win as any).LeaderoReact?.unmountFromElement?.(body);
    },
  });
  if (typeof graphPaneID === 'string') registeredPaneIDs.push(graphPaneID);
}

/**
 * Poll for React bundle readiness before mounting PaperGraph (max ~10s).
 */
function waitForReactAndMountGraph(
  win: Window,
  body: HTMLElement,
  itemId: number,
): void {
  const tryMount = (): boolean => {
    const React = (win as any).LeaderoReact;
    if (!React) return false;
    if (typeof React.renderPaperGraphSection === 'function') {
      React.renderPaperGraphSection(body, { itemId });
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

/**
 * Poll for React bundle readiness before mounting Translate (max ~10s).
 * Mirrors the pattern in sidebar.ts:333-356.
 */
function waitForReactAndMount(
  win: Window,
  body: HTMLElement,
  itemId: number,
): void {
  const tryMount = (): boolean => {
    const React = (win as any).LeaderoReact;
    if (!React) return false;
    if (typeof React.renderTranslatePanel === 'function') {
      React.renderTranslatePanel(body, { itemId });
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
}
