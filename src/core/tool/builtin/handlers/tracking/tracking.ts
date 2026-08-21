/**
 * Item Tracker atomic tools.
 *
 * Five tools exposing Item Tracker CRUD + manual check to AI agents.
 * All handlers catch their own errors and return { success: false, error }.
 *
 * @module core/tool/builtin/handlers/tracking
 */

import type {
  TrackItemInput,
  ListTrackedItemsFilter,
  ListItemChangesFilter,
} from '../../../../tracking/types';

type ToolResult = { success: boolean; data?: any; error?: string };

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
  } catch (e) {
    Zotero.debug("[Leadero] tracking: " + e);
    return null;
  }
}

// ── IN-clause batching (≤999) ────────────────────────────────────────

const IN_BATCH_SIZE = 999;

async function batchedGetItemsInfo(itemIds: number[]) {
  const out = new Map<number, Awaited<ReturnType<typeof getItemInfo>>>();
  for (let i = 0; i < itemIds.length; i += IN_BATCH_SIZE) {
    const batch = itemIds.slice(i, i + IN_BATCH_SIZE);
    const results = await Promise.all(batch.map((id) => getItemInfo(id)));
    batch.forEach((id, idx) => out.set(id, results[idx]));
  }
  return out;
}

// ── Handlers ─────────────────────────────────────────────────────────

export const trackingHandlers = {
  async trackItem(args: TrackItemInput): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const info = await getItemInfo(args.itemId);
      if (!info) {
        return { success: false, error: `Item ${args.itemId} not found` };
      }
      if (!info.url) {
        return {
          success: false,
          error: 'Item has no URL to track',
        };
      }
      if (info.url.startsWith('file://')) {
        return {
          success: false,
          error: 'Cannot track local file URLs',
        };
      }

      const { ChangeTracker } = await import('../../../../tracking/ChangeTracker');
      const track = await ChangeTracker.trackItem({
        itemId: args.itemId,
        mode: args.mode,
        frequency: args.frequency,
      });
      if (!track) {
        return { success: false, error: 'Failed to track item' };
      }
      return {
        success: true,
        data: {
          itemId: track.itemId,
          mode: track.monitoringMode,
          schedule: track.schedule,
          frequency: track.frequency,
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to track item',
      };
    }
  },

  async untrackItem(args: { itemId: number }): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const { ChangeTracker } = await import('../../../../tracking/ChangeTracker');
      const removed = await ChangeTracker.untrackItem(args.itemId);
      return {
        success: true,
        data: { itemId: args.itemId, removed },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to untrack item',
      };
    }
  },

  async listTrackedItems(
    args: ListTrackedItemsFilter = {},
  ): Promise<ToolResult> {
    try {
      const Store = await import('../../../../tracking/TrackingStore');
      const tracks = await Store.listAllTracks();

      // Apply mode filter.
      let filtered = tracks;
      if (args.mode) {
        filtered = filtered.filter((t) => t.monitoringMode === args.mode);
      }

      // Apply unread filter.
      if (args.hasUnreadChanges) {
        const unreadMap = new Map<number, boolean>();
        const batchSize = 100;
        for (let i = 0; i < filtered.length; i += batchSize) {
          const batch = filtered.slice(i, i + batchSize);
          const counts = await Promise.all(
            batch.map((t) => Store.countUnreadEvents(t.itemId)),
          );
          batch.forEach((t, idx) => unreadMap.set(t.itemId, counts[idx] > 0));
        }
        filtered = filtered.filter((t) => unreadMap.get(t.itemId));
      }

      const cap = Math.min(args.limit ?? 50, 500);
      const limited = filtered.slice(0, cap);

      // Enrich with Zotero Item info (batched ≤999).
      const infos = await batchedGetItemsInfo(limited.map((t) => t.itemId));

      // Apply itemType filter after enrichment.
      const finalItems = args.itemType
        ? limited.filter((t) => infos.get(t.itemId)?.itemType === args.itemType)
        : limited;

      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const nowMs = Date.now();
      const items = await Promise.all(
        finalItems.map(async (t) => {
          const info = infos.get(t.itemId);
          const [unread, weeklyChange] = await Promise.all([
            Store.countUnreadEvents(t.itemId),
            Store.countEventsInTimeRange(t.itemId, sevenDaysAgo, nowMs),
          ]);
          return {
            itemId: t.itemId,
            title: info?.title || '(missing)',
            itemType: info?.itemType || '(unknown)',
            url: info?.url || '',
            mode: t.monitoringMode,
            frequency: t.frequency,
            lastChecked: t.lastChecked,
            changeCount: t.changeCount,
            unreadCount: unread,
            weeklyChange,
          };
        }),
      );

      return {
        success: true,
        data: { total: filtered.length, items },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to list tracked items',
      };
    }
  },

  async listItemChanges(
    args: ListItemChangesFilter = {},
  ): Promise<ToolResult> {
    try {
      const Store = await import('../../../../tracking/TrackingStore');
      const events = await Store.listEvents({
        itemId: args.itemId,
        changeType: args.changeType,
        unreadOnly: args.unreadOnly,
        limit: args.limit,
        offset: args.offset,
      });
      return {
        success: true,
        data: {
          total: events.length,
          events: events.map((e) => ({
            id: e.id,
            itemId: e.itemId,
            detectedAt: e.detectedAt,
            changeType: e.changeType,
            fieldChanges: e.fieldChanges,
            releaseTags: e.releaseTags,
            read: e.read,
          })),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to list changes',
      };
    }
  },

  async checkItemNow(args: { itemId: number }): Promise<ToolResult> {
    if (!args || typeof args.itemId !== 'number') {
      return { success: false, error: 'itemId (number) is required' };
    }
    try {
      const { ChangeTracker } = await import('../../../../tracking/ChangeTracker');
      const event = await ChangeTracker.checkItem(args.itemId, {
        manual: true,
      });
      return {
        success: true,
        data: {
          itemId: args.itemId,
          changed: !!event,
          changeType: event?.changeType,
          fieldChanges: event?.fieldChanges,
          releaseTags: event?.releaseTags,
          checkedAt: Date.now(),
        },
      };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'Failed to check item',
      };
    }
  },
};

export default trackingHandlers;
