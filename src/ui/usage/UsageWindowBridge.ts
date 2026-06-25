/**
 * UsageWindowBridge — Communication bridge for Token Usage Dashboard iframe.
 *
 * Handles usage.getHeatmap, usage.getStats, usage.getReadingStats,
 * usage.getReadingHeatmap, locale requests.
 * Locale queries are resolved directly via Fluent for lighter overhead.
 *
 * @module ui/usage/UsageWindowBridge
 */

import { config } from '../../../package.json';
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

/** Resolve a single locale key via Fluent. */
function resolveLocaleKey(key: string, args?: Record<string, unknown>): string {
  const loc = addon.data.locale?.current;
  if (!loc) return key;
  const [msg] = loc.formatMessagesSync([{ id: `${config.addonRef}-${key}`, args }]);
  return msg?.value || key;
}

export class UsageWindowBridge extends BaseWindowBridge {
  private store: any = null;
  private _profileAbortController: { aborted: boolean } | null = null;

  initialize(win: Window): void {
    super.initialize(win, 'usageBridge');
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
        case 'usage.getHeatmap': {
          if (!this.store) {
            const { default: store } = await import('../../core/ai/TokenUsageStore');
            await store.initialize();
            this.store = store;
          }
          result = await this.store.getHeatmapData();
          break;
        }
        case 'usage.getStats': {
          if (!this.store) {
            const { default: store } = await import('../../core/ai/TokenUsageStore');
            await store.initialize();
            this.store = store;
          }
          result = await this.store.getStats(payload);
          break;
        }
        case 'usage.getItemNames': {
          const ids: number[] = payload?.ids || [];
          const names: Record<number, string> = {};
          for (const id of ids) {
            try {
              const item = await Zotero.Items.getAsync(id);
              if (item) names[id] = item.getField('title') || `#${id}`;
            } catch { names[id] = `#${id}`; }
          }
          result = names;
          break;
        }
        case 'usage.getCollectionNames': {
          const cids: number[] = payload?.ids || [];
          const cnames: Record<number, string> = {};
          for (const cid of cids) {
            try {
              const col = Zotero.Collections.get(cid);
              if (col) cnames[cid] = col.name || `#${cid}`;
            } catch { cnames[cid] = `#${cid}`; }
          }
          result = cnames;
          break;
        }
        case 'usage.getReadingStats': {
          const { default: readingTimeStore } = await import('../../core/reading/ReadingTimeStore');
          const filter: any = {};
          if (payload?.from) filter.from = payload.from;
          if (payload?.to) filter.to = payload.to;
          result = await readingTimeStore.getStats(filter);
          break;
        }
        case 'usage.getReadingHeatmap': {
          const { default: readingTimeStore } = await import('../../core/reading/ReadingTimeStore');
          result = await readingTimeStore.getHeatmapData();
          break;
        }
        case 'locale.getString': {
          result = resolveLocaleKey(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          result = resolveAllLocaleKeys();
          break;
        }
        case 'profile.getModel': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          result = await ProfileManager.getModel();
          break;
        }
        case 'profile.extract': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          // Simple abort signal (AbortController may not exist in XUL context)
          this._profileAbortController = { aborted: false };
          const signal = this._profileAbortController;
          const onProgress = (phase: string) => {
            if (this.destroyed || !this.iframeWindow) return;
            try {
              this.iframeWindow.postMessage({ type: 'leadero-profile-progress', phase }, '*');
            } catch { /* window closed */ }
          };
          try {
            result = await ProfileManager.buildFromAllSessions(signal as any, onProgress);
          } catch (e: any) {
            this._profileAbortController = null;
            if (e.name === 'AbortError') {
              result = { aborted: true };
            } else {
              throw e;
            }
          }
          this._profileAbortController = null;
          break;
        }
        case 'profile.abort': {
          if (this._profileAbortController) {
            this._profileAbortController.aborted = true;
            this._profileAbortController = null;
          }
          result = { aborted: true };
          break;
        }
        case 'profile.clear': {
          const { default: ProfileManager } = await import('../../core/memory/ProfileManager');
          await ProfileManager.clearProfile();
          result = { cleared: true };
          break;
        }
        default:
          error = `Unknown usage method: ${method}`;
      }
    } catch (e: any) {
      error = e.message || String(e);
    }

    this.sendResponse(id, result, error, source);
  }

  destroy(): void {
    if (this._profileAbortController) {
      this._profileAbortController.aborted = true;
      this._profileAbortController = null;
    }
    super.destroy();
  }
}
