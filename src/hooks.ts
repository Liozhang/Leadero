<<<<<<< HEAD
import {
  BasicExampleFactory,
  HelperExampleFactory,
  KeyExampleFactory,
  PromptExampleFactory,
  UIExampleFactory,
} from "./modules/examples";
import { getString, initLocale } from "./utils/locale";
import { registerPrefsScripts } from "./modules/preferenceScript";
import { createZToolkit } from "./utils/ztoolkit";

async function onStartup() {
  await Promise.all([
=======
import { initLocale } from "./utils/locale";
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
>>>>>>> feat/baseui-reui-tailwind-migration
    Zotero.initializationPromise,
    Zotero.unlockPromise,
    Zotero.uiReadyPromise,
  ]);

  initLocale();
<<<<<<< HEAD

  BasicExampleFactory.registerPrefs();

  BasicExampleFactory.registerNotifier();

  KeyExampleFactory.registerShortcuts();

  await UIExampleFactory.registerExtraColumn();

  await UIExampleFactory.registerExtraColumnWithCustomCell();

  UIExampleFactory.registerItemPaneCustomInfoRow();

  UIExampleFactory.registerItemPaneSection();

  UIExampleFactory.registerReaderItemPaneSection();

  await Promise.all(
    Zotero.getMainWindows().map((win) => onMainWindowLoad(win)),
  );
}

async function onMainWindowLoad(win: _ZoteroTypes.MainWindow): Promise<void> {
  // Create ztoolkit for every window
  addon.data.ztoolkit = createZToolkit();

  // @ts-ignore This is a moz feature
  win.MozXULElement.insertFTLIfNeeded(
    `${addon.data.config.addonRef}-mainWindow.ftl`,
  );

  const popupWin = new ztoolkit.ProgressWindow(addon.data.config.addonName, {
    closeOnClick: true,
    closeTime: -1,
  })
    .createLine({
      text: getString("startup-begin"),
      type: "default",
      progress: 0,
    })
    .show();

  await Zotero.Promise.delay(1000);
  popupWin.changeLine({
    progress: 30,
    text: `[30%] ${getString("startup-begin")}`,
  });

  UIExampleFactory.registerStyleSheet(win);

  UIExampleFactory.registerRightClickMenuItem();

  UIExampleFactory.registerRightClickMenuPopup(win);

  UIExampleFactory.registerWindowMenuWithSeparator();

  PromptExampleFactory.registerNormalCommandExample();

  PromptExampleFactory.registerAnonymousCommandExample(win);

  PromptExampleFactory.registerConditionalCommandExample();

  await Zotero.Promise.delay(1000);

  popupWin.changeLine({
    progress: 100,
    text: `[100%] ${getString("startup-finish")}`,
  });
  popupWin.startCloseTimer(5000);

  addon.hooks.onDialogEvents("dialogExample");
}

async function onMainWindowUnload(win: Window): Promise<void> {
  ztoolkit.unregisterAll();
  addon.data.dialog?.window?.close();
}

function onShutdown(): void {
  ztoolkit.unregisterAll();
  addon.data.dialog?.window?.close();
  // Remove addon object
  addon.data.alive = false;
  // @ts-ignore - Plugin instance is not typed
  delete Zotero[addon.data.config.addonInstance];
}

/**
 * This function is just an example of dispatcher for Notify events.
 * Any operations should be placed in a function to keep this funcion clear.
 */
async function onNotify(
  event: string,
  type: string,
  ids: Array<string | number>,
  extraData: { [key: string]: any },
) {
  // You can add your code to the corresponding notify type
  ztoolkit.log("notify", event, type, ids, extraData);
  if (
    event == "select" &&
    type == "tab" &&
    extraData[ids[0]].type == "reader"
  ) {
    BasicExampleFactory.exampleNotifierCallback();
  } else {
    return;
  }
}

/**
 * This function is just an example of dispatcher for Preference UI events.
 * Any operations should be placed in a function to keep this funcion clear.
 * @param type event type
 * @param data event data
 */
async function onPrefsEvent(type: string, data: { [key: string]: any }) {
  switch (type) {
    case "load":
      registerPrefsScripts(data.window);
      break;
    default:
      return;
  }
}

function onShortcuts(type: string) {
  switch (type) {
    case "larger":
      KeyExampleFactory.exampleShortcutLargerCallback();
      break;
    case "smaller":
      KeyExampleFactory.exampleShortcutSmallerCallback();
      break;
    default:
      break;
  }
}

function onDialogEvents(type: string) {
  switch (type) {
    case "dialogExample":
      HelperExampleFactory.dialogExample();
      break;
    case "clipboardExample":
      HelperExampleFactory.clipboardExample();
      break;
    case "filePickerExample":
      HelperExampleFactory.filePickerExample();
      break;
    case "progressWindowExample":
      HelperExampleFactory.progressWindowExample();
      break;
    case "vtableExample":
      HelperExampleFactory.vtableExample();
      break;
    default:
      break;
  }
}

// Add your hooks here. For element click, etc.
// Keep in mind hooks only do dispatch. Don't add code that does real jobs in hooks.
// Otherwise the code would be hard to read and maintain.

=======
  registerCaptchaHandlers();

  await servicesInit();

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
>>>>>>> feat/baseui-reui-tailwind-migration
export default {
  onStartup,
  onShutdown,
  onMainWindowLoad,
  onMainWindowUnload,
  onNotify,
  onPrefsEvent,
  onShortcuts,
<<<<<<< HEAD
  onDialogEvents,
=======
  prefsScripts: registerPrefsScripts,
>>>>>>> feat/baseui-reui-tailwind-migration
};
