import { ShortcutContext, ShortcutHandler } from "./types";
import { showProgressNotification } from "../core/tracking/NotificationHelper";

export const trackingShortcuts: Record<string, ShortcutHandler> = {
  trackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification("Item Tracker", "Select exactly one item to track");
      return;
    }
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const track = await ChangeTracker.trackItem({
      itemId: ids[0],
      mode: "active",
      frequency: "daily",
    });
    showProgressNotification(
      "Item Tracker",
      track ? "Tracking enabled (daily)" : "Failed to track item",
    );
  },

  untrackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification("Item Tracker", "Select exactly one item to untrack");
      return;
    }
    const confirmed = Services.prompt.confirm(
      null as any,
      "Item Tracker",
      "Stop tracking changes for this item?",
    );
    if (!confirmed) return;

    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const removed = await ChangeTracker.untrackItem(ids[0]);
    showProgressNotification(
      "Item Tracker",
      removed ? "Tracking removed" : "Failed to remove tracking",
    );
  },

  checkItemNow: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showProgressNotification("Item Tracker", "Select exactly one item to check");
      return;
    }
    showProgressNotification("Item Tracker", "Checking for changes...");
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const event = await ChangeTracker.checkItem(ids[0], { manual: true });
    showProgressNotification(
      "Item Tracker",
      event ? "Change detected" : "No changes detected",
    );
  },
};
