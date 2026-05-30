/**
 * UsageWindowBridge — Communication bridge for Token Usage Dashboard iframe.
 *
 * Handles usage.getHeatmap, usage.getStats, locale.getAll requests.
 *
 * @module ui/usage/UsageWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';

/** All locale keys used by Token Usage Dashboard */
const USAGE_LOCALE_KEYS: string[] = [
  // Menu
  'tools-open-usage',
  // Header
  'usage-title', 'usage-desc',
  // Stats cards
  'usage-total-tokens', 'usage-today-tokens', 'usage-est-cost', 'usage-total-calls',
  'usage-input-tokens', 'usage-output-tokens', 'usage-cache-hit', 'usage-thinking',
  // Breakdown tabs & headers
  'usage-by-model', 'usage-by-feature', 'usage-by-soul',
  'usage-col-name', 'usage-col-calls', 'usage-col-input', 'usage-col-output',
  'usage-col-cache', 'usage-col-thinking', 'usage-col-total', 'usage-col-cost',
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
  'usage-tokens', 'usage-calls', 'usage-cost', 'usage-est-suffix',
];

export class UsageWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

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
      setTimeout(() => {
        this.handleRequest(data.method, data.payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, e.message || String(e), source);
        });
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
          const { default: store } = await import('../../core/ai/TokenUsageStore');
          await store.initialize();
          result = await store.getHeatmapData();
          break;
        }
        case 'usage.getStats': {
          const { default: store } = await import('../../core/ai/TokenUsageStore');
          await store.initialize();
          result = await store.getStats(payload);
          break;
        }
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of USAGE_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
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
