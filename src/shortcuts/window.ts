import { ShortcutContext, ShortcutHandler } from "./types";
import brainWindowManager from "../ui/brain/BrainWindowManager";
import researchWindowManager from "../ui/research/ResearchWindowManager";
import usageWindowManager from "../ui/usage/UsageWindowManager";
import discoveryWindowManager from "../ui/discovery/DiscoveryWindowManager";
import trackingWindowManager from "../ui/tracking/TrackingWindowManager";
import semanticSearchWindowManager from "../ui/semantic/SemanticSearchWindowManager";
import literatureSearchWindowManager from "../ui/literature-search/LiteratureSearchWindowManager";
import CrossDomainWindowManager from '../ui/cross-domain/CrossDomainWindowManager';
import pipelineWindowManager from '../ui/pipeline/PipelineWindowManager';
import paperGraphWindowManager from '../ui/paperGraph/PaperGraphWindowManager';
import { hubWindowManager } from '../ui/hub/HubWindowManager';

export const windowShortcuts: Record<string, ShortcutHandler> = {
  openChat: async (_ctx: ShortcutContext) => {
    await _ctx.chatWindowManager.openChat();
  },

  openCrossDomainDiscovery: async (_ctx: ShortcutContext) => {
    await CrossDomainWindowManager.openCrossDomain();
  },

  semanticSearch: async (_ctx: ShortcutContext) => {
    await semanticSearchWindowManager.openSearch();
  },

  openSearchLiterature: async (_ctx: ShortcutContext) => {
    await literatureSearchWindowManager.openSearchLiterature();
  },

  openProfile: async (_ctx: ShortcutContext) => {
    await usageWindowManager.openUsage({ tab: 'profile' });
  },

  openBrainDashboard: async (_ctx: ShortcutContext) => {
    await brainWindowManager.openBrain();
  },

  openPaperGraph: async (_ctx: ShortcutContext) => {
    await paperGraphWindowManager.openPaperGraph();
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

  openTrackingDashboard: async (_ctx: ShortcutContext) => {
    await trackingWindowManager.openTracking();
  },

  openPipelineManager: async (_ctx: ShortcutContext) => {
    await pipelineWindowManager.openPipeline();
  },

  openHub: async (_ctx: ShortcutContext) => {
    await hubWindowManager.openHub();
  },
};
