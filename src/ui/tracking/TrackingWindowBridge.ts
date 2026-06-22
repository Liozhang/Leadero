/**
 * TrackingWindowBridge — Communication bridge for Page Monitor iframe.
 *
 * Follows DiscoveryWindowBridge pattern. Handles tracking API + locale routing.
 * Protocol:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }   (payload wraps { success, data/error })
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/tracking/TrackingWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { restoreUndefined, replaceUndefined } from '../../bridge/PostMessageBridge';

/** All locale keys used by Page Monitor Dashboard React UI */
const TRACKING_LOCALE_KEYS: string[] = [
  // Navigation / header
  'tracking-title', 'tracking-empty-title', 'tracking-empty-desc',
  'tracking-refresh', 'tracking-loading',
  // TargetList
  'tracking-create-first', 'tracking-targets-title', 'tracking-no-targets',
  'tracking-status-active', 'tracking-status-paused', 'tracking-status-error',
  'tracking-status-checking',
  // Card labels
  'tracking-last-checked', 'tracking-never-checked', 'tracking-changes-count',
  'tracking-url-label', 'tracking-frequency-label',
  'tracking-pause', 'tracking-resume', 'tracking-check-now',
  'tracking-delete-target', 'tracking-delete-target-confirm',
  'tracking-delete-target-error',
  // AddTargetForm
  'tracking-add-title', 'tracking-add-btn', 'tracking-cancel', 'tracking-back',
  'tracking-creating', 'tracking-create-error',
  'tracking-url', 'tracking-url-placeholder', 'tracking-url-required',
  'tracking-name', 'tracking-name-placeholder',
  'tracking-frequency', 'tracking-frequency-manual', 'tracking-frequency-hourly',
  'tracking-frequency-daily', 'tracking-frequency-weekly',
  'tracking-frequency-manual-hint', 'tracking-frequency-hourly-hint',
  'tracking-frequency-daily-hint', 'tracking-frequency-weekly-hint',
  // TargetDetail
  'tracking-detail-title', 'tracking-overview', 'tracking-changes',
  'tracking-pause-target', 'tracking-resume-target',
  'tracking-url-open', 'tracking-target-error',
  // ChangeTimeline
  'tracking-no-changes', 'tracking-recent-changes', 'tracking-load-more',
  'tracking-change-severity-major', 'tracking-change-severity-minor',
  'tracking-change-severity-trivial',
  'tracking-change-added', 'tracking-change-removed',
  'tracking-mark-read', 'tracking-marked-read',
  // Notification banner
  'tracking-unread-changes', 'tracking-view-all',
  // Shared UI components
  'error-boundary-message', 'error-boundary-retry',
  'markdown-loading',
  // Time formatting (used by formatTimeAgo)
  'time-just-now', 'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
];

/** Frequency string → cron expression (same pattern as MiningConfigModal). */
const FREQ_TO_CRON: Record<string, string> = {
  hourly: '0 * * * *',
  daily: '0 9 * * *',
  weekly: '0 9 * * 1',
};

export class TrackingWindowBridge {
  private win: Window | null = null;
  private iframeWindow: Window | null = null;
  private destroyed = false;

  initialize(win: Window): void {
    this.win = win;
    // Set on the XUL parent window (not iframe). The iframe uses __bridge (set by index.tsx).
    (win as any).__trackingBridge = this;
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
        catch (e) { Zotero.debug('[Leadero] Tracking bridge handleNotify error: ' + e); }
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
        // === Target CRUD ===
        case 'tracking.getTargets': {
          const { listTargets } = await import('../../core/tracking/TrackingStore');
          try {
            result = await Promise.race([
              listTargets(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('DB query timed out')), 5000),
              ),
            ]);
          } catch {
            result = [];
          }
          break;
        }
        case 'tracking.addTarget': {
          if (!payload?.url) { error = 'addTarget: missing url'; break; }
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          result = await ChangeTracker.addTarget({
            url: payload.url,
            name: payload?.name,
            frequency: payload?.frequency ?? 'daily',
            selector: payload?.selector,
          });
          break;
        }
        case 'tracking.removeTarget': {
          if (!payload?.id) { error = 'removeTarget: missing id'; break; }
          const { ChangeTracker: CT1 } = await import('../../core/tracking/ChangeTracker');
          const ok = await CT1.removeTarget(payload.id);
          result = { deleted: ok };
          if (!ok) error = 'removeTarget: target not found';
          break;
        }
        case 'tracking.toggleTarget': {
          if (!payload?.id) { error = 'toggleTarget: missing id'; break; }
          const { ChangeTracker: CT2 } = await import('../../core/tracking/ChangeTracker');
          const enabled = payload?.enabled ?? false;
          result = await CT2.toggleTarget(payload.id, enabled);
          break;
        }

        // === Events ===
        case 'tracking.getEvents': {
          if (!payload?.targetId) { error = 'getEvents: missing targetId'; break; }
          const { listEvents, countEvents } = await import('../../core/tracking/TrackingStore');
          const pageSize = Math.max(1, payload?.pageSize ?? payload?.limit ?? 50);
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents(payload.targetId, pageSize, offset),
            countEvents(payload.targetId),
          ]);
          result = { items: list, total };
          break;
        }
        case 'tracking.markEventRead': {
          if (!payload?.eventId) { error = 'markEventRead: missing eventId'; break; }
          const { markEventRead } = await import('../../core/tracking/TrackingStore');
          await markEventRead(payload.eventId);
          result = { updated: true };
          break;
        }
        case 'tracking.getUnreadCount': {
          const { getUnreadCount } = await import('../../core/tracking/TrackingStore');
          result = await getUnreadCount(payload?.trackId);
          break;
        }

        // === Manual check ===
        case 'tracking.checkNow': {
          if (!payload?.targetId) { error = 'checkNow: missing targetId'; break; }
          const { ChangeTracker: CT3 } = await import('../../core/tracking/ChangeTracker');
          // Respond immediately, fire-and-forget check
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              await CT3.checkTarget(payload.targetId);
              this.sendNotifyToIframe('tracking.checkComplete', {
                targetId: payload.targetId,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('tracking.checkError', {
                targetId: payload.targetId,
                error: e?.message ?? String(e),
              });
            }
          })();

          return; // Skip unified sendResponse
        }

        // === i18n ===
        case 'locale.getString': {
          const api = buildLeaderoAPI();
          result = api.locale.getString(payload?.key, payload?.args);
          break;
        }
        case 'locale.getAll': {
          const api2 = buildLeaderoAPI();
          const localeMap: Record<string, string> = {};
          for (const key of TRACKING_LOCALE_KEYS) {
            try { localeMap[key] = api2.locale.getString(key); }
            catch { localeMap[key] = key; }
          }
          result = localeMap;
          break;
        }

        default:
          error = `Unknown tracking method: ${method}`;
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
    // Fire-and-forget notifications from Page Monitor Dashboard
  }

  /**
   * Push a notification to the Tracking iframe via postMessage.
   */
  sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    try {
      const target = this.iframeWindow;
      if (!target || (target as any).closed) return;
      target.postMessage(
        { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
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
