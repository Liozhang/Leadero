import { initLocale } from "./utils/locale";
import { resolveAllLocaleKeys } from "./bridge/localeBatch";
import { config } from "../package.json";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { registerCaptchaHandlers } from "./core/metadata/CaptchaRegistration";
import appStateManager from "./core/state/AppStateManager";
import progressWindowManager from "./core/progress/ProgressWindowManager";
import AIProviderRegistry from "./core/ai/AIProviderRegistry";
import ConfigManager from "./utils/config/ConfigManager";

import { servicesInit } from "./hooks/servicesInit";
import { onMainWindowLoad, onMainWindowUnload } from "./hooks/windowLifecycle";
import { onShutdown } from "./hooks/shutdownSequence";
import { onPrefsEvent } from "./hooks/prefsEventHandler";
import { handleShortcut } from "./shortcuts";

async function onStartup() {
  await Promise.allSettled([
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();
  registerCaptchaHandlers();

  // One-time pref migration: pdfParser.mineru.* → pdfParser.opendataloader.*
  // Runs before servicesInit so all services read the new keys.
  const OLD_ODL_KEYS = [
    "pdfParser.mineru.enabled",
    "pdfParser.mineru.tableEnable",
    "pdfParser.mineru.returnImages",
    "pdfParser.mineru.timeout",
    "pdfParser.mineru.autoWatch",
    "pdfParser.mineru.useStructTree",
  ] as const;

  const NEW_ODL_KEYS = [
    "pdfParser.opendataloader.enabled",
    "pdfParser.opendataloader.tableEnable",
    "pdfParser.opendataloader.returnImages",
    "pdfParser.opendataloader.timeout",
    "pdfParser.opendataloader.autoWatch",
    "pdfParser.opendataloader.useStructTree",
  ] as const;

  let odlMigrationDone = false;
  for (let i = 0; i < OLD_ODL_KEYS.length; i++) {
    const oldKey = OLD_ODL_KEYS[i];
    const newKey = NEW_ODL_KEYS[i];
    const oldVal = Zotero.Prefs.get(`${config.prefsPrefix}.${oldKey}`, true);
    if (oldVal !== undefined) {
      Zotero.Prefs.set(`${config.prefsPrefix}.${newKey}`, oldVal, true);
      Zotero.Prefs.clear(`${config.prefsPrefix}.${oldKey}`, true);
      odlMigrationDone = true;
    }
  }
  if (odlMigrationDone) {
    Zotero.debug("[Leadero] Migrated pdfParser.mineru.* prefs to pdfParser.opendataloader.*");
  }

  await servicesInit();

  // 预热 locale cache snapshot：所有子窗口（chat/brain/research/tracking/etc.）
  // 的 bridge 调用 resolveAllLocaleKeys 时直接读 snapshot，避免每次重新加载 FTL
  // + 解析 2290 个 key（这是 dashboard 打开慢 + key 裸露的性能根因）。
  // 同步操作放在 servicesInit 之后，避免阻塞关键服务启动。
  //
  // 通过 Zotero.Leadero 写入（而非 _globalThis.addon）以保证与 localeBatch.ts
  // 的 fast path 读取路径完全一致 —— bridge 跨 realm 调用时只能从 Zotero
  // 全局可靠拿到 addon 实例。
  //
  // TODO: cacheSnapshot 在启动时构建一次，用户切换 Zotero 语言后需重启 Zotero
  // 才生效。如 Zotero 暴露 locale 变更事件，可在此刷新 snapshot。
  try {
    const addonInstance = (Zotero as any)[config.addonInstance];
    const localeData = addonInstance?.data?.locale;
    if (localeData) {
      localeData.cacheSnapshot = resolveAllLocaleKeys();
    } else {
      Zotero.debug(`[Leadero] locale cache snapshot preload skipped: locale data not initialized`);
    }
  } catch (e) {
    Zotero.debug(`[Leadero] locale cache snapshot preload failed: ${e}`);
  }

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
  await handleShortcut(type);
}

// Export hooks object for addon
export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
  prefsScripts: registerPrefsScripts,
};
