/**
 * readerSections — Register native Zotero item pane sections.
 *
 * - Translate: PDF reader sidebar (disabled by default, enable via pref)
 * - Paper Graph: Library item pane, shows citation graph for selected item
 */

import { getPref } from '../utils/prefs';
import { pollUntilReady } from '../utils/pollUntilReady';
import { ensureLeaderoAPI } from './sidebar';
import { checkFeatureReadiness, createDefaultReadinessContext } from '../core/config/FeatureReadiness';

const registeredPaneIDs: string[] = [];

/** Track pending polls per body element so onDestroy can abort them. */
const pendingPolls = new WeakMap<HTMLElement, () => void>();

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
  // Ensure leaderoAPI is available for reader sections even if the chat
  // sidebar was never mounted (e.g. user only uses Paper Graph).
  ensureLeaderoAPI(win);

  const mgr = Zotero.ItemPaneManager;
  const pluginID = _globalThis.addon.data.config.addonID;

  // Translate section — reader only. Capability-driven: the pane appears
  // when the user opted in (translate.enabled) AND a translation engine is
  // actually usable (AI model assigned or keyed engine) — previously the
  // toggle could show a pane that fails on first use.
  if (getPref('translate.enabled') &&
      checkFeatureReadiness('translation', createDefaultReadinessContext()).ready) {
    const translatePaneID = mgr.registerSection({
      paneID: 'leadero-translate',
      pluginID,
      header: {
        l10nID: 'translate-action',
        icon: 'chrome://leadero/content/icons/translate.svg',
      },
      sidenav: {
        l10nID: 'translate-section-tooltip',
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
        pendingPolls.get(body)?.();
        pendingPolls.delete(body);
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
      l10nID: 'graph-section-header',
      icon: 'chrome://leadero/content/icons/citation-graph.svg',
    },
    sidenav: {
      l10nID: 'graph-section-tooltip',
      icon: 'chrome://leadero/content/icons/citation-graph-20.svg',
    },
    onItemChange: ({ item, tabType, setEnabled }) => {
      setEnabled(tabType === 'library' && item.isRegularItem());
    },
    onRender: ({ body, item }) => {
      applyBrandColor(win, body, 'leadero-paper-graph');
      waitForReactAndMountGraph(win, body, item.id);
    },
    onDestroy: ({ body }) => {
      pendingPolls.get(body)?.();
      pendingPolls.delete(body);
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
    if (!body.isConnected) return true; // body detached — stop polling
    const React = (win as any).LeaderoReact;
    if (React && typeof React.renderPaperGraphSection === 'function') {
      React.renderPaperGraphSection(body, { itemId });
      return true;
    }
    return false;
  };
  const abort = pollUntilReady(tryMount, () => {
    pendingPolls.delete(body);
  });
  pendingPolls.set(body, abort);
}

/**
 * Poll for React bundle readiness before mounting Translate (max ~10s).
 * Mirrors the pattern in sidebar.ts.
 */
function waitForReactAndMount(
  win: Window,
  body: HTMLElement,
  itemId: number,
): void {
  const tryMount = (): boolean => {
    if (!body.isConnected) return true; // body detached — stop polling
    const React = (win as any).LeaderoReact;
    if (React && typeof React.renderTranslatePanel === 'function') {
      React.renderTranslatePanel(body, { itemId });
      return true;
    }
    return false;
  };
  const abort = pollUntilReady(tryMount, () => {
    pendingPolls.delete(body);
  });
  pendingPolls.set(body, abort);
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
