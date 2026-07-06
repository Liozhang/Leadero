/**
 * TrackingWindowBridge — Communication bridge for Item Tracker iframe.
 *
 * Handles tracking API + locale routing. Connects React UI to the new
 * Item Tracker backend (TrackedItem / ItemChangeEvent / ChangeTracker).
 *
 * Protocol:
 *   request:  { type: 'leadero-req', id, method, payload }
 *   response: { type: 'leadero-res', id, payload }
 *   notify:   { type: 'leadero-notify', event, payload }
 *
 * @module ui/tracking/TrackingWindowBridge
 */

import { buildLeaderoAPI } from '../../bridge/LeaderoAPI';
import { BaseWindowBridge } from '../../bridge/BaseWindowBridge';
import { resolveAllLocaleKeys } from '../../bridge/localeBatch';
import type { TrackedItem } from '../../core/tracking/types';

interface EnrichedTrackedItem {
  itemId: number;
  title: string;
  itemType: string;
  url: string;
  mode: 'active' | 'passive';
  frequency: string;
  lastChecked: number;
  changeCount: number;
  unreadCount: number;
  weeklyChange?: number;
}

async function getItemInfo(itemId: number): Promise<{
  title: string;
  itemType: string;
  url: string;
} | null> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return null;
    return {
      title: (item.getField?.('title') as string) || '',
      itemType: (item as any).itemType || '',
      url: (item.getField?.('url') as string) || '',
    };
  } catch {
    return null;
  }
}

async function enrichTrack(track: TrackedItem): Promise<EnrichedTrackedItem> {
  const store = await import('../../core/tracking/TrackingStore');
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [info, unread, weeklyChange] = await Promise.all([
    getItemInfo(track.itemId),
    store.countUnreadEvents(track.itemId),
    store.countEventsInTimeRange(track.itemId, sevenDaysAgo, Date.now()),
  ]);
  return {
    itemId: track.itemId,
    title: info?.title || '(missing)',
    itemType: info?.itemType || '(unknown)',
    url: info?.url || '',
    mode: track.monitoringMode,
    frequency: track.frequency,
    lastChecked: track.lastChecked,
    changeCount: track.changeCount,
    unreadCount: unread,
    weeklyChange,
  };
}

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
        // === Tracked items list ===
        case 'tracking.getTargets': {
          const { listAllTracks } = await import('../../core/tracking/TrackingStore');
          let tracks: TrackedItem[] = [];
          try {
            tracks = await Promise.race([
              listAllTracks(),
              new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error('DB query timed out')), 5000),
              ),
            ]);
          } catch {
            tracks = [];
          }
          result = await Promise.all(tracks.map(enrichTrack));
          break;
        }

        // === Untrack ===
        case 'tracking.removeTarget': {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) { error = 'removeTarget: missing itemId'; break; }
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          const ok = await ChangeTracker.untrackItem(itemId);
          result = { deleted: ok };
          if (!ok) error = 'removeTarget: track not found';
          break;
        }

        // === Toggle mode (UI sends enabled:bool → translate to mode) ===
        case 'tracking.toggleTarget': {
          const itemId = Number(payload?.id ?? payload?.itemId);
          if (!itemId) { error = 'toggleTarget: missing itemId'; break; }
          const mode = payload?.enabled === false ? 'passive' : 'active';
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          result = await ChangeTracker.toggleMode(itemId, mode);
          break;
        }

        // === Events list ===
        case 'tracking.getEvents': {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) { error = 'getEvents: missing itemId'; break; }
          const { listEvents, countEvents } = await import('../../core/tracking/TrackingStore');
          const pageSize = Math.max(1, payload?.pageSize ?? payload?.limit ?? 50);
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents({ itemId, limit: pageSize, offset }),
            countEvents(itemId),
          ]);
          result = { items: list, events: list, total };
          break;
        }

        // === All events (cross-target, for change log view) ===
        case 'tracking.getAllEvents': {
          const { listEvents, countEvents } = await import('../../core/tracking/TrackingStore');
          const pageSize = Math.max(1, payload?.pageSize ?? payload?.limit ?? 50);
          const page = Math.max(1, payload?.page ?? 1);
          const offset = (page - 1) * pageSize;
          const [list, total] = await Promise.all([
            listEvents({
              limit: pageSize,
              offset,
              ...(payload?.unreadOnly ? { unreadOnly: true } : {}),
            }),
            countEvents(),
          ]);
          result = { items: list, events: list, total };
          break;
        }

        // === Mark event read ===
        case 'tracking.markEventRead': {
          if (!payload?.eventId) { error = 'markEventRead: missing eventId'; break; }
          const { markEventRead } = await import('../../core/tracking/TrackingStore');
          await markEventRead(payload.eventId);
          result = { updated: true };
          break;
        }

        // === Unread count ===
        case 'tracking.getUnreadCount': {
          const itemId = Number(payload?.trackId ?? payload?.itemId);
          const { countUnreadEvents } = await import('../../core/tracking/TrackingStore');
          result = await countUnreadEvents(itemId || undefined);
          break;
        }

        // === Manual check ===
        case 'tracking.checkNow': {
          const itemId = Number(payload?.targetId ?? payload?.itemId);
          if (!itemId) { error = 'checkNow: missing itemId'; break; }
          const { ChangeTracker } = await import('../../core/tracking/ChangeTracker');
          // Respond immediately, fire-and-forget check
          result = { started: true };
          this.sendResponse(id, result, null, source);

          (async () => {
            try {
              await ChangeTracker.checkItem(itemId, { manual: true });
              this.sendNotifyToIframe('tracking.checkComplete', {
                itemId,
              });
            } catch (e: any) {
              this.sendNotifyToIframe('tracking.checkError', {
                itemId,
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
