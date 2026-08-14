import { initLocale } from "./utils/locale";
import { config } from "../package.json";
import { registerCaptchaHandlers } from "./core/metadata/CaptchaRegistration";
import appStateManager from "./core/state/AppStateManager";
import progressWindowManager from "./core/progress/ProgressWindowManager";
import AIProviderRegistry from "./core/ai/AIProviderRegistry";
import ConfigManager from "./utils/config/ConfigManager";

import { servicesInit } from "./hooks/servicesInit";
import { onMainWindowLoad, onMainWindowUnload } from "./hooks/windowLifecycle";
import { onShutdown } from "./hooks/shutdownSequence";
import { handleShortcut } from "./shortcuts";

async function onStartup() {
  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();
  registerCaptchaHandlers();

  // L-21: addon.data.initialized was a write-only flag — dead state. Reuse it
  // as a re-entrancy latch: some hosts fire onStartup more than once per
  // process (e.g. main-window reload), and re-running servicesInit would
  // double-register observers and duplicate singleton setup. UI hooks below
  // still run so window state stays consistent.
  if (_globalThis.addon.data.initialized) {
    Zotero.debug("[Leadero] services already initialized, skipping onStartup re-init");
  } else {
    await servicesInit();
  }

  // Locale cache snapshot is now built LAZILY on first child-window use
  // (resolveAllLocaleKeys writes back to cacheSnapshot on its first cache miss).
  // The eager synchronous preload of 2290 keys was removed to keep startup off
  // the main thread; the first dashboard open pays the one-time parse cost
  // instead of every Zotero launch.

  await Promise.allSettled(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );

  // Only mark initialized if critical systems (DB, sessions, souls) succeeded
  if (!appStateManager.isCriticalReady()) {
    const failed = appStateManager.getFailedServices();
    Zotero.debug(`[Leadero] Startup completed with critical init failures: ${failed.join(", ")} — initialized = false`);
    try {
      const pwId = progressWindowManager.create({ title: "Leadero" });
      progressWindowManager.addLines(pwId, [
        { type: "error", text: `Critical services failed: ${failed.join(", ")}` },
        { type: "default", text: "Plugin functionality may be limited. Please restart Zotero." },
      ]);
    } catch (_) { /* progressWindow may not be available during early startup */ }
  } else {
    _globalThis.addon.data.initialized = true;
    const failedNonCritical = appStateManager.getFailedServices();
    if (failedNonCritical.length > 0) {
      Zotero.debug(`[Leadero] Non-critical services failed: ${failedNonCritical.join(", ")}`);
    }
  }

  // Expose singletons via addon.api for cross-module access (avoid circular imports)
  (_globalThis as any).addon.api.configManager = ConfigManager;
  (_globalThis as any).addon.api.aiProviderRegistry = AIProviderRegistry;
}

async function onNotify(
  _event: string,
  _type: string,
  _ids: Array<string | number>,
  _extraData: { [key: string]: any },
) {
}

async function onShortcuts(type: string) {
  try {
    await handleShortcut(type);
  } catch (e: any) {
    Zotero.debug(`[Leadero] Shortcut error [${type}]: ${e}`);
  }
}

// Export hooks object for addon
export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onShortcuts,
};
