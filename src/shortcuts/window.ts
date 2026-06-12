import { ShortcutContext, ShortcutHandler } from "./types";
import { openHubPlaceholder } from "../modules/hubPlaceholder";
import brainWindowManager from "../ui/brain/BrainWindowManager";
import researchWindowManager from "../ui/research/ResearchWindowManager";
import usageWindowManager from "../ui/usage/UsageWindowManager";
import discoveryWindowManager from "../ui/discovery/DiscoveryWindowManager";

export const windowShortcuts: Record<string, ShortcutHandler> = {
  openChat: async (_ctx: ShortcutContext) => {
    await _ctx.chatWindowManager.openChat();
  },

  // TODO: not implemented — only opens chat window, no semantic search logic
  semanticSearch: async (ctx: ShortcutContext) => {
    await ctx.chatWindowManager.openChat();
    const chat = ctx.chatWindowManager.getActiveChat();
    if (chat) {
      const input = (chat as any).inputElement as HTMLTextAreaElement | null;
      if (input) input.focus();
    }
  },

  openProfile: async (_ctx: ShortcutContext) => {
    await usageWindowManager.openUsage({ tab: 'profile' });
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

  openCronManager: async (_ctx: ShortcutContext) => {
    const { openCronManagerDialog } = await import("../modules/cronManagerDialog");
    openCronManagerDialog();
  },

  openDiscoveryDashboard: async (_ctx: ShortcutContext) => {
    await discoveryWindowManager.openDiscovery();
  },
};
