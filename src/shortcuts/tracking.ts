import { ShortcutContext, ShortcutHandler } from "./types";
import { showProgressNotification } from "../core/tracking/NotificationHelper";
import { getString } from "../utils/locale";

export const trackingShortcuts: Record<string, ShortcutHandler> = {
  /**
   * Unified "track this item": paper citations (DOI) + authors (OpenAlex,
   * confidence-gated) + journal — via TrackFromItemService/trackableTypes.
   */
  trackItemUnified: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification(getString('tracker-shortcut-title'), getString('tracker-shortcut-select-one'));
      return;
    }
    const { trackFromItem } = await import("../core/tracking/TrackFromItemService");
    let summary: string;
    try {
      const res = await trackFromItem(ids[0]);
      const parts: string[] = [];
      if (res.added.length) {
        parts.push(getString('tracker-from-item-added', { args: { count: res.added.length } }));
      }
      if (res.skipped.length) {
        parts.push(getString('tracker-from-item-skipped', { args: { count: res.skipped.length } }));
      }
      summary = parts.length
        ? parts.join(' · ') + (res.added.length ? ` — ${res.added.map(a => a.name).slice(0, 3).join(', ')}` : '')
        : getString('tracker-from-item-nothing');
    } catch (e: any) {
      summary = e?.message || getString('tracker-shortcut-failed');
    }
    showProgressNotification(getString('tracker-shortcut-title'), summary);
  },

  trackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification(getString('tracker-shortcut-title'), getString('tracker-shortcut-select-one'));
      return;
    }
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const track = await ChangeTracker.trackItem({
      itemId: ids[0],
      mode: "active",
      frequency: "daily",
    });
    showProgressNotification(
      getString('tracker-shortcut-title'),
      track ? getString('tracker-shortcut-enabled') : getString('tracker-shortcut-failed'),
    );
  },

  untrackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification(getString('tracker-shortcut-title'), getString('tracker-shortcut-select-one-untrack'));
      return;
    }
    const confirmed = Services.prompt.confirm(
      null as any,
      getString('tracker-shortcut-title'),
      getString('tracker-shortcut-stop-prompt'),
    );
    if (!confirmed) return;

    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const removed = await ChangeTracker.untrackItem(ids[0]);
    showProgressNotification(
      getString('tracker-shortcut-title'),
      removed ? getString('tracker-shortcut-removed') : getString('tracker-shortcut-remove-failed'),
    );
  },

  checkItemNow: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification(getString('tracker-shortcut-title'), getString('tracker-shortcut-select-one-check'));
      return;
    }
    showProgressNotification(getString('tracker-shortcut-title'), getString('tracker-shortcut-checking'));
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const event = await ChangeTracker.checkItem(ids[0], { manual: true });
    showProgressNotification(
      getString('tracker-shortcut-title'),
      event ? getString('tracker-shortcut-change-detected') : getString('tracker-shortcut-no-changes'),
    );
  },
};
