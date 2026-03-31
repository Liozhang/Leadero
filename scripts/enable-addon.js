// Enable Zotero Claw addon - Run this in Zotero Browser Console
// Tools → Developer → Toolbox → Browser Console

(async () => {
  try {
    // Disable signature requirement
    Services.prefs.setBoolPref("xpinstall.signatures.required", false);

    // Disable auto-disable for foreign installs
    Services.prefs.setIntPref("extensions.autoDisableScopes", 0);

    // Enable the addon
    const addon = await Components.utils.import("resource://gre/modules/addons/AddonManager.jsm")
      .AddonManager.getAddonByID("zoteroclaw@claw.dev");

    if (addon) {
      await addon.enable();
      console.log("✅ Zotero Claw enabled successfully!");

      // Restart is required
      Services.startup.quit(Services.startup.eRestart | Services.startup.eAttemptQuit);
    } else {
      console.error("❌ Addon not found. Make sure it's installed correctly.");
    }
  } catch (e) {
    console.error("❌ Error enabling addon:", e);
  }
})();
