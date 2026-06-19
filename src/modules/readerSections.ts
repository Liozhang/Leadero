/**
 * readerSections — Register native Zotero item pane sections.
 *
 * - Translate: PDF reader sidebar (disabled by default, enable via pref)
 * - Paper Graph: Library item pane, shows citation graph for selected item
 */

import { getLocaleID } from '../utils/locale';
import { getPref } from '../utils/prefs';

const registeredPaneIDs: string[] = [];

// Use Zotero built-in accent colors to match native pane icon style
const SECTION_COLORS: Record<string, string> = {
  'leadero-translate': 'var(--accent-azure)',
  'leadero-paper-graph': 'var(--tag-purple)',
};

/**
 * Apply brand color to section header icon and sidenav button.
 * Zotero renders plugin section icons with `fill: currentColor`,
 * so overriding `.title` color propagates via `context-fill`.
 */
function applyBrandColor(win: Window, body: HTMLElement, paneID: string): void {
  const color = SECTION_COLORS[paneID];
  if (!color) return;

  // Header icon: set color on .title → currentColor in ::before picks it up
  const section = (body as Element).closest('collapsible-section');
  if (section) {
    const title = section.querySelector('.head .title');
    if (title) {
      (title as HTMLElement).style.color = color;
    }
  }

  // Sidenav button: override fill/stroke on the [custom] button
  const sidenav = win.document.querySelector('item-pane-sidenav');
  if (sidenav) {
    const btn = sidenav.querySelector(`.btn[data-pane="${CSS.escape(paneID)}"]`);
    if (btn) {
      const btnEl = (btn.querySelector('button[custom]') || btn.querySelector('button')) as HTMLElement | null;
      if (btnEl) {
        btnEl.style.fill = color;
        btnEl.style.stroke = color;
      }
    }
  }
}

export function registerReaderSections(win: Window): void {
  const mgr = Zotero.ItemPaneManager;
  const pluginID = _globalThis.addon.data.config.addonID;

  // Translate section — reader only, disabled by default
  if (getPref('translate.enabled')) {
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
        applyBrandColor(win, body, 'leadero-translate');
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
      applyBrandColor(win, body, 'leadero-paper-graph');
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
    } catch (e) {
      Zotero.debug('[Leadero] readerSections: unregister section ' + paneID + ' failed: ' + e);
    }
  }
  registeredPaneIDs.length = 0;
}
