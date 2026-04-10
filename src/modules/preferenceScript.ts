import { config } from "../../package.json";
import { getString } from "../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../utils/prefs";

import SoulManager from "../core/soul/SoulManager";
import SkillManager from "../core/skill/SkillManager";
import promptTemplateManager from "../core/prompt/PromptTemplateManager";
import { writeClipboard } from "../core/utils/ClipboardManager";
import { parseSoulMarkdown, soulFromParsed } from "../core/soul/SoulParser";
import shortcutManager from "../ui/shortcuts/ShortcutManager";
import ConfigManager from "../utils/config/ConfigManager";
// import MCPServer from "../core/mcp/MCPServer";

// Global declarations for browser APIs
declare const alert: (message: string) => void;

const PREFIX = `zotero-prefpane-${config.addonRef}`;

// Local logger functions for preferences window context
// The preferences window has isolated JavaScript context, so we need local definitions
function log(...args: any[]) {
  Zotero.debug(`[ZoteroClaw Prefs] ${args.map(String).join(" ")}`);
}
function logError(...args: any[]) {
  Zotero.debug(`[ZoteroClaw Prefs ERROR] ${args.map(String).join(" ")}`, 1);
}

function safeJsonParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

// Provider configuration mapping
const PROVIDER_CONFIGS: Record<string, { hasApiKey: boolean; defaultBaseUrl: string }> = {
  openai: { hasApiKey: true, defaultBaseUrl: "https://api.openai.com/v1" },
  claude: { hasApiKey: true, defaultBaseUrl: "https://api.anthropic.com" },
  zhipu: { hasApiKey: true, defaultBaseUrl: "https://open.bigmodel.cn/api/paas/v4" },
  deepseek: { hasApiKey: true, defaultBaseUrl: "https://api.deepseek.com" },
  moonshot: { hasApiKey: true, defaultBaseUrl: "https://api.moonshot.cn/v1" },
  qwen: { hasApiKey: true, defaultBaseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  groq: { hasApiKey: true, defaultBaseUrl: "https://api.groq.com/openai/v1" },
  together: { hasApiKey: true, defaultBaseUrl: "https://api.together.xyz/v1" },
  gemini: { hasApiKey: true, defaultBaseUrl: "https://generativelanguage.googleapis.com" },
  local: { hasApiKey: false, defaultBaseUrl: "http://localhost:11434" },
  glmcoding: { hasApiKey: true, defaultBaseUrl: "https://open.bigmodel.cn/api/coding/paas/v4" },
};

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

  await updatePrefsUI();
  bindPrefEvents();
  bindButtonEvents();

  const doc = addon.data.prefs?.window.document;
  if (doc) {
    initCollapsiblePanels(doc);
    bindListFilters(doc);
  }
}

async function updatePrefsUI() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Initialize SoulManager if not already
  try {
    await SoulManager.initialize();
  } catch (e) {
  }

  updateAIProviderUI(doc);
  await updateSoulUI(doc);
  updateShortcutsUI(doc);
  // updateMCPUI(doc);
  updateSkillsList(doc);
  updatePromptsList(doc);
  syncTemperatureScale(doc);
  injectFeatureAssignmentUI(doc);
}

// ==================== AI Provider ====================

function updateAIProviderUI(doc: Document) {
  const providerSelect = doc.getElementById(
    `${PREFIX}-ai-provider`,
  ) as any; // XUL menulist

  if (providerSelect) {
    const currentProvider = getPref("ai.provider") || "openai";
    providerSelect.value = currentProvider;
    switchProviderSettings(currentProvider, doc);
  }
}

function switchProviderSettings(providerId: string, doc: Document) {
  const providerConfig = PROVIDER_CONFIGS[providerId];
  if (!providerConfig) return;

  const apiKeyInput = doc.getElementById(`${PREFIX}-ai-apikey`) as HTMLInputElement | null;
  const modelInput = doc.getElementById(`${PREFIX}-ai-model`) as HTMLInputElement | null;
  const modelAgentInput = doc.getElementById(`${PREFIX}-ai-model-agent`) as HTMLInputElement | null;
  const baseUrlInput = doc.getElementById(`${PREFIX}-ai-baseurl`) as HTMLInputElement | null;

  // Show/hide API Key row based on provider
  if (apiKeyInput) {
    const container = apiKeyInput.parentElement;
    container?.setAttribute("hidden", String(!providerConfig.hasApiKey));
    apiKeyInput.value = (getPrefDynamic(`ai.${providerId}.apiKey`) as string) || "";
  }

  if (modelInput) {
    modelInput.value = (getPrefDynamic(`ai.${providerId}.model`) as string) || "";
  }

  if (modelAgentInput) {
    modelAgentInput.value = (getPrefDynamic(`ai.${providerId}.modelAgent`) as string) || "";
  }

  if (baseUrlInput) {
    baseUrlInput.value = (getPrefDynamic(`ai.${providerId}.baseUrl`) as string) || providerConfig.defaultBaseUrl;
  }
}

function saveProviderField(providerId: string, field: string, value: string) {
  setPrefDynamic(`ai.${providerId}.${field}`, value);
}

// ==================== Soul ====================

async function updateSoulUI(doc: Document) {
  const soulSelect = doc.getElementById(`${PREFIX}-soul-active`) as any;

  if (soulSelect) {
    const souls = SoulManager.listSouls();
    const activeSoulId = SoulManager.getActiveSoulId();

    if (typeof soulSelect.removeAllItems === "function") {
      soulSelect.removeAllItems();
    } else {
      while (soulSelect.firstChild) {
        soulSelect.removeChild(soulSelect.firstChild);
      }
    }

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
    updateSoulDescription(doc, activeSoulId);
  }

  // Update soul list (richlistbox)
  const soulList = doc.getElementById(`${PREFIX}-soul-list`);
  if (soulList) {
    const souls = SoulManager.listSouls();

    while (soulList.firstChild) {
      soulList.removeChild(soulList.firstChild);
    }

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
  const descDiv = doc.getElementById(`${PREFIX}-soul-description`) as HTMLElement | null;
  if (!descDiv) return;

  const soul = SoulManager.getSoul(soulId);
  if (!soul) {
    descDiv.textContent = getString("prefs-soul-not-found");
    return;
  }

  let html = `<span class="soul-name">${soul.name}</span>`;
  if (soul.personality) {
    html += `<span class="soul-label">${getString("soul-personality")}:</span> ${soul.personality}`;
  }
  if (soul.values) {
    html += `<span class="soul-label">${getString("soul-values")}:</span> ${soul.values}`;
  }
  if (soul.constraints) {
    html += `<span class="soul-label">${getString("soul-constraints")}:</span> ${soul.constraints}`;
  }

  descDiv.textContent = "";
  const parser = new doc.defaultView!.DOMParser();
  const parsed = parser.parseFromString(`<div>${html}</div>`, "text/html");
  const source = parsed.body.firstChild as HTMLElement;
  if (source) {
    const children = Array.from(source.childNodes);
    for (const child of children) {
      descDiv.appendChild(doc.importNode(child, true));
    }
  }

  // Update system prompt textarea
  const promptTextarea = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement | null;
  const promptHint = doc.getElementById(`${PREFIX}-soul-prompt-hint`) as HTMLElement | null;
  if (promptTextarea) {
    promptTextarea.value = soul.systemPrompt || "";
    promptTextarea.readOnly = !!soul.isPreset;
  }
  if (promptHint) {
    promptHint.style.display = soul.isPreset ? "" : "none";
  }
}

// ==================== Skills ====================

function updateSkillsList(doc: Document) {
  const skillsList = doc.getElementById(`${PREFIX}-skills-list`);
  if (!skillsList) return;

  while (skillsList.firstChild) {
    skillsList.removeChild(skillsList.firstChild);
  }

  const skills = SkillManager.listSkills();
  if (skills.length === 0) {
    const emptyItem = doc.createElement("richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyLabel = doc.createElement("label");
    emptyLabel.setAttribute("value", getString("prefs-no-skills-loaded"));
    emptyItem.appendChild(emptyLabel);
    skillsList.appendChild(emptyItem);
    return;
  }

  // Migrate renamed skill IDs in skills.disabled preference
  const rawDisabled = (getPref("skills.disabled") as string) || "[]";
  const skillIdMapping: Record<string, string> = {
    "search-items": "search-library",
    "smart-summary": "summarize-paper",
    "smart-recommend": "recommend-papers",
    "list-items-without-pdf": "list-missing-pdfs",
    "sort-by-relevance": "sort-items-by-relevance",
  };
  const preMigrate = safeJsonParse<string[]>(rawDisabled, []);
  const migrated = preMigrate.map((id: string) => skillIdMapping[id] || id);
  if (migrated.some((id, i) => id !== preMigrate[i])) {
    setPref("skills.disabled", JSON.stringify(migrated));
  }

  const disabledSkills: string[] = migrated;

  const grouped = new Map<string, typeof skills>();
  for (const skill of skills) {
    const cat = skill.category || "other";
    if (!grouped.has(cat)) {
      grouped.set(cat, []);
    }
    grouped.get(cat)!.push(skill);
  }

  for (const [category, items] of grouped) {
    const headerItem = doc.createElement("richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerLabel = doc.createElement("label");
    headerLabel.setAttribute("value", `=== ${category} ===`);
    headerLabel.setAttribute("style", "font-weight: bold; color: #666;");
    headerItem.appendChild(headerLabel);
    skillsList.appendChild(headerItem);

    for (const skill of items) {
      const item = doc.createElement("richlistitem");
      (item as any).value = skill.id;

      const hbox = doc.createElement("hbox");
      hbox.setAttribute("flex", "1");
      hbox.setAttribute("align", "center");

      const checkbox = doc.createElement("checkbox");
      checkbox.setAttribute("checked", String(!disabledSkills.includes(skill.id)));
      checkbox.addEventListener("command", () => {
        toggleSkill(skill.id, (checkbox as any).checked);
      });

      const nameEl = doc.createElement("label");
      nameEl.setAttribute("value", skill.name);
      nameEl.setAttribute("flex", "1");

      const typeTag = doc.createElement("label");
      if (skill.isPreset) {
        typeTag.setAttribute("value", getString("prefs-skill-tag-preset"));
        typeTag.setAttribute("style", "color: #2196f3; font-size: smaller; margin-right: 6px;");
      } else {
        typeTag.setAttribute("value", getString("prefs-skill-tag-builtin"));
        typeTag.setAttribute("style", "color: gray; font-size: smaller; margin-right: 6px;");
      }

      hbox.appendChild(checkbox);
      hbox.appendChild(nameEl);
      hbox.appendChild(typeTag);
      item.appendChild(hbox);
      skillsList.appendChild(item);
    }
  }
}

function toggleSkill(skillId: string, enabled: boolean) {
  const disabled: string[] = safeJsonParse<string[]>((getPref("skills.disabled") as string) || "[]", []);
  if (enabled) {
    const idx = disabled.indexOf(skillId);
    if (idx >= 0) disabled.splice(idx, 1);
  } else {
    if (!disabled.includes(skillId)) disabled.push(skillId);
  }
  setPref("skills.disabled", JSON.stringify(disabled));
}

// ==================== Prompt Templates ====================

function updatePromptsList(doc: Document) {
  const promptsList = doc.getElementById(`${PREFIX}-prompts-list`);
  if (!promptsList) return;

  while (promptsList.firstChild) {
    promptsList.removeChild(promptsList.firstChild);
  }

  const templates = promptTemplateManager.listTemplates();
  if (templates.length === 0) {
    const emptyItem = doc.createElement("richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyLabel = doc.createElement("label");
    emptyLabel.setAttribute("value", getString("prefs-no-prompts-loaded"));
    emptyItem.appendChild(emptyLabel);
    promptsList.appendChild(emptyItem);
    return;
  }

  for (const tpl of templates) {
    const item = doc.createElement("richlistitem");
    (item as any).value = tpl.id;

    const hbox = doc.createElement("hbox");
    hbox.setAttribute("flex", "1");
    hbox.setAttribute("align", "center");

    const nameEl = doc.createElement("label");
    nameEl.setAttribute("value", `${tpl.name} — ${tpl.description}`);
    nameEl.setAttribute("flex", "1");

    const sourceTag = doc.createElement("label");
    if (tpl.source === "builtin") {
      sourceTag.setAttribute("value", getString("prefs-prompt-tag-builtin"));
      sourceTag.setAttribute("style", "color: #2196f3; font-size: smaller; margin-right: 6px;");
    } else {
      sourceTag.setAttribute("value", getString("prefs-prompt-tag-custom"));
      sourceTag.setAttribute("style", "color: #4caf50; font-size: smaller; margin-right: 6px;");
    }

    hbox.appendChild(nameEl);
    hbox.appendChild(sourceTag);

    // Add Edit and Refresh links for custom templates only
    if (tpl.source === "custom" && tpl.filePath) {
      const editLink = doc.createElement("label");
      editLink.setAttribute("value", "Edit");
      editLink.setAttribute("class", "pref-action-link");
      editLink.style.cursor = "pointer";
      editLink.addEventListener("click", () => handlePromptEdit(tpl.id));

      const refreshLink = doc.createElement("label");
      refreshLink.setAttribute("value", "Refresh");
      refreshLink.setAttribute("class", "pref-action-link");
      refreshLink.style.cursor = "pointer";
      refreshLink.addEventListener("click", async () => {
        try {
          await promptTemplateManager.reload();
          updatePromptsList(doc);
        } catch (error: any) {
          alert(getString("prefs-refresh-templates-failed", { args: { error: error.message } }));
        }
      });

      hbox.appendChild(editLink);
      hbox.appendChild(refreshLink);
    }

    item.appendChild(hbox);
    promptsList.appendChild(item);
  }
}

// ==================== Prompt Template Actions ====================

/**
 * Handle "Edit" button click for a custom prompt template.
 * Copies the file path to clipboard and shows instructions to user.
 */
async function handlePromptEdit(templateId: string): Promise<void> {
  const templates = promptTemplateManager.listTemplates();
  const template = templates.find(t => t.id === templateId);

  if (!template?.filePath) {
    alert(getString("prefs-cannot-edit-builtin"));
    return;
  }

  // Copy file path to clipboard using ClipboardManager (handles Zotero/XPCOM/Web APIs)
  const success = await writeClipboard(template.filePath);
  if (!success) {
    alert(getString("prefs-copy-path-failed", { args: { path: template.filePath } }));
    return;
  }

  alert(getString("prefs-path-copied", { args: { path: template.filePath } }));
}

// ==================== Shortcuts ====================

function updateShortcutsUI(doc: Document) {
  const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`);
  if (!shortcutsList) return;

  while (shortcutsList.firstChild) {
    shortcutsList.removeChild(shortcutsList.firstChild);
  }

  const shortcuts = shortcutManager.getAllShortcuts();

  const grouped = new Map<string, typeof shortcuts>();
  for (const shortcut of shortcuts) {
    const category = shortcut.category || "Other";
    if (!grouped.has(category)) {
      grouped.set(category, []);
    }
    grouped.get(category)!.push(shortcut);
  }

  for (const [category, items] of grouped) {
    const headerItem = doc.createElement("richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerLabel = doc.createElement("label");
    headerLabel.setAttribute("value", `=== ${category} ===`);
    headerLabel.setAttribute("style", "font-weight: bold; color: #666;");
    headerItem.appendChild(headerLabel);
    shortcutsList.appendChild(headerItem);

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

// ==================== MCP ====================

// function updateMCPUI(doc: Document) {
//   const portInput = doc.getElementById(`${PREFIX}-mcp-port`) as HTMLInputElement | null;
//   if (portInput) {
//     portInput.value = String(getPref("mcp.port") || 45823);
//   }

//   const statusSpan = doc.getElementById(`${PREFIX}-mcp-status`) as HTMLElement | null;
//   if (statusSpan) {
//     const isRunning = MCPServer.isRunning();
//     statusSpan.textContent = `Status: ${isRunning ? "Running" : "Stopped"}`;
//     (statusSpan as HTMLElement).style.color = isRunning ? "green" : "red";
//   }

//   const toolsList = doc.getElementById(`${PREFIX}-mcp-tools-list`) as HTMLElement | null;
//   if (toolsList) {
//     toolsList.textContent = "";
//     const tools = [
//       "search-library - Search Zotero items",
//       "get_item - Get item details",
//       "get_notes - Get item notes",
//       "get_annotations - Get PDF annotations",
//       "list_collections - List all collections",
//       "ask_claw - Send query to Claw agent",
//     ];
//     for (const tool of tools) {
//       const label = doc.createElement("label");
//       label.textContent = `• ${tool}`;
//       toolsList.appendChild(label);
//     }
//   }
// }

// ==================== Temperature Sync ====================

function syncTemperatureScale(doc: Document) {
  const scale = doc.getElementById(`${PREFIX}-ai-temperature-scale`) as HTMLInputElement | null;
  const input = doc.getElementById(`${PREFIX}-ai-temperature`) as HTMLInputElement | null;

  if (scale && input) {
    const tempValue = getPref("ai.temperature") || 0.7;
    input.value = String(tempValue);
    scale.value = String(tempValue);

    scale.addEventListener("input", () => {
      const value = Number(scale.value);
      input.value = String(value);
      setPref("ai.temperature", value);
    });

    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (value >= 0 && value <= 2) {
        scale.value = String(value);
        setPref("ai.temperature", value);
      }
    });
  }
}

// ==================== Feature Assignment ====================

/**
 * Inject custom providers into the feature assignment dropdowns.
 * Each feature (chat, agent, vision, synthesize, embedding) has a menulist
 * with built-in providers hardcoded in XHTML. Custom providers are added
 * dynamically as additional menuitems.
 *
 * This function runs on prefs load and ensures custom providers appear
 * in all feature selection dropdowns.
 */
function injectFeatureAssignmentUI(doc: Document) {
  const featureSelectIds = [
    'chat', 'agent', 'vision', 'synthesize', 'embedding'
  ];

  // Get all custom providers from ConfigManager
  const allProviders = ConfigManager.getAllProviders();
  const customProviders = allProviders.filter(p => p.type === 'custom' && p.enabled);

  if (customProviders.length === 0) {
    return; // No custom providers to inject
  }

  for (const feature of featureSelectIds) {
    const selectId = `${PREFIX}-ai-feature-${feature}`;
    const select = doc.getElementById(selectId) as any;
    if (!select) continue;

    // Get or create menupopup
    let popup = select.menupopup;
    if (!popup) {
      popup = select.querySelector('menupopup');
    }
    if (!popup) continue;

    // Check if separator already exists to avoid duplicates
    if (!popup.querySelector('.custom-provider-separator')) {
      const sep = doc.createElement('menuseparator');
      sep.setAttribute('class', 'custom-provider-separator');
      popup.appendChild(sep);
    }

    // Add each custom provider as a menuitem
    for (const provider of customProviders) {
      // Check if this provider already exists in the popup
      const existing = popup.querySelector(`[value="${provider.id}"]`);
      if (existing) continue;

      const item = doc.createElement('menuitem');
      item.setAttribute('label', `${provider.name} (Custom)`);
      item.setAttribute('value', provider.id);
      popup.appendChild(item);
    }
  }
}


// ==================== Event Binding ====================

function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  const soulSelect = doc.getElementById(`${PREFIX}-soul-active`) as HTMLSelectElement | null;
  soulSelect?.addEventListener("change", (e) => {
    const value = (e.target as HTMLSelectElement).value;
    SoulManager.switchSoul(value);
    updateSoulDescription(doc, value);
  });

  // Soul system prompt textarea
  const promptTextarea = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement | null;
  promptTextarea?.addEventListener("input", () => {
    const activeSoulId = SoulManager.getActiveSoulId();
    const soul = SoulManager.getSoul(activeSoulId);
    if (!soul) return;

    // For preset souls, clone as custom on first edit
    if (soul.isPreset) {
      const customSoul: typeof soul = { ...soul, id: `${soul.id}-custom-${Date.now()}`, isPreset: false, systemPrompt: promptTextarea.value };
      SoulManager.addCustomSoul(customSoul);
      SoulManager.switchSoul(customSoul.id);
      // Update the menulist to show the new custom soul
      if (soulSelect) {
        soulSelect.value = customSoul.id;
      }
      updateSoulDescription(doc, customSoul.id);
      return;
    }

    soul.systemPrompt = promptTextarea.value;
    SoulManager.updateSoul(activeSoulId, { systemPrompt: promptTextarea.value });
  });

  // AI Provider change — trigger field sync
  const providerSelect = doc.getElementById(`${PREFIX}-ai-provider`) as any;
  providerSelect?.addEventListener("command", (e: any) => {
    const value = (e.target as any).value;
    setPref("ai.provider", value);
    switchProviderSettings(value, doc);
  });

  // Provider field change handlers — save to per-provider prefs
  bindProviderField(doc, "ai-apikey", "apiKey");
  bindProviderField(doc, "ai-model", "model");
  bindProviderField(doc, "ai-model-agent", "modelAgent");
  bindProviderField(doc, "ai-baseurl", "baseUrl");

  // Thinking checkbox — toggle thinking model field visibility
  const thinkingCheckbox = doc.getElementById(`${PREFIX}-ai-thinking`) as any;
  const thinkingFields = doc.getElementById(`${PREFIX}-thinking-fields`) as HTMLElement | null;
  if (thinkingCheckbox && thinkingFields) {
    const updateThinkingVisibility = () => {
      thinkingFields.setAttribute("hidden", String(!thinkingCheckbox.checked));
    };
    updateThinkingVisibility();
    thinkingCheckbox.addEventListener("command", updateThinkingVisibility);
  }
}

function bindProviderField(doc: Document, elementId: string, prefField: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;

  input.addEventListener("input", () => {
    const provider = getPref("ai.provider") as string;
    saveProviderField(provider, prefField, input.value);
  });
}

function bindButtonEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Import soul button
  const importBtn = doc.getElementById(`${PREFIX}-soul-import-btn`);
  importBtn?.addEventListener("click", async () => {
    try {
      const { openFile } = await import("../utils/filePicker");
      const filePath = await openFile({
        title: getString("prefs-select-soul-file"),
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string);
      try {
        const parsed = parseSoulMarkdown(content as string);
        const soul = soulFromParsed(parsed, false);
        await SoulManager.addCustomSoul(soul);
        await updateSoulUI(doc);
      } catch (e) {
        alert(getString("prefs-soul-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
    }
  });

  // Skills: Browse directory button
  const browseDirBtn = doc.getElementById(`${PREFIX}-skills-browse-dir`);
  browseDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-skills-dir"));
      if (!dirPath) return;

      const dirInput = doc.getElementById(`${PREFIX}-skills-custom-dir`) as HTMLInputElement | null;
      if (dirInput) {
        dirInput.value = dirPath as string;
        setPref("skills.customDir", dirPath as string);
      }
    } catch (e) {
    }
  });

  // Skills: CORE API Key
  function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
    const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
    if (!input) return;
    input.value = (getPrefDynamic(prefKey) as string) || "";
    input.addEventListener("blur", () => setPrefDynamic(prefKey, input.value));
  }

  // API Keys
  bindApiKeyField(doc, "search-web-serpapi", "search.web.serpapi.apiKey");
  bindApiKeyField(doc, "search-web-serper", "search.web.serper.apiKey");
  bindApiKeyField(doc, "search-web-brave", "search.web.brave.apiKey");
  bindApiKeyField(doc, "search-web-tavily", "search.web.tavily.apiKey");
  bindApiKeyField(doc, "search-web-google", "search.web.google.apiKey");
  bindApiKeyField(doc, "search-web-google-cx", "search.web.google.cx");
  bindApiKeyField(doc, "search-web-perplexity", "search.web.perplexity.apiKey");
  bindApiKeyField(doc, "search-web-exa", "search.web.exa.apiKey");
  bindApiKeyField(doc, "search-web-bing", "search.web.bing.apiKey");
  bindApiKeyField(doc, "search-web-searxng", "search.web.searxng.instanceUrl");
  bindApiKeyField(doc, "apis-core-apiKey", "apis.core.apiKey");
  bindApiKeyField(doc, "apis-semanticscholar-apiKey", "apis.semanticScholar.apiKey");
  bindApiKeyField(doc, "apis-openalex-apiKey", "apis.openalex.apiKey");
  bindApiKeyField(doc, "apis-dimensions-apiKey", "apis.dimensions.apiKey");
  bindApiKeyField(doc, "apis-pubmed-apiKey", "apis.pubmed.apiKey");

  // Skills: Enable all
  const enableAllBtn = doc.getElementById(`${PREFIX}-skills-enable-all`);
  enableAllBtn?.addEventListener("click", () => {
    setPref("skills.disabled", "[]");
    updateSkillsList(doc);
  });

  // Skills: Disable all
  const disableAllBtn = doc.getElementById(`${PREFIX}-skills-disable-all`);
  disableAllBtn?.addEventListener("click", () => {
    const allSkills = SkillManager.listSkills();
    setPref("skills.disabled", JSON.stringify(allSkills.map(s => s.id)));
    updateSkillsList(doc);
  });

  // Skills: Import
  const importSkillBtn = doc.getElementById(`${PREFIX}-skills-import`);
  importSkillBtn?.addEventListener("click", async () => {
    try {
      const { openFile } = await import("../utils/filePicker");
      const filePath = await openFile({
        title: getString("prefs-select-skill-file"),
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string);

      const customDir = getPref("skills.customDir") as string;
      if (!customDir) {
        alert(getString("prefs-skills-dir-required"));
        return;
      }

      try {
        const destDir = Zotero.File.pathToFile(customDir);
        if (!destDir || !destDir.isDirectory()) {
          destDir.create(Components.interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
        }
        const destFile = destDir.clone();
        const fileName = (filePath as string).split(/[/\\]/).pop() || "skill.md";
        destFile.append(fileName);
        await Zotero.File.putContentsAsync(destFile, content as string);
        await SkillManager.reload();
        updateSkillsList(doc);
      } catch (e) {
        alert(getString("prefs-skills-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
    }
  });

  // Skills: Refresh
  const refreshBtn = doc.getElementById(`${PREFIX}-skills-refresh`);
  refreshBtn?.addEventListener("click", async () => {
    await SkillManager.reload();
    updateSkillsList(doc);
  });

  // ==================== Prompt Templates ====================

  // Prompts: Browse directory
  const browsePromptsDirBtn = doc.getElementById(`${PREFIX}-prompts-browse-dir`);
  browsePromptsDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-prompt-dir"));
      if (!dirPath) return;
      setPrefDynamic("prompts.customDir", dirPath as string);
      await promptTemplateManager.reload();
      updatePromptsList(doc);
    } catch (e) {
    }
  });

  // Prompts: Refresh
  const refreshPromptsBtn = doc.getElementById(`${PREFIX}-prompts-refresh`);
  refreshPromptsBtn?.addEventListener("click", async () => {
    await promptTemplateManager.reload();
    updatePromptsList(doc);
  });

  // MCP: Test connection - temporarily disabled
  // const testMCPBtn = doc.getElementById(`${PREFIX}-mcp-test`);
  // testMCPBtn?.addEventListener("click", async () => {
  //   const portInput = doc.getElementById(`${PREFIX}-mcp-port`) as HTMLInputElement | null;
  //   const port = portInput ? Number(portInput.value) : 45823;

  //   try {
  //     if (MCPServer.isRunning()) {
  //       await MCPServer.stop();
  //     }
  //     await MCPServer.start();
  //     updateMCPUI(doc);
  //     alert("MCP Server started successfully!");
  //   } catch (e) {
  //     logError("MCP Server test failed:", e);
  //     alert(`Failed to start MCP Server: ${(e as Error).message}`);
  //   }
  // });

  // Shortcuts: Reset (needs JS handler for confirm dialog)
  const resetShortcutsBtn = doc.getElementById(`${PREFIX}-shortcuts-reset`);
  resetShortcutsBtn?.addEventListener("click", () => {
    const confirmed = Services.prompt.confirm(
      null,
      "Zotero Claw",
      getString("prefs-shortcuts-reset-confirm"),
    );
    if (confirmed) {
      shortcutManager.resetAllToDefaults();
      updateShortcutsUI(doc);
    }
  });

  // Shortcuts: Edit (needs JS handler for prompt dialog)
  const editShortcutBtn = doc.getElementById(`${PREFIX}-shortcuts-edit`);
  editShortcutBtn?.addEventListener("click", () => {
    const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`) as any;
    if (shortcutsList?.selectedItem) {
      const shortcutId = shortcutsList.selectedItem.value;
      const input = { value: "" };
      const ok = Services.prompt.prompt(
        null,
        "Zotero Claw",
        getString("prefs-shortcut-enter"),
        input,
        null,
        null,
      );
      if (ok && input.value) {
        const success = shortcutManager.updateKey(shortcutId, input.value);
        if (success) {
          updateShortcutsUI(doc);
        } else {
          alert(getString("prefs-shortcut-update-failed"));
        }
      }
    } else {
      alert(getString("prefs-shortcut-select-required"));
    }
  });

  const testConnectionBtn = doc.getElementById(`zoteroclaw-test-connection-btn`);
  testConnectionBtn?.addEventListener("command", async () => {
    await testConnection(doc);
  });
}

/**
 * Test AI Provider Connection
 * Sends a minimal request to verify API key and endpoint are working
 */
async function testConnection(doc: Document) {
  const statusEl = doc.getElementById(`zoteroclaw-connection-status`) as HTMLElement;
  const messageEl = doc.getElementById(`zoteroclaw-connection-message`) as HTMLElement;

  if (!statusEl || !messageEl) {
    return;
  }

  // Get current provider configuration
  const providerId = getPref("ai.provider") as string;
  const apiKey = getPref(`ai.${providerId}.apiKey` as any) as string;
  const baseUrl = getPref(`ai.${providerId}.baseUrl` as any) as string;
  const model = getPref(`ai.${providerId}.model` as any) as string;

  if (!apiKey) {
    showConnectionResult(doc, false, getString("prefs-apikey-required"));
    return;
  }

  if (!model) {
    showConnectionResult(doc, false, getString("prefs-model-required"));
    return;
  }

  statusEl.textContent = "⏳";
  statusEl.className = "connection-status testing";
  messageEl.textContent = getString("prefs-testing");
  messageEl.className = "connection-message";


  try {
    // Determine endpoint and request format based on provider
    let url: string;
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: any;

    // Special handling for different providers
    if (providerId === "anthropic" || providerId === "claude") {
      // Anthropic uses /v1/messages endpoint
      url = `${baseUrl}/v1/messages`;
      headers["x-api-key"] = apiKey;
      body = {
        model: model,
        max_tokens: 10,
        messages: [{ role: "user", content: "Hi" }],
      };
    } else if (providerId === "google" || providerId === "gemini") {
      // Google uses generateContent endpoint
      url = `${baseUrl}/v1beta/models/${model}:generateContent?key=${apiKey}`;
      headers = {};
      body = {
        contents: [{ parts: [{ text: "Hi" }] }],
      };
    } else {
      // OpenAI-compatible providers (including Zhipu, DeepSeek, GLM Coding, etc.)
      url = `${baseUrl}/chat/completions`;
      headers["Authorization"] = `Bearer ${apiKey}`;
      body = {
        model: model,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 10,
      };
    }

    const response = await Zotero.HTTP.request(
      "POST",
      url,
      {
        headers,
        body: JSON.stringify(body),
        responseType: "json",
        timeout: 30000,
      }
    );

    if (response.status >= 400) {
      const errorData = response.response as any;
      let errorMsg = `HTTP ${response.status}`;
      if (errorData?.error?.message) {
        errorMsg = errorData.error.message;
      } else if (typeof errorData === "string") {
        try {
          const parsed = JSON.parse(errorData);
          errorMsg = parsed.error?.message || errorData;
        } catch {
          errorMsg = errorData;
        }
      }
      throw new Error(errorMsg);
    }

    // Success!
    showConnectionResult(doc, true, getString("prefs-connection-success"));

  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    showConnectionResult(doc, false, getString("prefs-connection-failed", { args: { error: errorMsg } }));
  }
}

// ========== Action Feedback ==========

function showFeedback(doc: Document, id: string, message: string, isError: boolean) {
  const el = doc.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.setAttribute("style", `font-size: 12px; margin-left: 8px; color: ${isError ? "#dc3545" : "#28a745"};`);
  setTimeout(() => { el.textContent = ""; el.removeAttribute("style"); }, 3000);
}

// ========== List Filters ==========

function bindListFilters(doc: Document) {
  doc.querySelectorAll(".pref-list-filter").forEach((input: Element) => {
    (input as HTMLInputElement).addEventListener("input", () => {
      const targetId = (input as HTMLInputElement).dataset.filterTarget;
      if (!targetId) return;
      const list = doc.getElementById(targetId);
      if (!list) return;
      const query = (input as HTMLInputElement).value.toLowerCase();
      Array.from(list.children).forEach((item) => {
        const text = item.textContent?.toLowerCase() || "";
        item.setAttribute("hidden", String(!text.includes(query)));
      });
    });
  });
}

// ========== Collapsible Panels ==========

function initCollapsiblePanels(doc: Document) {
  const defaultCollapsed = ["search", "automation", "system"];
  const saved = getPrefDynamic("ui.collapsedCategories") as string;
  const collapsed = saved ? safeJsonParse<string[]>(saved, defaultCollapsed) : defaultCollapsed;

  // Restore collapsed state
  collapsed.forEach((name) => {
    const content = doc.querySelector(`[data-category-content="${name}"]`);
    if (content) content.setAttribute("collapsed", "");
    const chevron = doc.querySelector(`[data-category="${name}"] .pref-category-chevron`);
    if (chevron) chevron.textContent = "\u25B6";
  });

  // Bind toggle clicks
  doc.querySelectorAll("[data-action='toggle-category']").forEach((header: Element) => {
    header.addEventListener("click", () => {
      const name = (header as HTMLElement).dataset.category!;
      const content = doc.querySelector(`[data-category-content="${name}"]`);
      const chevron = header.querySelector(".pref-category-chevron");
      if (!content) return;

      const isCollapsed = content.hasAttribute("collapsed");
      if (isCollapsed) {
        content.removeAttribute("collapsed");
        if (chevron) chevron.textContent = "\u25BC";
      } else {
        content.setAttribute("collapsed", "");
        if (chevron) chevron.textContent = "\u25B6";
      }

      // Persist state
      const names: string[] = [];
      doc.querySelectorAll("[data-category-content][collapsed]").forEach((el: Element) => {
        names.push((el as HTMLElement).dataset.categoryContent!);
      });
      setPrefDynamic("ui.collapsedCategories", JSON.stringify(names));
    });
  });
}

function showConnectionResult(doc: Document, success: boolean, message: string) {
  const statusEl = doc.getElementById(`zoteroclaw-connection-status`) as HTMLElement;
  const messageEl = doc.getElementById(`zoteroclaw-connection-message`) as HTMLElement;

  if (!statusEl) return;

  if (success) {
    statusEl.textContent = "✓";
    statusEl.className = "connection-status success";
    if (messageEl) {
      messageEl.textContent = message;
      messageEl.className = "connection-message success";
    }
  } else {
    statusEl.textContent = "✗";
    statusEl.className = "connection-status error";
    if (messageEl) {
      messageEl.textContent = message;
      messageEl.className = "connection-message error";
    }
  }
}
