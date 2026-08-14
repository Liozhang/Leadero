import chatWindowManager from "../ui/chat/ChatWindowManager";
import shortcutManager from "../ui/shortcuts/ShortcutManager";
import mcpClient from "../core/mcp/MCPClient";
import cronScheduler from "../core/cron/CronScheduler";
import hookManager from "../core/hooks/HookManager";
import AgentSessionManager from "../core/agent/AgentSessionManager";
import agentRouter from "../core/routing/AgentRouter";
import readerStateManager from "../core/reader/ReaderState";
import progressWindowManager from "../core/progress/ProgressWindowManager";
import AICache from "../core/cache/AICache";
import itemMetricsTracker from "../core/metrics/ItemMetricsTracker";
import AutoAnalyzer from "../core/AutoAnalyzer";
import AutoActions from "../core/AutoActions";
import ReaderIntegration from "../ui/ReaderIntegration";
import { unregisterNotifierObserver } from "../modules/basic";
import { unregisterItemDeleteObserver } from "../core/tracking/ItemDeleteObserver";
import { unregisterMenus } from "../modules/menuManager";
import { unregisterStyleSheet } from "../modules/ui";

async function onShutdown(): Promise<void> {
  // MCP server FIRST: reject new external requests, settle in-flight tool
  // calls (bounded 2s), close the listening socket. Tools may delegate to
  // AgentEngine, so this must precede AgentEngine.destroy() below.
  try {
    const { default: mcpServer } = await import("../core/mcp/MCPServer");
    await mcpServer.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] MCPServer shutdown error: " + e);
  }

  // Close all chat windows
  // H-14: these four cleanups were the only unprotected calls in the whole
  // sequence — one throw here would skip cronScheduler.destroy(),
  // agentEngine.destroy(), notifier unregistration and `alive = false`,
  // leaving zombies behind on disable/enable cycles.
  try {
    chatWindowManager.closeAll();
  } catch (e) {
    Zotero.debug("[Leadero] chatWindowManager.closeAll error: " + e);
  }
  try {
    shortcutManager.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] shortcutManager.destroy error: " + e);
  }

  // Disconnect MCP servers
  try {
    await mcpClient.disconnectAll();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Disconnect SSH daemon
  try {
    const { default: remoteExecManager } =
      await import("../core/remote/RemoteExecManager");
    await remoteExecManager.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] RemoteExecutor shutdown error: " + e);
  }

  // Flush token usage buffer to database
  try {
    const tokenUsageStore = (await import("../core/ai/TokenUsageStore"))
      .default;
    await tokenUsageStore.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] TokenUsageStore shutdown error: " + e);
  }

  // Flush reading time buffer and destroy tracker
  try {
    const readingTimeStore = (await import("../core/reading/ReadingTimeStore"))
      .default;
    await readingTimeStore.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeStore shutdown error: " + e);
  }
  try {
    const readingTimeTracker = (
      await import("../core/reading/ReadingTimeTracker")
    ).default;
    readingTimeTracker.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker shutdown error: " + e);
  }

  // Destroy P0 utility singletons (if initialized)
  try {
    const backupManager = (await import("../core/sync/WebDAVBackupManager"))
      .default;
    if (backupManager && typeof backupManager.destroy === "function") {
      backupManager.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] BackupManager shutdown error: " + e);
  }

  try {
    const { ClipboardManager } = await import("../core/utils/ClipboardManager");
    const cm = ClipboardManager.getInstance();
    if (cm && typeof cm.destroy === "function") {
      cm.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    const { MathRenderer } = await import("../core/utils/MathRenderer");
    const mr = MathRenderer.getInstance();
    if (mr && typeof mr.destroy === "function") {
      mr.destroy();
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    const { default: DiscoveryCronManager } =
      await import("../core/discovery/DiscoveryCronManager");
    DiscoveryCronManager.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Stop the unified TrackingScheduler tick loop (prevent zombie intervals on
  // disable/enable, which does not restart the Zotero process).
  try {
    const { default: trackingScheduler } =
      await import("../core/tracking/TrackingScheduler");
    trackingScheduler.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] TrackingScheduler destroy error: " + e);
  }

  // F3: Roll back any 'mining' domains and 'running' MiningRuns so the next
  // startup doesn't see stale state. (servicesInit also does this on the way
  // in — this is the shutdown-side mirror for graceful close.)
  try {
    const { default: domainEntityStore } =
      await import("../core/discovery/DomainEntityStore");

    // 1. Find domains currently 'mining' and revert to 'active'.
    const miningDomains = await domainEntityStore.listDomains();
    const stuckDomains = miningDomains.filter(
      (d: any) => d.status === "mining",
    );
    for (const d of stuckDomains) {
      try {
        await domainEntityStore.updateDomainStatus(d.id, "active");
      } catch (e) {
        Zotero.debug(
          `[Leadero] Shutdown: failed to reset domain ${d.id}: ${e}`,
        );
      }
    }
    if (stuckDomains.length > 0) {
      Zotero.debug(
        `[Leadero] Shutdown: reset ${stuckDomains.length} mining domain(s) to 'active'.`,
      );
    }

    // 2. Close any 'running' MiningRuns as 'failed'.
    //    Iterate per stuck domain to reuse the store API; a global UPDATE is
    //    also fine but we keep the data layer as the single SQL surface.
    for (const d of stuckDomains) {
      try {
        const runs = await domainEntityStore.getMiningRuns(d.id);
        for (const run of runs) {
          if (run.status === "running") {
            await domainEntityStore.completeMiningRun(run.id, {
              error: "shutdown",
            });
          }
        }
      } catch (e) {
        Zotero.debug(
          `[Leadero] Shutdown: close mining runs for ${d.id} failed: ${e}`,
        );
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown mining cleanup error: " + e);
  }

  try {
    cronScheduler.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    hookManager.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    AgentSessionManager.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Abort any in-flight agent execution + clear pending approval/continuation
  // timers (zombie timers survive disable/enable since the process keeps running).
  try {
    const { default: agentEngine } = await import("../core/agent/AgentEngine");
    agentEngine.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] AgentEngine shutdown error: " + e);
  }

  // L-17: detach the AnchorProbeJudge global agent:turn-end subscription.
  // disable/enable keeps the process alive, so a live listener would fire on
  // later sessions' turns against a torn-down probe registry.
  try {
    const { anchorProbeJudge } = await import("../core/probe/AnchorProbeJudge");
    anchorProbeJudge.detach();
  } catch (e) {
    Zotero.debug("[Leadero] AnchorProbeJudge detach error: " + e);
  }

  try {
    agentRouter.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    readerStateManager.cleanup();
  } catch (e) {
    Zotero.debug("[Leadero] readerStateManager.cleanup error: " + e);
  }
  try {
    progressWindowManager.closeAll();
  } catch (e) {
    Zotero.debug("[Leadero] progressWindowManager.closeAll error: " + e);
  }

  try {
    AICache.stopPeriodicSave?.();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Destroy item metrics tracker
  try {
    itemMetricsTracker.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Cancel pending auto-analyses
  try {
    AutoAnalyzer.cancelAll();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }
  try {
    AutoActions.cancelAll();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Remove Plugins observer to prevent zombie callback
  try {
    unregisterNotifierObserver();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }
  try {
    unregisterItemDeleteObserver();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Destroy BrainTriggers (unregister notifier observer + cancel timers)
  try {
    const { default: brainTriggers } =
      await import("../core/brain/BrainTriggers");
    brainTriggers.destroy();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    for (const win of Zotero.getMainWindows()) {
      unregisterMenus(win);
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  try {
    ReaderIntegration.unregisterAll();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Revoke Reader context-menu listeners (disable/enable does NOT restart the
  // Zotero process, so without these each re-enable accumulates zombie entries).
  try {
    const { unregisterReaderContextMenu } =
      await import("../modules/readerContextMenu");
    unregisterReaderContextMenu();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }
  try {
    const { unregisterSplitViewMenu, unregisterOpenDataLoaderMenu } =
      await import("../core/pdf/splitview/splitViewFactory");
    unregisterSplitViewMenu();
    unregisterOpenDataLoaderMenu();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Remove stylesheets from all windows
  try {
    for (const win of Zotero.getMainWindows()) {
      unregisterStyleSheet(win);
    }
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  // Destroy in-memory planStore cleanup timer to prevent zombie intervals
  // on disable/enable cycles (the process stays alive, so intervals survive
  // unless explicitly cleared).
  try {
    const { destroyCleanupTimer } =
      await import("../core/data/utils/planStore");
    destroyCleanupTimer();
  } catch (e) {
    Zotero.debug("[Leadero] Shutdown cleanup error: " + e);
  }

  _globalThis.addon.data.alive = false;
  // @ts-expect-error - Plugin instance is not typed
  delete Zotero[_globalThis.addon.data.config.addonInstance];
}

export { onShutdown };
