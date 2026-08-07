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

  openSidebarTest: async (_ctx: ShortcutContext) => {
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;
    const existing = wm.getMostRecentWindow('leadero:sidebar-test');
    if (existing && !existing.closed) { existing.focus(); return; }
    mainWindow.openDialog(
      'chrome://leadero/content/sidebar-test/sidebar-test-window.xhtml',
      'leadero-sidebar-test-window',
      'chrome,resizable,centerscreen,dialog=false,width=1280,height=860',
    );
  },
};
