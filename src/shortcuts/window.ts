import { ShortcutContext, ShortcutHandler } from "./types";
import brainWindowManager from "../ui/brain/BrainWindowManager";
import researchWindowManager from "../ui/research/ResearchWindowManager";
import usageWindowManager from "../ui/usage/UsageWindowManager";
import discoveryWindowManager from "../ui/discovery/DiscoveryWindowManager";
import workbenchWindowManager from "../ui/workbench/WorkbenchWindowManager";

export const windowShortcuts: Record<string, ShortcutHandler> = {
  openChat: async (_ctx: ShortcutContext) => {
    await _ctx.chatWindowManager.openChat();
  },

  // Open chat window and focus input for immediate query entry.
  semanticSearch: async (_ctx: ShortcutContext) => {
    const { default: SemanticSearchPanel } = await import('../ui/semantic/SemanticSearchPanel');
    SemanticSearchPanel.toggle();
  },

  openProfile: async (_ctx: ShortcutContext) => {
    await usageWindowManager.openUsage({ tab: 'profile' });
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

  openWorkbench: async (_ctx: ShortcutContext) => {
    await workbenchWindowManager.openWorkbench();
  },
};
