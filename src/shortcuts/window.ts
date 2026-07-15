import { ShortcutContext, ShortcutHandler } from "./types";
import { hubWindowManager } from '../ui/hub/HubWindowManager';

export const windowShortcuts: Record<string, ShortcutHandler> = {
  openChat: async (_ctx: ShortcutContext) => {
    await _ctx.chatWindowManager.openChat();
  },

  openCronManager: async (_ctx: ShortcutContext) => {
    const { openCronManagerDialog } = await import("../modules/cronManagerDialog");
    openCronManagerDialog();
  },

  openHub: async (_ctx: ShortcutContext) => {
    await hubWindowManager.openHub();
  },
};
