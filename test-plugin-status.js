/**
 * Zotero Claw Plugin Status Test
 * Run this in Zotero Browser Console (Ctrl+Shift+J)
 */

(function() {
  console.log("=== Zotero Claw Plugin Status ===\n");

  // 1. Check if plugin object exists
  if (typeof Zotero === 'undefined') {
    console.error("ERROR: Zotero object not found!");
    return;
  }
  console.log("✓ Zotero object found");

  // 2. Check if ZoteroClaw exists
  if (!Zotero.ZoteroClaw) {
    console.error("✗ Zotero.ZoteroClaw NOT found!");
    console.log("\nPossible reasons:");
    console.log("1. Plugin not enabled in Add-ons");
    console.log("2. Plugin failed to load during startup");
    console.log("3. Auto-load file path is incorrect");
    console.log("\nAuto-load file location:");
    console.log("C:\\Users\\ZHHlo\\AppData\\Roaming\\Zotero\\Zotero\\Profiles\\lel4974k.default\\extensions\\zoteroclaw@claw.dev");
    console.log("\nCurrent auto-load file content:");
    try {
      const file = FileUtils.File("C:\\Users\\ZHHlo\\AppData\\Roaming\\Zotero\\Zotero\\Profiles\\lel4974k.default\\extensions\\zoteroclaw@claw.dev");
      const fis = FileUtils.FileIO.open(file);
      const content = fis.read();
      console.log(content);
    } catch (e) {
      console.log("Could not read file:", e.message);
    }
    return;
  }
  console.log("✓ Zotero.ZoteroClaw found");

  // 3. Check plugin data
  const claw = Zotero.ZoteroClaw;
  console.log("\n--- Plugin Data ---");
  console.log("Plugin ID:", claw.data?.config?.addonID);
  console.log("Plugin Name:", claw.data?.config?.addonName);
  console.log("Alive:", claw.data?.alive);
  console.log("Version:", claw.data?.version);

  // 4. Check hooks
  console.log("\n--- Hooks ---");
  console.log("hooks.onStartup:", typeof claw.hooks?.onStartup);
  console.log("hooks.onShutdown:", typeof claw.hooks?.onShutdown);

  // 5. Check core systems
  console.log("\n--- Core Systems ---");
  console.log("AgentEngine:", typeof AgentEngine);
  console.log("SoulManager:", typeof SoulManager);
  console.log("SkillManager:", typeof SkillManager);
  console.log("MemoryManager:", typeof MemoryManager);
  console.log("AIProviderRegistry:", typeof AIProviderRegistry);
  console.log("ChannelManager:", typeof ChannelManager);
  console.log("MCPServer:", typeof MCPServer);

  // 6. List Souls
  console.log("\n--- Souls ---");
  if (typeof SoulManager !== 'undefined') {
    const souls = SoulManager.listSouls();
    console.log("Loaded souls:", souls.length);
    souls.forEach(soul => {
      console.log("  -", soul.id, ":", soul.name);
    });
    console.log("Active soul:", SoulManager.getActiveSoulId());
  }

  // 7. List AI Providers
  console.log("\n--- AI Providers ---");
  if (typeof AIProviderRegistry !== 'undefined') {
    const providers = AIProviderRegistry.listProviders();
    console.log("Available providers:", providers.length);
    providers.forEach(p => {
      console.log("  -", p);
    });
  }

  // 8. Check preferences
  console.log("\n--- Preferences ---");
  try {
    const debugLog = Zotero.Prefs.get("extensions.zotero.zoteroclaw.advanced.debugLog", true);
    console.log("Debug Log:", debugLog ? "Enabled" : "Disabled");

    const provider = Zotero.Prefs.get("extensions.zotero.zoteroclaw.ai.provider", true);
    console.log("AI Provider:", provider || "Not set");

    const apiKey = Zotero.Prefs.get("extensions.zotero.zoteroclaw.ai.openai.apiKey", true);
    console.log("OpenAI API Key:", apiKey ? "Set (hidden)" : "Not set");
  } catch (e) {
    console.log("Error reading preferences:", e.message);
  }

  // 9. Check UI registration
  console.log("\n--- UI Registration ---");
  console.log("ItemPane sections registered:",
    Zotero.ItemPaneManager?.getAllSections?.()?.filter(s => s.paneID === "zoteroclaw-chat")?.length || 0);

  // 10. Try to test basic functionality
  console.log("\n--- Quick Functionality Test ---");
  if (typeof AgentEngine !== 'undefined') {
    console.log("AgentEngine.execute available: Yes");
    console.log("To test: AgentEngine.execute({message: 'Hello'})");
  }

  console.log("\n=== Status Check Complete ===");
})();
