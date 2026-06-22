/**
 * UsageWindowBridge — Communication bridge for Token Usage Dashboard iframe.
 *
 * Handles usage.getHeatmap, usage.getStats, usage.getReadingStats,
 * usage.getReadingHeatmap, locale requests.
 * Locale queries bypass buildLeaderoAPI for lighter overhead.
 *
 * @module ui/usage/UsageWindowBridge
 */

import { config } from '../../../package.json';
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';

/** All locale keys used by Token Usage Dashboard */
const USAGE_LOCALE_KEYS: string[] = [
  // Menu
  'tools-open-usage',
  // Header
  'usage-title', 'usage-desc',
  // Stats cards
  'usage-total-tokens', 'usage-today-tokens', 'usage-total-calls',
  'usage-input-tokens', 'usage-output-tokens', 'usage-cache-hit', 'usage-thinking',
  // Breakdown tabs & headers
  'usage-by-model', 'usage-by-feature', 'usage-by-soul',
  'usage-col-name', 'usage-col-calls', 'usage-col-input', 'usage-col-output',
  'usage-col-cache', 'usage-col-thinking', 'usage-col-total',
  // Empty state
  'usage-no-data', 'usage-no-data-desc',
  // Error & retry
  'usage-load-error', 'usage-retry',
  // Time range
  'usage-7d', 'usage-30d', 'usage-all',
  // Heatmap
  'usage-heatmap-title', 'usage-legend-less', 'usage-legend-more',
  // Day labels
  'usage-day-mon', 'usage-day-tue', 'usage-day-wed', 'usage-day-thu',
  'usage-day-fri', 'usage-day-sat', 'usage-day-sun',
  // Month labels
  'usage-month-jan', 'usage-month-feb', 'usage-month-mar', 'usage-month-apr',
  'usage-month-may', 'usage-month-jun', 'usage-month-jul', 'usage-month-aug',
  'usage-month-sep', 'usage-month-oct', 'usage-month-nov', 'usage-month-dec',
  // Formatted values
  'usage-tokens', 'usage-calls',
  // Color labels
  'usage-color-green', 'usage-color-blue', 'usage-color-purple', 'usage-color-orange', 'usage-color-red',
  // Feature labels
  'usage-feature-chat', 'usage-feature-agent', 'usage-feature-brain', 'usage-feature-embedding',
  'usage-feature-metadata', 'usage-feature-summary', 'usage-feature-profile',
  'usage-feature-research', 'usage-feature-vision',
  'usage-feature-translation', 'usage-feature-unknown',
  // Item / Collection tabs
  'usage-by-item', 'usage-by-collection', 'usage-empty-tab',
  // Reading Time tab
  'usage-tab-tokens', 'usage-tab-reading',
  'reading-total-time', 'reading-today-time', 'reading-total-sessions', 'reading-streak',
  'reading-by-item', 'reading-by-collection',
  'reading-heatmap-title', 'reading-minutes',
  'reading-no-data', 'reading-no-data-desc',
  'reading-load-error', 'reading-retry',
  'reading-time-hours', 'reading-time-minutes-only',
  'reading-empty-tab', 'reading-legend-less', 'reading-legend-more',
  // Tooltip labels
  'usage-tokens-label', 'usage-calls-label', 'reading-sessions-one', 'reading-sessions-other',
  // Profile tab
  'usage-tab-profile', 'profile-title', 'profile-btn-refresh', 'profile-btn-extracting',
  'profile-btn-clear', 'profile-btn-extract', 'profile-btn-cancel',
  'profile-section-summary', 'profile-section-dimensions', 'profile-section-facts',
  'profile-status-bar', 'profile-empty', 'profile-empty-desc', 'profile-empty-hint',
  'profile-extraction-failed', 'profile-extracted', 'profile-clear-confirm', 'profile-cleared', 'profile-clear-failed',
  'profile-phase-scanning', 'profile-phase-analyzing', 'profile-phase-generating',
  'profile-dim-research-domain', 'profile-dim-reading-style',
  'profile-dim-interaction-style', 'profile-dim-output-preference',
  'profile-dim-tool-preference', 'profile-dim-language-style',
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

export class UsageWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private store: any = null;
  private destroyed = false;
  private _profileAbortController: { aborted: boolean } | null = null;

  initialize(win: Window): void {
    this.win = win;
    (win as any).__usageBridge = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        this.handleRequest(data.method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        try { this.handleNotify(data.event, payload); }
        catch (e) { Zotero.debug('[Leadero] Usage bridge handleNotify error: ' + e); }
      }, 0);
    }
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
          result = resolveLocaleKeys(USAGE_LOCALE_KEYS);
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
          payload: replaceUndefined(error
            ? { success: false, error }
            : { success: true, data: result }),
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  private handleNotify(_event: string, _payload: any): void {
    // Fire-and-forget notifications from Usage Dashboard
  }

  destroy(): void {
    this.destroyed = true;
    if (this._profileAbortController) {
      this._profileAbortController.aborted = true;
      this._profileAbortController = null;
    }
    this.win = null;
    this.iframeWindow = null;
  }
}
