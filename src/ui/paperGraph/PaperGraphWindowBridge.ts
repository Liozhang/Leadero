/**
 * PaperGraphWindowBridge — Communication bridge for Paper Graph standalone window.
 *
 * Minimal bridge: only citation.buildGraph + locale routes.
 * Pattern matches BrainWindowBridge.
 */

import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class PaperGraphWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'pgBridge');
  }

  protected async handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void> {
    let result: any = null;
    let error: string | null = null;

    try {
      switch (method) {
        case 'citation.buildGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildGraph(payload?.itemId, payload?.depth ?? 2);
          break;
        }
        case 'citation.buildCollectionGraph': {
          const { default: builder } = await import('../../core/citation/CitationGraphBuilder');
          result = await builder.buildCollectionGraph(payload?.itemIds, payload?.depth ?? 2);
          break;
        }
        case 'locale.getString': {
          const { buildLeaderoAPI } = await import('../../bridge/LeaderoAPI');
          result = buildLeaderoAPI().locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        default:
          error = `Unknown paper-graph method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }
}
