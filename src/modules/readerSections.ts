/**
 * readerSections — Register Translate as Zotero native section.
 *
 * - Translate: PDF reader sidebar (disabled by default, enable via pref)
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
        waitForReactAndMount(win, body, item.id);
      },
      onDestroy: ({ body }) => {
        (win as any).LeaderoReact?.unmountFromElement?.(body);
      },
    });
    if (typeof translatePaneID === 'string') registeredPaneIDs.push(translatePaneID);
  }
}

/**
 * Poll for React bundle readiness before mounting (max ~10s).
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
