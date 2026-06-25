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
import { BaseWindowBridge, restoreUndefined } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';

export class TrackingWindowBridge extends BaseWindowBridge {
  initialize(win: Window): void {
    super.initialize(win, 'trackingBridge');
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
          result = resolveAllLocaleKeys();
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
}
