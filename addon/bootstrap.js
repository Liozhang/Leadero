/* eslint-disable */
var chromeHandle;

function install(data, reason) {
}

async function startup({ id, version, resourceURI, rootURI }, reason) {
  var aomStartup = Components.classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(Components.interfaces.amIAddonManagerStartup);
  var manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aomStartup.registerChrome(manifestURI, [
    ["content", "__addonRef__", rootURI + "content/"],
  ]);

  const ctx = { rootURI };
  ctx._globalThis = ctx;

  Services.scriptloader.loadSubScript(
    `${rootURI}/content/scripts/__addonRef__.js`,
    ctx,
  );
  await Zotero.__addonInstance__.hooks.onStartup();
}

async function onMainWindowLoad({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowLoad(window);
}

async function onMainWindowUnload({ window }, reason) {
  await Zotero.__addonInstance__?.hooks.onMainWindowUnload(window);
}

async function shutdown({ id, version, resourceURI, rootURI }, reason) {
  if (reason === APP_SHUTDOWN) {
    return;
  }

  await Zotero.__addonInstance__?.hooks.onShutdown();

  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }
}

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
