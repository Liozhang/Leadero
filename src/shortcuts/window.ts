import { ShortcutContext, ShortcutHandler } from "./types";
import { openHubPlaceholder } from "../modules/hubPlaceholder";
import brainWindowManager from "../ui/brain/BrainWindowManager";
import researchWindowManager from "../ui/research/ResearchWindowManager";
import usageWindowManager from "../ui/usage/UsageWindowManager";
import graphWindowManager from "../ui/graph/GraphWindowManager";
import extractWindowManager from "../ui/extract/ExtractWindowManager";
import discoveryWindowManager from "../ui/discovery/DiscoveryWindowManager";

export const windowShortcuts: Record<string, ShortcutHandler> = {
  openChat: async (_ctx: ShortcutContext) => {
    await _ctx.chatWindowManager.openChat();
  },

  semanticSearch: async (ctx: ShortcutContext) => {
    await ctx.chatWindowManager.openChat();
    const chat = ctx.chatWindowManager.getActiveChat();
    if (chat) {
      const input = (chat as any).inputElement as HTMLTextAreaElement | null;
      if (input) input.focus();
    }
  },

  openProfile: async (_ctx: ShortcutContext) => {
    const wm = Components.classes["@mozilla.org/appshell/window-mediator;1"]
      .getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow("navigator:browser");
    if (mainWindow) {
      const profileWin = mainWindow.open(
        "chrome://leadero/content/profile/profileWindow.html",
        "leadero-profile-window",
        "chrome=yes,centerscreen,resizable,width=900,height=600",
      );
      if (profileWin) {
        profileWin.addEventListener("load", async () => {
          try {
          const { ProfileWindow } = await import("../ui/profile/ProfileWindow");
          const pw = new ProfileWindow(profileWin);
          await pw.initialize();
          // Inject Zotero theme CSS variables for dark mode support
          try {
            const mainCS = mainWindow.getComputedStyle(mainWindow.document.documentElement);
            const root = profileWin.document.querySelector('.profile-root') as HTMLElement | null;
            if (root) {
              const vars = [
                '--fill-primary', '--fill-secondary', '--fill-tertiary',
                '--fill-quarternary', '--fill-quinary', '--fill-senary',
                '--material-sidepane', '--accent-blue', '--accent-red', '--accent-green',
              ];
              for (const v of vars) {
                const val = mainCS.getPropertyValue(v).trim();
                if (val) root.style.setProperty(v, val);
              }
              root.classList.add('theme-injected');
            }
          } catch { /* cross-origin fallback */ }
          } catch (e) {
            Zotero.debug("[Leadero] Profile window init error: " + e);
          }
        }, { once: true });
      }
    }
  },

  openHub: async (_ctx: ShortcutContext) => {
    openHubPlaceholder();
  },

  openBrainDashboard: async (_ctx: ShortcutContext) => {
    await brainWindowManager.openBrain();
  },

  openResearchDashboard: async (_ctx: ShortcutContext) => {
    await researchWindowManager.openResearch();
  },

  openTokenUsage: async (_ctx: ShortcutContext) => {
    await usageWindowManager.openUsage();
  },

  openGraphDashboard: async (_ctx: ShortcutContext) => {
    await graphWindowManager.openGraph();
  },

  extractReferences: async (_ctx: ShortcutContext) => {
    await extractWindowManager.openExtract();
  },

  openCronManager: async (_ctx: ShortcutContext) => {
    const { openCronManagerDialog } = await import("../modules/cronManagerDialog");
    openCronManagerDialog();
  },

  openDiscoveryDashboard: async (_ctx: ShortcutContext) => {
    await discoveryWindowManager.openDiscovery();
  },
};
