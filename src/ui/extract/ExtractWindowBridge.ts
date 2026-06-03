/**
 * ExtractWindowBridge — Communication bridge for Extract References iframe.
 *
 * Handles extract.get, extract.run, extract.removeRelated, locale requests.
 *
 * @module ui/extract/ExtractWindowBridge
 */

import { config } from '../../../package.json';

/** All locale keys used by Extract Dashboard */
const EXTRACT_LOCALE_KEYS: string[] = [
  'tools-extract-references',
  'extract-dashboard-title',
  'extract-selected-papers',
  'extract-btn-run',
  'extract-progress',
  'extract-matched',
  'extract-unmatched',
  'extract-new-related',
  'extract-already-related',
  'extract-remove-related',
  'extract-complete-summary',
  'extract-retry',
];

/** Batch-resolve locale keys via Fluent. */
function resolveLocaleKeys(keys: string[]): Record<string, string> {
  const loc = addon.data.locale?.current;
  if (!loc) return Object.fromEntries(keys.map(k => [k, k]));

  const ids = keys.map(k => ({ id: `${config.addonRef}-${k}` }));
  const msgs = loc.formatMessagesSync(ids);
  const map: Record<string, string> = {};
  for (let i = 0; i < keys.length; i++) {
    map[keys[i]] = msgs?.[i]?.value || keys[i];
  }
  return map;
}

/** Resolve a single locale key via Fluent. */
function resolveLocaleKey(key: string, args?: Record<string, unknown>): string {
  const loc = addon.data.locale?.current;
  if (!loc) return key;
  const [msg] = loc.formatMessagesSync([{ id: `${config.addonRef}-${key}`, args }]);
  return msg?.value || key;
}

export class ExtractWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

  initialize(win: Window): void {
    this.win = win;
    (win as any).__extractBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      setTimeout(() => {
        this.handleRequest(data.method, data.payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    }
  }

  private sendNotify(event: string, payload: any): void {
    if (this.destroyed || !this.iframeWindow) return;
    try {
      if (this.iframeWindow.closed) return;
      this.iframeWindow.postMessage({ type: 'leadero-notify', event, payload }, '*');
    } catch { /* ignore */ }
  }

  private async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'extract.get': {
          // Get currently selected items in Zotero
          try {
            const pane = Zotero.getActiveZoteroPane();
            const items = pane.getSelectedItems();
            result = items.map((item: Zotero.Item) => ({
              id: item.id,
              title: item.getField('title') || '',
              firstCreator: item.getField('firstCreator') || '',
              date: item.getField('date') || '',
              year: parseInt((item.getField('date') || '').slice(0, 4)) || 0,
              doi: (item.getField('DOI') || '').trim(),
            }));
          } catch { /* no active pane */ }
          break;
        }
        case 'extract.run': {
          const { default: extractor } = await import('../../core/citation/ReferenceExtractor');
          const itemIds: number[] = payload?.itemIds;
          const force: boolean = payload?.force;
          if (itemIds && itemIds.length > 0) {
            this.sendNotify('extract.progress', { status: 'running', total: itemIds.length, current: 0 });
            result = await extractor.extractAndRelate(itemIds, { force });
            this.sendNotify('extract.progress', { status: 'done' });
          }
          break;
        }
        case 'extract.removeRelated': {
          const { default: extractor } = await import('../../core/citation/ReferenceExtractor');
          const sourceId: number = payload?.sourceId;
          const targetId: number = payload?.targetId;
          if (sourceId && targetId) {
            result = await extractor.removeRelated(sourceId, targetId);
          }
          break;
        }
        case 'locale.getString': {
          result = resolveLocaleKey(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveLocaleKeys(EXTRACT_LOCALE_KEYS);
          break;
        }
        default:
          error = `Unknown extract method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  private sendResponse(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: error
            ? { success: false, error }
            : { success: true, data: result },
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.win = null;
    this.iframeWindow = null;
  }
}
