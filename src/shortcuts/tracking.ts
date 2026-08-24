import { ShortcutContext, ShortcutHandler } from "./types";
import { showDesktopNotification } from "../core/tracking/NotificationHelper";
import { getString } from "../utils/locale";

// 通知标题必须延迟求值：模块顶层 getString 会在 bootstrap IIFE 内、
// _globalThis.addon 赋值之前执行（esbuild 把 ESM 模块体排在入口主体前），
// `_getString` 首行就访问 addon.data —— 模块期求值即炸死整个 bundle，
// Zotero 报 "Error running bootstrap method 'startup' / _globalThis.addon
// is undefined"（fee740bc 引入，2026-08-24 定位）。locale 在 handler 触发
// 时必然已由 onStartup→initLocale 初始化，函数式取值天然安全。
function notificationTitle(): string {
  return getString("tracker-shortcut-title");
}

export const trackingShortcuts: Record<string, ShortcutHandler> = {
  /**
   * Unified "track this item": paper citations (DOI) + authors (OpenAlex,
   * confidence-gated) + journal — via TrackFromItemService/trackableTypes.
   */
  trackItemUnified: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showDesktopNotification(notificationTitle(), getString("tracker-shortcut-select-one"));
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
    showDesktopNotification(notificationTitle(), summary);
  },

  trackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showDesktopNotification(notificationTitle(), getString("tracker-shortcut-select-one"));
      return;
    }
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const track = await ChangeTracker.trackItem({
      itemId: ids[0],
      mode: "active",
      frequency: "daily",
    });
    showDesktopNotification(
      notificationTitle(),
      track ? getString("tracker-shortcut-enabled") : getString("tracker-shortcut-failed"),
    );
  },

  untrackItem: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showDesktopNotification(notificationTitle(), getString("tracker-shortcut-select-one-untrack"));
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
    showDesktopNotification(
      notificationTitle(),
      removed ? getString("tracker-shortcut-removed") : getString("tracker-shortcut-remove-failed"),
    );
  },

  checkItemNow: async (ctx: ShortcutContext) => {
    const ids = ctx.getSelectedItemIds();
    if (ids.length !== 1) {
      showDesktopNotification(notificationTitle(), getString("tracker-shortcut-select-one-check"));
      return;
    }
    showDesktopNotification(notificationTitle(), getString("tracker-shortcut-checking"));
    const { ChangeTracker } = await import("../core/tracking/ChangeTracker");
    const event = await ChangeTracker.checkItem(ids[0], { manual: true });
    showDesktopNotification(
      notificationTitle(),
      event ? getString("tracker-shortcut-change-detected") : getString("tracker-shortcut-no-changes"),
    );
  },
};
