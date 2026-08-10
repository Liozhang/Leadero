<<<<<<< HEAD
/* eslint-disable no-undef */

/**
 * Most of this code is from Zotero team's official Make It Red example[1]
 * or the Zotero 7 documentation[2].
 * [1] https://github.com/zotero/make-it-red
 * [2] https://www.zotero.org/support/dev/zotero_7_for_developers
 */

var chromeHandle;

function install(data, reason) {}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  await Zotero.initializationPromise;

  // String 'rootURI' introduced in Zotero 7
  if (!rootURI) {
    rootURI = resourceURI.spec;
  }

=======
/* eslint-disable */
var chromeHandle;

function install(data, reason) {
}

async function startup({ id, version, resourceURI, rootURI }, reason) {
>>>>>>> feat/baseui-reui-tailwind-migration
  var aomStartup = Components.classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(Components.interfaces.amIAddonManagerStartup);
  var manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aomStartup.registerChrome(manifestURI, [
    ["content", "__addonRef__", rootURI + "content/"],
  ]);

<<<<<<< HEAD
  /**
   * Global variables for plugin code.
   * The `_globalThis` is the global root variable of the plugin sandbox environment
   * and all child variables assigned to it is globally accessible.
   * See `src/index.ts` for details.
   */
  const ctx = {
    rootURI,
  };
=======
  const ctx = { rootURI };
>>>>>>> feat/baseui-reui-tailwind-migration
  ctx._globalThis = ctx;

  Services.scriptloader.loadSubScript(
    `${rootURI}/content/scripts/__addonRef__.js`,
    ctx,
  );
<<<<<<< HEAD
  Zotero.__addonInstance__.hooks.onStartup();
}

async function onMainWindowLoad({ window }, reason) {
  Zotero.__addonInstance__?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, reason) {
  Zotero.__addonInstance__?.hooks.onMainWindowUnload(window);
}

function shutdown({ id, version, resourceURI, rootURI }, reason) {
=======
  await Zotero.__addonInstance__.hooks.onStartup();
}

async function onMainWindowLoad({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowUnload(window);
}

async function shutdown({ id, version, resourceURI, rootURI }, reason) {
>>>>>>> feat/baseui-reui-tailwind-migration
  if (reason === APP_SHUTDOWN) {
    return;
  }

<<<<<<< HEAD
  if (typeof Zotero === "undefined") {
    Zotero = Components.classes["@zotero.org/Zotero;1"].getService(
      Components.interfaces.nsISupports,
    ).wrappedJSObject;
  }
  Zotero.__addonInstance__?.hooks.onShutdown();

  Cc["@mozilla.org/intl/stringbundle;1"]
    .getService(Components.interfaces.nsIStringBundleService)
    .flushBundles();

  Cu.unload(`${rootURI}/content/scripts/__addonRef__.js`);
=======
  await Zotero.__addonInstance__?.hooks.onShutdown();
>>>>>>> feat/baseui-reui-tailwind-migration

  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }
}

<<<<<<< HEAD
function uninstall(data, reason) {}
=======
async function uninstall(data, reason) {
  // Ask the user whether to remove all Leadero data before cleanup. Runs in the
  // chrome context where Services.prompt and Zotero.DB are available.
  try {
    const title = "Leadero";
    const message = "Remove all Leadero data (database tables, files, and preferences)? Click Cancel to keep it.";
    const confirm = Services.prompt.confirm(null, title, message);
    if (!confirm) return;

    // 1. Drop all leadero_* tables (incl. FTS virtual table + triggers).
    try {
      const tables = await Zotero.DB.queryAsync(
        "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_%'"
      );
      for (const row of tables) {
        const name = row && row.name;
        if (name) {
          await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS ${name}`);
        }
      }
      // Explicitly drop FTS virtual table + sync triggers (some builds don't
      // surface virtual tables in the LIKE scan, and triggers must go too).
      await Zotero.DB.queryAsync("DROP TABLE IF EXISTS leadero_chat_messages_fts");
      await Zotero.DB.queryAsync("DROP TRIGGER IF EXISTS leadero_fts_ai");
      await Zotero.DB.queryAsync("DROP TRIGGER IF EXISTS leadero_fts_ad");
      await Zotero.DB.queryAsync("DROP TRIGGER IF EXISTS leadero_fts_au");
    } catch (e) {
      Zotero.logError("[Leadero] Uninstall: DB table cleanup failed: " + e);
    }

    // 2. Remove the Leadero data directory under Zotero's data dir.
    try {
      const dataDir = Zotero.DataDirectory && Zotero.DataDirectory.dir;
      if (dataDir) {
        const leaderoDir = PathUtils.join(dataDir, "leadero");
        try {
          await IOUtils.remove(leaderoDir, { recursive: true });
        } catch (e) {
          // Directory may not exist — not fatal.
        }
      }
    } catch (e) {
      Zotero.logError("[Leadero] Uninstall: data dir cleanup failed: " + e);
    }

    // 3. Clear all Leadero preferences under the plugin's pref branch.
    try {
      Services.prefs.deleteBranch("extensions.zotero.leadero");
    } catch (e) {
      Zotero.logError("[Leadero] Uninstall: prefs cleanup failed: " + e);
    }
  } catch (e) {
    Zotero.logError("[Leadero] Uninstall cleanup failed: " + e);
  }
}
>>>>>>> feat/baseui-reui-tailwind-migration
