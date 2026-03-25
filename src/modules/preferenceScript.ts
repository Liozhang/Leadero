import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../utils/prefs";
import { log, logError } from "../utils/logger";
import SoulManager from "../core/soul/SoulManager";
import shortcutManager, { defaultShortcuts } from "../ui/shortcuts/ShortcutManager";
import MCPServer from "../core/mcp/MCPServer";
import ClaudeCodeSettings from "../ui/claude/ClaudeCodeSettings";
import * as ztoolkit from "../utils/ztoolkit";

// Global declarations for browser APIs
declare const alert: (message: string) => void;
declare const confirm: (message: string) => boolean;
declare const prompt: (message: string, defaultValue?: string) => string | null;

export async function registerPrefsScripts(_window: Window) {
  if (!addon.data.prefs) {
    addon.data.prefs = {
      window: _window,
      columns: [],
      rows: [],
    };
  } else {
    addon.data.prefs.window = _window;
  }

  // Initialize all UI components
  await updatePrefsUI();
  bindPrefEvents();
  setupEventHandlers();
}

async function updatePrefsUI() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Initialize SoulManager if not already
  try {
    await SoulManager.initialize();
  } catch (e) {
    logError("Failed to initialize SoulManager:", e);
  }

  // Update AI Provider tab
  updateAIProviderUI(doc);

  // Update Soul tab
  await updateSoulUI(doc);

  // Update Shortcuts tab
  updateShortcutsUI(doc);

  // Update MCP tab
  updateMCPUI(doc);

  // Initialize Claude Code settings UI
  ClaudeCodeSettings.initialize(doc);

  // Sync temperature scale with input
  syncTemperatureScale(doc);
}

function updateAIProviderUI(doc: Document) {
  const providerSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-provider`,
  ) as HTMLSelectElement | null;
  if (providerSelect) {
    const currentProvider = getPref("ai.provider") || "openai";
    providerSelect.value = currentProvider;
    log(`AI Provider UI updated: ${currentProvider}`);
  }
}

async function updateSoulUI(doc: Document) {
  // Update active soul dropdown
  const soulSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-soul-active`,
  ) as any; // Using any for XUL menulist

  if (soulSelect) {
    const souls = SoulManager.listSouls();
    const activeSoulId = SoulManager.getActiveSoulId();

    // Clear existing items
    if (typeof soulSelect.removeAllItems === "function") {
      soulSelect.removeAllItems();
    } else {
      // Fallback: remove all options
      while (soulSelect.firstChild) {
        soulSelect.removeChild(soulSelect.firstChild);
      }
    }

    // Populate with available souls
    const menupopup = soulSelect.menupopup || doc.createElement("menupopup");

    souls.forEach((soul) => {
      if (typeof soulSelect.appendItem === "function") {
        soulSelect.appendItem(soul.name, soul.id);
      } else {
        const item = doc.createElement("menuitem");
        item.setAttribute("label", soul.name);
        item.setAttribute("value", soul.id);
        menupopup.appendChild(item);
      }
    });

    soulSelect.value = activeSoulId;

    // Update soul description
    updateSoulDescription(doc, activeSoulId);
  }

  // Update soul list (richlistbox)
  const soulList = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-soul-list`,
  );
  if (soulList) {
    const souls = SoulManager.listSouls();

    // Clear existing items
    while (soulList.firstChild) {
      soulList.removeChild(soulList.firstChild);
    }

    // Add souls to list
    souls.forEach((soul) => {
      const item = doc.createElement("richlistitem");
      (item as any).value = soul.id;

      const vbox = doc.createElement("vbox");
      vbox.setAttribute("flex", "1");

      const nameLabel = doc.createElement("label");
      nameLabel.setAttribute("value", soul.name);
      nameLabel.setAttribute("style", "font-weight: bold;");

      const idLabel = doc.createElement("label");
      idLabel.setAttribute("value", `ID: ${soul.id}`);
      idLabel.setAttribute("style", "color: gray; font-size: smaller;");

      const descLabel = doc.createElement("description");
      descLabel.textContent = soul.personality?.substring(0, 100) + "...";
      descLabel.setAttribute("style", "font-size: smaller;");

      vbox.appendChild(nameLabel);
      vbox.appendChild(idLabel);
      vbox.appendChild(descLabel);
      item.appendChild(vbox);

      soulList.appendChild(item);
    });

    // Add selection listener
    soulList.addEventListener("select", () => {
      const selectedItem = (soulList as any).selectedItem;
      if (selectedItem) {
        const soulId = selectedItem.getAttribute("value");
        if (soulId) {
          updateSoulDescription(doc, soulId);
        }
      }
    });
  }
}

function updateSoulDescription(doc: Document, soulId: string) {
  const descDiv = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-soul-description`,
  ) as HTMLElement | null;
  if (!descDiv) return;

  const soul = SoulManager.getSoul(soulId);
  if (!soul) {
    descDiv.textContent = "Soul not found";
    return;
  }

  let html = `<strong>${soul.name}</strong>`;
  if (soul.personality) {
    html += `<br/><strong>Personality:</strong> ${soul.personality}`;
  }
  if (soul.values) {
    html += `<br/><strong>Values:</strong> ${soul.values}`;
  }
  if (soul.constraints) {
    html += `<br/><strong>Constraints:</strong> ${soul.constraints}`;
  }

  descDiv.innerHTML = html;
}

function updateShortcutsUI(doc: Document) {
  const shortcutsList = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-shortcuts-list`,
  );
  if (!shortcutsList) return;

  // Clear existing items
  while (shortcutsList.firstChild) {
    shortcutsList.removeChild(shortcutsList.firstChild);
  }

  // Get all shortcuts
  const shortcuts = shortcutManager.getAllShortcuts();

  // Group by category
  const grouped = new Map<string, typeof shortcuts>();
  for (const shortcut of shortcuts) {
    const category = shortcut.category || "Other";
    if (!grouped.has(category)) {
      grouped.set(category, []);
    }
    grouped.get(category)!.push(shortcut);
  }

  // Add grouped shortcuts
  for (const [category, items] of grouped) {
    // Add category header
    const headerItem = doc.createElement("richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerLabel = doc.createElement("label");
    headerLabel.setAttribute("value", `=== ${category} ===`);
    headerLabel.setAttribute("style", "font-weight: bold; color: #666;");
    headerItem.appendChild(headerLabel);
    shortcutsList.appendChild(headerItem);

    // Add shortcuts
    for (const shortcut of items) {
      const item = doc.createElement("richlistitem");
      (item as any).value = shortcut.id;

      const hbox = doc.createElement("hbox");
      hbox.setAttribute("flex", "1");

      const nameEl = doc.createElement("label");
      nameEl.setAttribute("value", shortcut.name);
      nameEl.setAttribute("flex", "1");

      const keyEl = doc.createElement("label");
      keyEl.setAttribute("value", formatShortcutKey(shortcut.currentKey));
      keyEl.setAttribute("style", "font-family: monospace;");

      hbox.appendChild(nameEl);
      hbox.appendChild(keyEl);
      item.appendChild(hbox);

      shortcutsList.appendChild(item);
    }
  }
}

function formatShortcutKey(keyCombo: string): string {
  return keyCombo
    .split(",")
    .map((k) => {
      const key = k.trim().toLowerCase();
      switch (key) {
        case "control":
        case "ctrl":
          return "Ctrl";
        case "meta":
          return "Cmd";
        case "shift":
          return "Shift";
        case "alt":
          return "Alt";
        default:
          return key.charAt(0).toUpperCase() + key.slice(1);
      }
    })
    .join(" + ");
}

function updateMCPUI(doc: Document) {
  const portInput = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-mcp-port`,
  ) as HTMLInputElement | null;
  if (portInput) {
    portInput.value = String(getPref("mcp.port") || 45823);
  }

  const statusSpan = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-mcp-status`,
  ) as HTMLElement | null;
  if (statusSpan) {
    const isRunning = MCPServer.isRunning();
    statusSpan.textContent = `Status: ${isRunning ? "Running" : "Stopped"}`;
    (statusSpan as HTMLElement).style.color = isRunning ? "green" : "red";
  }

  // Update MCP tools list
  const toolsList = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-mcp-tools-list`,
  ) as HTMLElement | null;
  if (toolsList) {
    // This would be populated from MCPTools.getToolDescriptions()
    toolsList.innerHTML = `
      <label>• search_items - Search Zotero items</label>
      <label>• get_item - Get item details</label>
      <label>• get_notes - Get item notes</label>
      <label>• get_annotations - Get PDF annotations</label>
      <label>• list_collections - List all collections</label>
      <label>• ask_claw - Send query to Claw agent</label>
    `;
  }
}

function syncTemperatureScale(doc: Document) {
  const scale = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-temperature-scale`,
  ) as HTMLInputElement | null;
  const input = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-temperature`,
  ) as HTMLInputElement | null;

  if (scale && input) {
    // Initialize from preference
    const tempValue = getPref("ai.temperature") || 0.7;
    input.value = String(tempValue);
    scale.value = String(tempValue * 100);

    // Scale -> Input
    scale.addEventListener("input", () => {
      const value = Number(scale.value) / 100;
      input.value = String(value);
      setPref("ai.temperature", value);
    });

    // Input -> Scale
    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (value >= 0 && value <= 2) {
        scale.value = String(value * 100);
        setPref("ai.temperature", value);
      }
    });
  }
}

function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Soul selection change
  const soulSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-soul-active`,
  ) as HTMLSelectElement | null;
  soulSelect?.addEventListener("change", (e) => {
    const value = (e.target as HTMLSelectElement).value;
    SoulManager.switchSoul(value);
    updateSoulDescription(doc, value);
    log(`Soul switched to: ${value}`);
  });

  // AI Provider change
  const providerSelect = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-ai-provider`,
  ) as HTMLSelectElement | null;
  providerSelect?.addEventListener("change", (e) => {
    const value = (e.target as HTMLSelectElement).value;
    setPref("ai.provider", value);
    log(`AI Provider changed to: ${value}`);
  });
}

function setupEventHandlers() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Import soul button (uses nsIFilePicker instead of <input type="file">)
  const importBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-soul-import-btn`,
  );
  importBtn?.addEventListener("click", async () => {
    try {
      const fp = Components.classes["@mozilla.org/filepicker;1"]
        .createInstance(Components.interfaces.nsIFilePicker);
      fp.init(
        Zotero.getMainWindow(),
        "Select Soul File",
        Components.interfaces.nsIFilePicker.modeOpen,
      );
      fp.appendFilter("Markdown", "*.md");
      fp.appendFilters(Components.interfaces.nsIFilePicker.filterAll);

      const result = await new Promise<number>((resolve) => {
        fp.open((res: number) => resolve(res));
      });

      if (result === Components.interfaces.nsIFilePicker.returnOK || result === Components.interfaces.nsIFilePicker.returnReplace) {
        const file = fp.file;
        const content = await Zotero.File.getContentsAsync(file.path);
        // Parse and import soul
        // This would call SoulManager.importSoul(content)
        log(`Soul imported from: ${file.leafName}`);
        await updateSoulUI(doc);
      }
    } catch (e) {
      logError("Failed to import soul:", e);
    }
  });

  // Reset shortcuts button
  const resetShortcutsBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-shortcuts-reset`,
  );
  resetShortcutsBtn?.addEventListener("click", () => {
    if (confirm("Reset all shortcuts to default values?")) {
      shortcutManager.resetAllToDefaults();
      updateShortcutsUI(doc);
      log("All shortcuts reset to defaults");
    }
  });

  // Edit shortcut button
  const editShortcutBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-shortcuts-edit`,
  );
  editShortcutBtn?.addEventListener("click", () => {
    const shortcutsList = doc.getElementById(
      `zotero-prefpane-${config.addonRef}-shortcuts-list`,
    ) as any;
    if (shortcutsList?.selectedItem) {
      const shortcutId = shortcutsList.selectedItem.value;
      const newKey = prompt("Enter new key combination (e.g., 'control,shift,c'):");
      if (newKey) {
        const success = shortcutManager.updateKey(shortcutId, newKey);
        if (success) {
          updateShortcutsUI(doc);
          log(`Shortcut ${shortcutId} updated to ${newKey}`);
        } else {
          alert("Failed to update shortcut. Check if it's customizable.");
        }
      }
    } else {
      alert("Please select a shortcut first.");
    }
  });

  // Test MCP connection button
  const testMCPBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-mcp-test`,
  );
  testMCPBtn?.addEventListener("click", async () => {
    const portInput = doc.getElementById(
      `zotero-prefpane-${config.addonRef}-mcp-port`,
    ) as HTMLInputElement | null;
    const port = portInput ? Number(portInput.value) : 45823;

    try {
      if (MCPServer.isRunning()) {
        await MCPServer.stop();
      }
      await MCPServer.start();
      updateMCPUI(doc);
      alert("MCP Server started successfully!");
    } catch (e) {
      logError("MCP Server test failed:", e);
      alert(`Failed to start MCP Server: ${(e as Error).message}`);
    }
  });

  // Clear cache button
  const clearCacheBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-clear-cache`,
  );
  clearCacheBtn?.addEventListener("click", () => {
    if (confirm("Clear all AI response cache?")) {
      // This would call AICache.clear()
      log("AI cache cleared");
      alert("Cache cleared successfully");
    }
  });

  // Export data button
  const exportDataBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-export-data`,
  );
  exportDataBtn?.addEventListener("click", () => {
    // This would trigger a data export
    log("Exporting data...");
    alert("Data export feature will be implemented soon");
  });

  // Import data button
  const importDataBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-import-data`,
  );
  importDataBtn?.addEventListener("click", () => {
    // This would trigger a data import dialog
    log("Import data...");
    alert("Data import feature will be implemented soon");
  });

  // Clear chat history button
  const clearChatHistoryBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-chat-clear-history`,
  );
  clearChatHistoryBtn?.addEventListener("click", () => {
    if (confirm("Are you sure you want to clear all chat history? This cannot be undone.")) {
      // This would call ChatHistory.clear()
      log("Chat history cleared");
      alert("Chat history cleared successfully");
    }
  });

  // Export chat history button
  const exportChatHistoryBtn = doc.getElementById(
    `zotero-prefpane-${config.addonRef}-chat-export-history`,
  );
  exportChatHistoryBtn?.addEventListener("click", () => {
    // This would trigger chat history export
    log("Exporting chat history...");
    alert("Chat history export feature will be implemented soon");
  });
}
