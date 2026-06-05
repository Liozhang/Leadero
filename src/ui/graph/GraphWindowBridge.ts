/**
 * GraphWindowBridge — Communication bridge for Paper Graph Dashboard iframe.
 *
 * Handles graph.getCollections, graph.getCollectionItems, citation.resolve,
 * citation.buildGraph, citation.buildCollectionGraph, locale requests.
 *
 * @module ui/graph/GraphWindowBridge
 */

import { config } from '../../../package.json';
import relationManager, { RelationType } from '../../core/relations/RelationManager';
import doiIndex from '../../core/citation/DOIIndex';

/** All locale keys used by Paper Graph Dashboard */
const GRAPH_LOCALE_KEYS: string[] = [
  'tools-open-graph',
  'graph-dashboard-title',
  'graph-collection-mode',
  'graph-single-mode',
  'graph-select-collection',
  'graph-all-items',
  'graph-select-paper',
  'graph-build-graph',
  'graph-building',
  'graph-nodes-count',
  'graph-edges-count',
  'graph-no-selection',
  'graph-load-error',
  'graph-retry',
];

/** Batch-resolve locale keys via Fluent, avoiding buildLeaderoAPI overhead. */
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

export class GraphWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

  initialize(win: Window): void {
    this.win = win;
    // Set on the XUL parent window (not iframe). The iframe uses __bridge (set by index.tsx).
    (win as any).__graphBridge = this;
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
        case 'graph.getCollections': {
          const collections = (Zotero.Collections as any).getAll();
          result = collections.map((col: any) => ({
            id: col.id,
            name: col.name,
            numItems: col.getChildItems ? col.getChildItems().length : 0,
          }));
          break;
        }
        case 'graph.getCollectionItems': {
          const collectionId: number = payload?.collectionId;
          if (collectionId) {
            const col = Zotero.Collections.get(collectionId);
            if (col) {
              const items = col.getChildItems();
              result = items.map((item: Zotero.Item) => ({
                id: item.id,
                title: item.getField('title') || '',
                firstCreator: item.getField('firstCreator') || '',
                date: item.getField('date') || '',
                year: parseInt((item.getField('date') || '').slice(0, 4)) || 0,
                doi: (item.getField('DOI') || '').trim(),
              }));
            }
          }
          break;
        }
        case 'graph.getSelectedItemId': {
          try {
            const pane = Zotero.getActiveZoteroPane();
            const items = pane.getSelectedItems();
            if (items.length > 0) {
              result = items[0].id;
            }
          } catch { /* no active pane */ }
          break;
        }
        case 'graph.getItemInfo': {
          const itemId: number = payload?.itemId;
          if (itemId) {
            const item = await Zotero.Items.getAsync(itemId);
            if (item) {
              result = {
                id: item.id,
                title: item.getField('title') || '',
                firstCreator: item.getField('firstCreator') || '',
                date: item.getField('date') || '',
                year: parseInt((item.getField('date') || '').slice(0, 4)) || 0,
                doi: (item.getField('DOI') || '').trim(),
              };
            }
          }
          break;
        }
        case 'citation.resolve': {
          const { default: resolver } = await import('../../core/citation/CitationResolver');
          const itemId: number = payload?.itemId;
          const force: boolean = payload?.force;
          if (itemId) {
            this.sendNotify('citation.progress', { status: 'resolving', itemId });
            result = await resolver.resolveFromPDF(itemId, force);
          }
          break;
        }
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          const itemId: number = payload?.itemId;
          const depth: number = payload?.depth || 2;
          if (itemId) {
            this.sendNotify('graph.progress', { status: 'building', itemId });
            result = await builder.buildGraph(itemId, depth);
          }
          break;
        }
        case 'citation.buildCollectionGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          const itemIds: number[] = payload?.itemIds;
          const depth: number = payload?.depth || 2;
          if (itemIds && itemIds.length > 0) {
            this.sendNotify('graph.progress', { status: 'building', total: itemIds.length, current: 0 });
            result = await builder.buildCollectionGraph(itemIds, depth);
            this.sendNotify('graph.progress', { status: 'done' });
          }
          break;
        }
        case 'locale.getString': {
          result = resolveLocaleKey(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveLocaleKeys(GRAPH_LOCALE_KEYS);
          break;
        }
        default:
          error = `Unknown graph method: ${method}`;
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
