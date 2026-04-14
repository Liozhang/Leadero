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
import type { ProviderConfig, ModelConfig, AdapterType, AuthMode } from "../types/provider";
import { generateProviderId, generateModelId, ADAPTER_NAMES } from "../types/provider";
import * as CopilotAuth from "../core/auth/CopilotAuth";
import * as CodexAuth from "../core/auth/CodexAuth";
// import MCPServer from "../core/mcp/MCPServer";

// Global declarations for browser APIs
declare const alert: (message: string) => void;

const PREFIX = `zotero-prefpane-${config.addonRef}`;

// Local logger functions for preferences window context
// The preferences window has isolated JavaScript context, so we need local definitions
function log(...args: any[]) {
  Zotero.debug(`[Leadero Prefs] ${args.map(String).join(" ")}`);
}
function logError(...args: any[]) {
  Zotero.debug(`[Leadero Prefs ERROR] ${args.map(String).join(" ")}`, 1);
}

function safeJsonParse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json);
  } catch {
    return fallback;
  }
}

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

  // Make action links keyboard-accessible
  doc.querySelectorAll(".pref-action-link").forEach((el: HTMLElement) => {
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.click();
      }
    });
  });

  // Initialize SoulManager if not already
  try {
    await SoulManager.initialize();
  } catch (e) {
  }

  initProviderModelUI(doc);
  renderSoulList(doc);
  updateShortcutsUI(doc);
  // updateMCPUI(doc);
  updateSkillsList(doc);
  updatePromptsList(doc);
  renderDictList(doc);
}

// ==================== AI Provider / Model / Feature ====================

/** Track whether the model form is in "add new" mode */
let modelFormIsNew = false;

/** Track whether the provider form is in "add new" mode */
let providerFormIsNew = false;
let copilotLoginCancelled = { value: false };

// ---------- Auth Section Helpers ----------

function getProviderAuthMode(doc: Document): AuthMode {
  const list = doc.getElementById("leadero-provider-list") as any;
  const selected = list?.selectedItem;
  if (!selected || providerFormIsNew) return "api_key";
  const providerId = selected.getAttribute("value");
  const provider = ConfigManager.getProvider(providerId);
  return provider?.authMode || "api_key";
}

function isProviderOAuthActive(provider: { authMode?: string }): boolean {
  if (provider.authMode === "copilot_auth") return CopilotAuth.isCopilotLoggedIn();
  if (provider.authMode === "codex_auth") return CodexAuth.isCodexLoggedIn();
  return false;
}

function updateAuthSectionVisibility(doc: Document, authMode: AuthMode) {
  const apiKeyLabel = doc.getElementById("leadero-provider-apikey-label") as HTMLElement | null;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLElement | null;
  const authSection = doc.getElementById("leadero-provider-auth-section") as HTMLElement | null;
  const loginBtn = doc.getElementById("leadero-auth-login-btn") as HTMLElement | null;
  const logoutBtn = doc.getElementById("leadero-auth-logout-btn") as HTMLElement | null;
  const statusEl = doc.getElementById("leadero-auth-status") as HTMLElement | null;

  if (authMode === "copilot_auth") {
    if (apiKeyLabel) apiKeyLabel.style.display = "none";
    if (apiKeyInput) apiKeyInput.style.display = "none";
    if (authSection) authSection.style.display = "";
    if (loginBtn) loginBtn.style.display = CopilotAuth.isCopilotLoggedIn() ? "none" : "";
    if (logoutBtn) logoutBtn.style.display = CopilotAuth.isCopilotLoggedIn() ? "" : "none";
    if (statusEl) {
      if (CopilotAuth.isCopilotLoggedIn()) {
        statusEl.textContent = getString("pref-copilot-connected");
        fetchAndShowCopilotModels(doc, statusEl);
      } else {
        statusEl.textContent = getString("pref-copilot-not-logged-in");
      }
    }
  } else if (authMode === "codex_auth") {
    if (apiKeyLabel) apiKeyLabel.style.display = "none";
    if (apiKeyInput) apiKeyInput.style.display = "none";
    if (authSection) authSection.style.display = "";
    if (loginBtn) loginBtn.style.display = CodexAuth.isCodexLoggedIn() ? "none" : "";
    if (logoutBtn) logoutBtn.style.display = CodexAuth.isCodexLoggedIn() ? "" : "none";
    if (statusEl) statusEl.textContent = CodexAuth.isCodexLoggedIn()
      ? getString("pref-codex-connected")
      : getString("pref-codex-not-logged-in");
  } else {
    if (apiKeyLabel) apiKeyLabel.style.display = "";
    if (apiKeyInput) apiKeyInput.style.display = "";
    if (authSection) authSection.style.display = "none";
  }
}

async function handleCopilotLogin(doc: Document) {
  copilotLoginCancelled.value = false;
  const statusEl = doc.getElementById("leadero-auth-status") as HTMLElement | null;

  try {
    if (statusEl) statusEl.textContent = getString("pref-copilot-starting");
    const device = await CopilotAuth.startDeviceFlow();

    // Open authorization URL in default browser
    try {
      Zotero.launchURL(device.verification_uri);
    } catch (_) { /* fallback: user opens manually */ }

    const ok = Services.prompt.confirm(
      null, "GitHub Copilot",
      getString("pref-copilot-device-code", { args: {
        code: device.user_code,
      }}),
    );
    if (!ok) {
      copilotLoginCancelled.value = true;
      if (statusEl) statusEl.textContent = getString("pref-copilot-not-logged-in");
      return;
    }

    if (statusEl) statusEl.textContent = getString("pref-copilot-polling");
    const githubToken = await CopilotAuth.pollDeviceAuth({
      deviceCode: device.device_code,
      interval: device.interval,
      expiresIn: device.expires_in,
      cancelled: copilotLoginCancelled,
    });

    CopilotAuth.setStoredGithubToken(githubToken);

    // Verify: fetch JWT
    await CopilotAuth.getValidJwt();

    // Update UI
    updateAuthSectionVisibility(doc, "copilot_auth");
  } catch (e: any) {
    if (statusEl) statusEl.textContent = e.message || String(e);
  }
}

function handleCopilotLogout(doc: Document) {
  const confirmed = Services.prompt.confirm(null, "GitHub Copilot",
    getString("pref-copilot-logout-confirm"));
  if (!confirmed) return;
  CopilotAuth.clearStoredGithubToken();
  CopilotAuth.clearJwtCache();
  updateAuthSectionVisibility(doc, "copilot_auth");
}

let codexLoginCancelled = { value: false };

async function handleCodexLogin(doc: Document) {
  codexLoginCancelled.value = false;
  const statusEl = doc.getElementById("leadero-auth-status") as HTMLElement | null;

  try {
    if (statusEl) statusEl.textContent = getString("pref-codex-starting");
    const device = await CodexAuth.startDeviceFlow();

    // Open authorization URL in default browser
    try {
      Zotero.launchURL(device.verification_uri);
    } catch (_) { /* fallback */ }

    const ok = Services.prompt.confirm(
      null, "Codex (ChatGPT)",
      getString("pref-codex-device-code", { args: {
        code: device.user_code,
      }}),
    );
    if (!ok) {
      codexLoginCancelled.value = true;
      if (statusEl) statusEl.textContent = getString("pref-codex-not-logged-in");
      return;
    }

    if (statusEl) statusEl.textContent = getString("pref-codex-polling");
    await CodexAuth.pollDeviceAuth({
      deviceAuthId: device.device_auth_id,
      userCode: device.user_code,
      interval: device.interval,
      expiresIn: device.expires_in,
      cancelled: codexLoginCancelled,
    });

    // Verify: get access token
    await CodexAuth.getValidAccessToken();
    updateAuthSectionVisibility(doc, "codex_auth");
  } catch (e: any) {
    if (statusEl) statusEl.textContent = e.message || String(e);
  }
}

function handleCodexLogout(doc: Document) {
  const confirmed = Services.prompt.confirm(null, "Codex (ChatGPT)",
    getString("pref-codex-logout-confirm"));
  if (!confirmed) return;
  CodexAuth.clearStoredTokens();
  CodexAuth.clearTokenCache();
  updateAuthSectionVisibility(doc, "codex_auth");
}

async function fetchAndShowCopilotModels(doc: Document, statusEl: HTMLElement) {
  try {
    const models = await CopilotAuth.fetchModelList();
    if (models.length === 0) {
      statusEl.textContent = getString("pref-copilot-connected") + " (no models)";
      return;
    }
    const ids = models.map(m => m.id).join(", ");
    statusEl.textContent = getString("pref-copilot-connected") + "\n" + ids;
  } catch (_) {
    // Fetch failed is non-critical, status already shows "connected"
  }
}

/** Track whether the soul form is in "add new" mode */
let soulFormIsNew = false;


function initProviderModelUI(doc: Document) {
  try { renderProviderList(doc); } catch (e) { logError("renderProviderList", e); }
  try { renderModelList(doc); } catch (e) { logError("renderModelList", e); }
  try { renderFeatureAssignment(doc); } catch (e) { logError("renderFeatureAssignment", e); }
  bindProviderModelEvents(doc);
}

// ---------- Provider List ----------

function createXUL(doc: Document, tag: string) { return (doc as any).createXULElement(tag); }

function renderProviderList(doc: Document) {
  const list = doc.getElementById("leadero-provider-list");
  if (!list) return;

  // Clear existing items
  while (list.firstChild) list.removeChild(list.firstChild);

  const providers = ConfigManager.getAllProviders();

  // Sort: active providers (has API key or tested) first, then alphabetically
  providers.sort((a, b) => {
    const aActive = (a.apiKey || (a.testedAt || 0) > 0 || isProviderOAuthActive(a)) ? 0 : 1;
    const bActive = (b.apiKey || (b.testedAt || 0) > 0 || isProviderOAuthActive(b)) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return a.name.localeCompare(b.name);
  });

  if (providers.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("pref-no-providers") || "-- No providers --";
    emptyItem.appendChild(emptyDiv);
    list.appendChild(emptyItem);
    return;
  }

  for (const provider of providers) {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", provider.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    const nameSpan = doc.createElement("span");
    nameSpan.textContent = provider.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    // Highlight active providers (has API key, tested, or OAuth logged in)
    if (provider.apiKey || (provider.testedAt || 0) > 0 || isProviderOAuthActive(provider)) {
      nameSpan.style.color = "#1a1a2e";
      nameSpan.style.fontWeight = "600";
    }

    const adapterSpan = doc.createElement("span");
    adapterSpan.textContent = ADAPTER_NAMES[provider.adapter] || provider.adapter;
    adapterSpan.style.cssText = "width: 120px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    const deleteSpan = doc.createElement("span");
    deleteSpan.textContent = "\u00d7";
    deleteSpan.style.cssText = "width: 30px; text-align: center;";
    deleteSpan.className = "list-row-delete";

    if (provider.isPreset) {
      (deleteSpan as HTMLElement).style.visibility = "hidden";
    } else {
      deleteSpan.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        handleDeleteProvider(doc, provider.id);
      });
    }

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(adapterSpan);
    wrapper.appendChild(deleteSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  // select listener is bound once in bindProviderModelEvents, not here
}

// ---------- Model List ----------

function renderModelList(doc: Document, filterProviderId?: string) {
  const list = doc.getElementById("leadero-model-list");
  if (!list) return;

  while (list.firstChild) list.removeChild(list.firstChild);

  const allModels = ConfigManager.getAllModels();
  const models = filterProviderId
    ? allModels.filter(m => m.providerId === filterProviderId)
    : allModels;

  const providers = ConfigManager.getAllProviders();

  if (models.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("pref-no-models") || "-- No models --";
    emptyItem.appendChild(emptyDiv);
    list.appendChild(emptyItem);
    return;
  }

  for (const model of models) {
    const provider = providers.find(p => p.id === model.providerId);
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", model.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    const nameSpan = doc.createElement("span");
    nameSpan.textContent = model.modelId;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    const providerSpan = doc.createElement("span");
    providerSpan.textContent = provider?.name || "";
    providerSpan.style.cssText = "width: 100px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    const tempSpan = doc.createElement("span");
    tempSpan.textContent = `T:${model.temperature}`;
    tempSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    const tokenSpan = doc.createElement("span");
    tokenSpan.textContent = `${model.contextWindow}`;
    tokenSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    const deleteSpan = doc.createElement("span");
    deleteSpan.textContent = "\u00d7";
    deleteSpan.style.cssText = "width: 30px; text-align: center;";
    deleteSpan.className = "list-row-delete";
    deleteSpan.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      handleDeleteModel(doc, model.id);
    });

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(providerSpan);
    wrapper.appendChild(tempSpan);
    wrapper.appendChild(tokenSpan);
    wrapper.appendChild(deleteSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  // select listener is bound once in bindProviderModelEvents, not here
}

// ---------- Feature Assignment ----------

function renderFeatureAssignment(doc: Document) {
  const features = ["translation", "chat", "agent", "vision", "metadata", "embedding", "image-gen"] as const;
  const models = ConfigManager.getAllModels();

  for (const feature of features) {
    const menulist = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (!menulist) continue;

    // Get menupopup
    let popup = menulist.menupopup;
    if (!popup) popup = menulist.querySelector("menupopup");
    if (!popup) continue;

    // Clear existing items
    while (popup.firstChild) popup.removeChild(popup.firstChild);

    if (models.length === 0) {
      const placeholder = createXUL(doc, "menuitem");
      placeholder.setAttribute("label", getString("pref-feature-no-models") || "-- \u8bf7\u5148\u6dfb\u52a0\u6a21\u578b --");
      placeholder.setAttribute("value", "");
      placeholder.setAttribute("disabled", "true");
      popup.appendChild(placeholder);
    } else {
      const allItem = createXUL(doc, "menuitem");
      allItem.setAttribute("label", getString("pref-feature-select") || "-- \u8bf7\u9009\u62e9 --");
      allItem.setAttribute("value", "");
      popup.appendChild(allItem);

      for (const model of models) {
        const item = createXUL(doc, "menuitem");
        const provider = ConfigManager.getProvider(model.providerId);
        item.setAttribute("label", `${provider?.name || model.providerId}/${model.modelId}`);
        item.setAttribute("value", model.id);
        popup.appendChild(item);
      }
    }

    // Set current selection
    const currentModelId = ConfigManager.getModelForFeature(feature);
    menulist.value = currentModelId || "";
  }
}

// ---------- Provider Detail ----------

function showProviderDetail(doc: Document, providerId: string | null) {
  const detail = doc.getElementById("leadero-provider-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-provider-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-provider-cancel-btn");
  if (!detail || !confirmBtn) return;

  const nameInput = doc.getElementById("leadero-provider-name") as HTMLInputElement;
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;

  // --- New provider mode ---
  if (providerId === "__new__") {
    providerFormIsNew = true;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-provider-add-confirm");
    if (cancelBtn) (cancelBtn as HTMLElement).style.display = "";
    if (nameInput) nameInput.value = "";
    if (adapterSelect) adapterSelect.value = "openai";
    if (baseUrlInput) baseUrlInput.value = "";
    if (apiKeyInput) apiKeyInput.value = "";
    clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
    return;
  }

  // --- No selection ---
  if (!providerId) {
    providerFormIsNew = false;
    detail.style.display = "none";
    if (cancelBtn) (cancelBtn as HTMLElement).style.display = "none";
    return;
  }

  // --- Edit existing provider ---
  const provider = ConfigManager.getProvider(providerId);
  if (!provider) {
    providerFormIsNew = false;
    detail.style.display = "none";
    return;
  }

  providerFormIsNew = false;
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-provider-save");
  if (cancelBtn) (cancelBtn as HTMLElement).style.display = "none";

  if (nameInput) nameInput.value = provider.name;
  if (adapterSelect) adapterSelect.value = provider.adapter;
  if (baseUrlInput) baseUrlInput.value = provider.baseUrl;
  if (apiKeyInput) apiKeyInput.value = provider.apiKey;

  // Show/hide auth section based on authMode
  updateAuthSectionVisibility(doc, provider.authMode || "api_key");

  clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
}

// ---------- Model Form ----------

function showModelForm(doc: Document, modelId?: string) {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  if (!modelId) {
    // New model mode
    modelFormIsNew = true;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-model-add-confirm");
    if (cancelBtn) cancelBtn.style.display = "";

    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const maxTokensInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;

    if (modelIdInput) modelIdInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (maxTokensInput) maxTokensInput.value = "128000";
    if (thinkingCheckbox) thinkingCheckbox.checked = false;

    // Populate provider dropdown
    populateProviderDropdown(doc, providerSelect);

    // Sync thinking model field visibility
    clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
    return;
  }

  // Edit existing model mode
  modelFormIsNew = false;
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-model-save");
  if (cancelBtn) cancelBtn.style.display = "none";

  const model = ConfigManager.getModel(modelId);
  if (!model) {
    detail.style.display = "none";
    return;
  }

  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
  const maxTokensInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;

  if (modelIdInput) modelIdInput.value = model.modelId;
  if (tempInput) tempInput.value = String(model.temperature);
  if (maxTokensInput) maxTokensInput.value = String(model.contextWindow);
  if (thinkingCheckbox) thinkingCheckbox.checked = model.thinkingEnabled;
  const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
  if (imageGenCheckbox) imageGenCheckbox.checked = model.supportsImageGen || false;

  // Populate provider dropdown and select current
  populateProviderDropdown(doc, providerSelect, model.providerId);

  clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
}

function populateProviderDropdown(doc: Document, menulist: any, selectedProviderId?: string) {
  if (!menulist) return;

  let popup = menulist.menupopup;
  if (!popup) popup = menulist.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  const providers = ConfigManager.getAllProviders();
  for (const provider of providers) {
    // Only show configured providers: has API key, uses OAuth, or user-added
    const isOAuth = provider.authMode && provider.authMode !== "api_key";
    if (!provider.apiKey && provider.isPreset && !isOAuth) continue;

    const item = createXUL(doc, "menuitem");
    item.setAttribute("label", provider.name);
    item.setAttribute("value", provider.id);
    popup.appendChild(item);
  }

  if (selectedProviderId) {
    menulist.value = selectedProviderId;
  }
}

// ---------- Event Binding ----------

function bindProviderModelEvents(doc: Document) {
  // Provider list selection (bind once, not on every render)
  const providerList = doc.getElementById("leadero-provider-list") as any;
  if (providerList) {
    providerList.addEventListener("select", () => {
      // Discard unsaved new provider when switching
      if (providerFormIsNew) providerFormIsNew = false;

      const selected = providerList.selectedItem;
      if (selected) {
        showProviderDetail(doc, selected.getAttribute("value"));
      } else {
        showProviderDetail(doc, null);
      }
    });
  }

  // Model list selection (bind once, not on every render)
  const modelList = doc.getElementById("leadero-model-list") as any;
  if (modelList) {
    modelList.addEventListener("select", () => {
      if (modelFormIsNew) {
        modelFormIsNew = false;
        const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
        if (cancelBtn) cancelBtn.style.display = "none";
      }
      const selected = modelList.selectedItem;
      if (selected) {
        showModelForm(doc, selected.getAttribute("value"));
      }
    });
  }

  // Provider add button
  doc.getElementById("leadero-provider-add-btn")?.addEventListener("click", () => {
    handleAddProvider(doc);
  });

  // Provider test button
  doc.getElementById("leadero-provider-test-btn")?.addEventListener("click", async () => {
    await testProviderConnection(doc);
  });

  // Provider confirm/cancel buttons
  doc.getElementById("leadero-provider-confirm-btn")?.addEventListener("click", async () => {
    await handleProviderConfirm(doc);
  });
  doc.getElementById("leadero-provider-cancel-btn")?.addEventListener("click", () => {
    handleProviderCancel(doc);
  });

  // Provider field real-time save
  bindProviderFieldSave(doc, "leadero-provider-name", "name");
  bindProviderFieldSave(doc, "leadero-provider-baseurl", "baseUrl");
  bindProviderFieldSave(doc, "leadero-provider-apikey", "apiKey");
  bindProviderAdapterSave(doc);

  // Auth buttons (dispatch based on current provider authMode)
  doc.getElementById("leadero-auth-login-btn")?.addEventListener("click", async () => {
    const authMode = getProviderAuthMode(doc);
    if (authMode === "codex_auth") {
      await handleCodexLogin(doc);
    } else {
      await handleCopilotLogin(doc);
    }
  });
  doc.getElementById("leadero-auth-logout-btn")?.addEventListener("click", () => {
    const authMode = getProviderAuthMode(doc);
    if (authMode === "codex_auth") {
      handleCodexLogout(doc);
    } else {
      handleCopilotLogout(doc);
    }
  });

  // Model add button
  doc.getElementById("leadero-model-add-btn")?.addEventListener("click", () => {
    // Deselect any selected model
    const modelList = doc.getElementById("leadero-model-list") as any;
    if (modelList) modelList.clearSelection();
    showModelForm(doc);
  });

  // Model confirm button
  doc.getElementById("leadero-model-confirm-btn")?.addEventListener("click", async () => {
    await handleModelConfirm(doc);
  });

  // Model cancel button
  doc.getElementById("leadero-model-cancel-btn")?.addEventListener("click", () => {
    handleModelCancel(doc);
  });

  // Model filter
  const filterSelect = doc.getElementById("leadero-model-filter") as any;
  if (filterSelect) {
    // Populate filter options
    populateModelFilter(doc, filterSelect);
    filterSelect.addEventListener("command", () => {
      const filterValue = filterSelect.value;
      renderModelList(doc, filterValue || undefined);
    });
  }

  // Feature assignment menulists — save on change
  const features = ["translation", "chat", "agent", "vision", "metadata", "embedding", "image-gen"] as const;
  for (const feature of features) {
    const menulist = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (menulist) {
      menulist.addEventListener("command", () => {
        ConfigManager.setModelForFeature(feature, menulist.value || "");
      });
    }
  }

  // Edit model: real-time save on input events
  bindModelFieldSave(doc);
}

function populateModelFilter(doc: Document, menulist: any) {
  if (!menulist) return;

  let popup = menulist.menupopup;
  if (!popup) popup = menulist.querySelector("menupopup");
  if (!popup) return;

  // Keep first "all" item, clear rest
  while (popup.children.length > 1) {
    popup.removeChild(popup.lastChild!);
  }

  const providers = ConfigManager.getAllProviders();
  for (const provider of providers) {
    const isOAuth = provider.authMode && provider.authMode !== "api_key";
    if (!provider.apiKey && provider.isPreset && !isOAuth) continue;

    const item = createXUL(doc, "menuitem");
    item.setAttribute("label", provider.name);
    item.setAttribute("value", provider.id);
    popup.appendChild(item);
  }
}

/** Save provider field on input — only when a provider is selected in the list */
function bindProviderFieldSave(doc: Document, elementId: string, field: keyof ProviderConfig) {
  const input = doc.getElementById(elementId) as HTMLInputElement;
  if (!input) return;

  input.addEventListener("input", () => {
    if (providerFormIsNew) return; // Don't auto-save while adding new

    const list = doc.getElementById("leadero-provider-list") as any;
    const selected = list?.selectedItem;
    if (!selected) return;

    const providerId = selected.getAttribute("value");
    const provider = ConfigManager.getProvider(providerId);
    if (!provider) return;

    (provider as any)[field] = input.value;
    ConfigManager.updateProvider(provider);
  });
}

/** Save adapter change on command */
function bindProviderAdapterSave(doc: Document) {
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (!adapterSelect) return;

  adapterSelect.addEventListener("command", () => {
    if (providerFormIsNew) return; // Don't auto-save while adding new

    const list = doc.getElementById("leadero-provider-list") as any;
    const selected = list?.selectedItem;
    if (!selected) return;

    const providerId = selected.getAttribute("value");
    const provider = ConfigManager.getProvider(providerId);
    if (!provider) return;

    provider.adapter = adapterSelect.value as AdapterType;
    ConfigManager.updateProvider(provider);
    renderProviderList(doc); // Re-render to update adapter tag
  });
}

/** Save model fields in real-time when editing existing model */
function bindModelFieldSave(doc: Document) {
  const fields: Array<{ elementId: string; key: keyof ModelConfig; parse?: (v: string) => any }> = [
    { elementId: "leadero-model-modelid", key: "modelId" },
    { elementId: "leadero-model-temperature", key: "temperature", parse: parseFloat },
    { elementId: "leadero-model-contextwindow", key: "contextWindow", parse: parseInt },
  ];

  for (const { elementId, key, parse } of fields) {
    const input = doc.getElementById(elementId) as HTMLInputElement;
    if (!input) continue;

    input.addEventListener("input", () => {
      if (modelFormIsNew) return; // Don't save while adding new

      const modelList = doc.getElementById("leadero-model-list") as any;
      const selected = modelList?.selectedItem;
      if (!selected) return;

      const modelId = selected.getAttribute("value");
      const model = ConfigManager.getModel(modelId);
      if (!model) return;

      const rawValue = parse ? parse(input.value) : input.value;
      if (parse && (rawValue === null || isNaN(rawValue))) return; // Skip invalid numeric input
      (model as any)[key] = rawValue;
      ConfigManager.updateModel(model);
      renderModelList(doc); // Re-render to update displayed values
      // Restore selection
      const restored = modelList.getElementsByAttribute("value", modelId);
      if (restored.length) modelList.selectedItem = restored[0];
    });
  }

  // Thinking checkbox
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
  if (thinkingCheckbox) {
    thinkingCheckbox.addEventListener("command", () => {
      if (modelFormIsNew) return;

      const modelList = doc.getElementById("leadero-model-list") as any;
      const selected = modelList?.selectedItem;
      if (!selected) return;

      const modelId = selected.getAttribute("value");
      const model = ConfigManager.getModel(modelId);
      if (!model) return;

      model.thinkingEnabled = thinkingCheckbox.checked;
      const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
      model.supportsImageGen = imageGenCheckbox?.checked || false;
      ConfigManager.updateModel(model);
    });
  }
}

// ---------- Provider CRUD ----------

function handleAddProvider(doc: Document) {
  // Deselect any selected provider in the list
  const list = doc.getElementById("leadero-provider-list") as any;
  if (list) list.clearSelection();

  // Show blank detail panel in "new" mode (don't persist yet)
  showProviderDetail(doc, "__new__");
}

async function handleProviderConfirm(doc: Document) {
  if (providerFormIsNew) {
    await handleAddProviderPersist(doc);
  } else {
    showFeedback(doc, "leadero-provider-test-message", getString("pref-provider-saved"), false);
  }
}

async function handleAddProviderPersist(doc: Document) {
  const nameInput = doc.getElementById("leadero-provider-name") as HTMLInputElement;
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const messageEl = doc.getElementById("leadero-provider-test-message");
  const confirmBtn = doc.getElementById("leadero-provider-confirm-btn");

  // Validate required fields
  const name = nameInput?.value?.trim();
  const baseUrl = baseUrlInput?.value?.trim();
  if (!name || !baseUrl) {
    if (messageEl) {
      messageEl.textContent = getString("pref-provider-fields-required");
      messageEl.className = "connection-message error";
    }
    return;
  }

  // If API key provided, test connection before adding
  const apiKey = apiKeyInput?.value?.trim();
  if (apiKey) {
    const adapter = (adapterSelect?.value || "openai") as AdapterType;
    if (confirmBtn) confirmBtn.textContent = getString("pref-provider-testing");
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true, getString("pref-test-connection-testing"));

    const testSuccess = await testProviderConnectivity(
      doc, adapter, baseUrl, apiKey,
      "leadero-provider-test-status", "leadero-provider-test-message"
    );

    if (confirmBtn) confirmBtn.textContent = getString("pref-provider-add-confirm");
    if (!testSuccess) return;
  }

  // Persist the new provider
  const id = generateProviderId();
  const newProvider: ProviderConfig = {
    id,
    name,
    adapter: (adapterSelect?.value || "openai") as AdapterType,
    baseUrl,
    apiKey: apiKey || "",
    isPreset: false,
    testedAt: apiKey ? Date.now() : 0,
  };

  ConfigManager.addProvider(newProvider);
  providerFormIsNew = false;

  // Re-render everything
  renderProviderList(doc);
  renderModelList(doc);
  renderFeatureAssignment(doc);

  // Select the new provider in the list
  const list = doc.getElementById("leadero-provider-list") as any;
  if (list) {
    const items = list.querySelectorAll("richlistitem");
    for (const item of items) {
      if (item.getAttribute("value") === id) {
        list.selectedItem = item;
        break;
      }
    }
  }

  // Switch to edit mode
  showProviderDetail(doc, id);

  if (messageEl) {
    messageEl.textContent = getString("pref-provider-added-success");
    messageEl.className = "connection-message success";
  }
}

function handleProviderCancel(doc: Document) {
  providerFormIsNew = false;

  const detail = doc.getElementById("leadero-provider-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}

function handleDeleteProvider(doc: Document, providerId: string) {
  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;
  if (provider.isPreset) return; // Preset providers cannot be deleted

  const models = ConfigManager.getModelsByProvider(providerId);
  const modelWarning = models.length > 0
    ? `\n\n${getString("pref-provider-delete-models", { args: { count: String(models.length) } })}`
    : "";

  const confirmed = Services.prompt.confirm(
    null,
    "Leadero",
    `${getString("pref-provider-delete-confirm")}${modelWarning}`,
  );
  if (!confirmed) return;

  ConfigManager.removeProvider(providerId);
  renderProviderList(doc);
  renderModelList(doc);
  renderFeatureAssignment(doc);

  // Hide detail panel
  const detail = doc.getElementById("leadero-provider-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}

// ---------- Model CRUD ----------

function handleModelCancel(doc: Document) {
  modelFormIsNew = false;
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  if (cancelBtn) cancelBtn.style.display = "none";
}

async function handleModelConfirm(doc: Document) {
  if (modelFormIsNew) {
    await handleAddModel(doc);
  } else {
    // Editing is handled via real-time save, but we can show feedback
    showFeedback(doc, "leadero-model-test-message", getString("pref-model-saved"), false);
  }
}

async function handleAddModel(doc: Document) {
  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
  const maxTokensInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
  const statusEl = doc.getElementById("leadero-model-test-status");
  const messageEl = doc.getElementById("leadero-model-test-message");
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");

  // Validate required fields
  const providerId = providerSelect?.value;
  const modelId = modelIdInput?.value?.trim();

  if (!providerId || !modelId) {
    if (messageEl) {
      messageEl.textContent = getString("pref-model-fields-required");
      messageEl.className = "connection-message error";
    }
    return;
  }

  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;

  // Only test connection if API key is available
  if (provider.apiKey) {
    if (confirmBtn) confirmBtn.textContent = getString("pref-model-testing");
    if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
    if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

    const testSuccess = await testModelConnection(
      doc, provider.adapter, provider.baseUrl, provider.apiKey, modelId,
      "leadero-model-test-status", "leadero-model-test-message",
      (doc.getElementById("leadero-model-image-gen") as any)?.checked || false
    );

    if (confirmBtn) confirmBtn.textContent = getString("pref-model-add-confirm");
    if (!testSuccess) return;
  }

  // Add model
  const newModel: ModelConfig = {
    id: generateModelId(),
    name: `${provider?.name || providerId}/${modelId}`,
    modelId,
    providerId,
    temperature: parseFloat(tempInput?.value || "0.7") || 0.7,
    contextWindow: parseInt(maxTokensInput?.value || "128000") || 128000,
    thinkingEnabled: thinkingCheckbox?.checked || false,
    thinkingModel: "",
    supportsImageGen: (doc.getElementById("leadero-model-image-gen") as any)?.checked || false,
  };

  ConfigManager.addModel(newModel);
  modelFormIsNew = false;

  // Re-render everything
  renderModelList(doc);
  renderFeatureAssignment(doc);
  populateModelFilter(doc, doc.getElementById("leadero-model-filter"));

  // Show success
  if (messageEl) {
    messageEl.textContent = getString("pref-model-added-success");
    messageEl.className = "connection-message success";
  }
}

function handleDeleteModel(doc: Document, modelId: string) {
  const model = ConfigManager.getModel(modelId);
  if (!model) return;

  const confirmed = Services.prompt.confirm(
    null,
    "Leadero",
    getString("pref-model-delete-confirm"),
  );
  if (!confirmed) return;

  ConfigManager.removeModel(modelId);
  renderModelList(doc);
  renderFeatureAssignment(doc);

  // Hide detail panel
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}

// ---------- Connection Testing ----------

async function testProviderConnection(doc: Document) {
  const adapter = (doc.getElementById("leadero-provider-adapter") as any)?.value || "openai";
  const baseUrl = (doc.getElementById("leadero-provider-baseurl") as HTMLInputElement)?.value?.trim();
  const apiKey = (doc.getElementById("leadero-provider-apikey") as HTMLInputElement)?.value?.trim();
  const authMode = getProviderAuthMode(doc);

  if (!baseUrl) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-fields-required"));
    return;
  }

  // OAuth providers don't require apiKey in the field
  if (authMode === "api_key" && !apiKey) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("prefs-apikey-required"));
    return;
  }

  // OAuth providers: test auth specifically
  if (authMode === "copilot_auth") {
    await testCopilotConnection(doc);
    return;
  }
  if (authMode === "codex_auth") {
    await testCodexConnection(doc);
    return;
  }

  // New provider mode: test with form values directly
  if (providerFormIsNew) {
    await testProviderConnectivity(doc, adapter as AdapterType, baseUrl, apiKey,
      "leadero-provider-test-status", "leadero-provider-test-message");
    return;
  }

  // Edit mode: use selected provider
  const list = doc.getElementById("leadero-provider-list") as any;
  const selected = list?.selectedItem;
  if (!selected) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-select-required"));
    return;
  }

  const providerId = selected.getAttribute("value");
  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;

  const models = ConfigManager.getModelsByProvider(providerId);
  let testSuccess = false;
  if (models.length > 0) {
    testSuccess = await testModelConnection(
      doc, provider.adapter, provider.baseUrl, provider.apiKey, models[0].modelId,
      "leadero-provider-test-status", "leadero-provider-test-message",
      models[0].supportsImageGen || false
    );
  } else {
    testSuccess = await testProviderConnectivity(doc, provider.adapter, provider.baseUrl, provider.apiKey,
      "leadero-provider-test-status", "leadero-provider-test-message");
  }

  // Persist test timestamp on success
  if (testSuccess) {
    provider.testedAt = Date.now();
    ConfigManager.updateProvider(provider);
    renderProviderList(doc);
  }
}

/**
 * Test basic connectivity (API key + base URL) without a specific model.
 * Lists available models or verifies auth.
 */
async function testProviderConnectivity(
  doc: Document,
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
  statusElId: string,
  messageElId: string,
): Promise<boolean> {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    let url: string;
    let headers: Record<string, string> = {};

    if (adapter === "anthropic") {
      url = `${baseUrl}/v1/models`;
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else if (adapter === "google") {
      url = `${baseUrl}/v1beta/models?key=${apiKey}`;
    } else {
      // OpenAI compatible — list models endpoint
      url = `${baseUrl}/models`;
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const response = await Zotero.HTTP.request(
      "GET",
      url,
      {
        headers,
        responseType: "json",
        timeout: 15000,
      }
    );

    if (response.status >= 400) {
      const errorData = response.response as any;
      let errorMsg = `HTTP ${response.status}`;
      if (errorData?.error?.message) {
        errorMsg = errorData.error.message;
      }
      throw new Error(errorMsg);
    }

    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;

  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    showConnectionResultGeneric(doc, statusElId, messageElId, false, `${getString("pref-test-connection-error")} ${errorMsg}`);
    return false;
  }
}

/**
 * Test Copilot connection by fetching JWT.
 */
async function testCopilotConnection(doc: Document) {
  const statusElId = "leadero-provider-test-status";
  const messageElId = "leadero-provider-test-message";
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    await CopilotAuth.getValidJwt();
    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;
  } catch (e: any) {
    showConnectionResultGeneric(doc, statusElId, messageElId, false,
      `${getString("pref-test-connection-error")} ${e.message || String(e)}`);
    return false;
  }
}

/**
 * Test Codex connection by reading auth.json.
 */
async function testCodexConnection(doc: Document) {
  const statusElId = "leadero-provider-test-status";
  const messageElId = "leadero-provider-test-message";
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    await CodexAuth.getValidAccessToken();
    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;
  } catch (e: any) {
    showConnectionResultGeneric(doc, statusElId, messageElId, false,
      `${getString("pref-test-connection-error")} ${e.message || String(e)}`);
    return false;
  }
}

/**
 * Test model connection by adapter type.
 * Returns true on success, false on failure.
 */
async function testModelConnection(
  doc: Document,
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
  modelId: string,
  statusElId: string,
  messageElId: string,
  supportsImageGen?: boolean,
): Promise<boolean> {
  const ok = Services.prompt.confirm(null, "Leadero",
    getString("pref-test-cost-warning") || "Testing will send a real API request (max 10 tokens). Continue?");
  if (!ok) {
    const statusEl = doc.getElementById(statusElId) as HTMLElement;
    const messageEl = doc.getElementById(messageElId) as HTMLElement;
    if (statusEl) { statusEl.textContent = ""; statusEl.className = "connection-status"; }
    if (messageEl) { messageEl.textContent = ""; messageEl.className = "connection-message"; }
    return false;
  }

  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    let url: string;
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: any;

    if (adapter === "anthropic") {
      url = `${baseUrl}/v1/messages`;
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      body = {
        model: modelId,
        max_tokens: 10,
        messages: [{ role: "user", content: "Hi" }],
      };
    } else if (adapter === "google") {
      url = `${baseUrl}/v1beta/models/${modelId}:generateContent?key=${apiKey}`;
      headers = {};
      body = {
        contents: [{ parts: [{ text: "Hi" }] }],
      };
    } else {
      // OpenAI compatible
      if (supportsImageGen) {
        url = `${baseUrl}/images/generations`;
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = {
          model: modelId,
          prompt: "Hi",
          n: 1,
          size: "1024x1024",
        };
      } else {
        url = `${baseUrl}/chat/completions`;
        headers["Authorization"] = `Bearer ${apiKey}`;
        body = {
          model: modelId,
          messages: [{ role: "user", content: "Hi" }],
          max_tokens: 10,
        };
      }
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

    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;

  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    showConnectionResultGeneric(doc, statusElId, messageElId, false, `${getString("pref-test-connection-error")} ${errorMsg}`);
    return false;
  }
}

function showConnectionResultGeneric(doc: Document, statusElId: string, messageElId: string, success: boolean, message: string) {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) {
    statusEl.textContent = success ? "\u2713" : "\u2717";
    statusEl.className = `connection-status ${success ? "success" : "error"}`;
  }
  if (messageEl) {
    messageEl.textContent = message;
    messageEl.className = `connection-message ${success ? "success" : "error"}`;
  }
}

function clearTestStatus(doc: Document, statusElId: string, messageElId: string) {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;
  if (statusEl) { statusEl.textContent = ""; statusEl.className = "connection-status"; }
  if (messageEl) { messageEl.textContent = ""; messageEl.className = "connection-message"; }
}

// ==================== Soul ====================

function renderSoulList(doc: Document) {
  const soulList = doc.getElementById(`${PREFIX}-soul-list`);
  if (!soulList) return;

  const souls = SoulManager.listSouls();
  const activeSoulId = SoulManager.getActiveSoulId();

  while (soulList.firstChild) {
    soulList.removeChild(soulList.firstChild);
  }

  if (souls.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = "-- No souls --";
    emptyItem.appendChild(emptyDiv);
    soulList.appendChild(emptyItem);
    return;
  }

  souls.forEach((soul) => {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", soul.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    // Radio indicator
    const radio = doc.createElement("span");
    radio.textContent = soul.id === activeSoulId ? "\u25cf" : "\u25cb";
    radio.className = "soul-radio" + (soul.id === activeSoulId ? " active" : "");
    radio.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      SoulManager.switchSoul(soul.id);
      renderSoulList(doc);
    });
    wrapper.appendChild(radio);

    // Name
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = soul.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(nameSpan);

    // Type tag
    const typeSpan = doc.createElement("span");
    typeSpan.textContent = soul.isPreset ? getString("pref-skills-preset") : getString("pref-skills-custom-tag");
    typeSpan.className = soul.isPreset ? "adapter-tag adapter-openai" : "adapter-tag adapter-anthropic";
    typeSpan.style.cssText = "width: 60px; text-align: center; font-size: 11px; flex-shrink: 0;";
    wrapper.appendChild(typeSpan);

    // Delete button (custom only)
    if (!soul.isPreset) {
      const deleteSpan = doc.createElement("span");
      deleteSpan.textContent = "\u00d7";
      deleteSpan.style.cssText = "width: 30px; text-align: center;";
      deleteSpan.className = "list-row-delete";
      deleteSpan.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        const msg = getString("pref-soul-delete-confirm") || "Delete this custom Soul?";
        const ok = Services.prompt.confirm(null, "Leadero", msg);
        if (!ok) return;
        SoulManager.removeCustomSoul(soul.id).then(() => {
          const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
          if (detail) detail.style.display = "none";
          renderSoulList(doc);
        });
      });
      wrapper.appendChild(deleteSpan);
    } else {
      const placeholder = doc.createElement("span");
      placeholder.style.cssText = "width: 30px; flex-shrink: 0;";
      wrapper.appendChild(placeholder);
    }

    item.appendChild(wrapper);
    soulList.appendChild(item);
  });

  (soulList as any).onselect = () => {
    if (soulFormIsNew) {
      soulFormIsNew = false;
      const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
      if (cancelBtn) cancelBtn.style.display = "none";
    }
    const selectedItem = (soulList as any).selectedItem;
    if (selectedItem) {
      showSoulDetail(doc, selectedItem.getAttribute("value"));
    }
  };
}

function showSoulDetail(doc: Document, soulId?: string) {
  const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
  const viewLayer = doc.getElementById(`${PREFIX}-soul-view`) as HTMLElement | null;
  const editLayer = doc.getElementById(`${PREFIX}-soul-edit`) as HTMLElement | null;
  const confirmBtn = doc.getElementById(`${PREFIX}-soul-confirm-btn`);
  const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
  const editBtn = doc.getElementById(`${PREFIX}-soul-edit-btn`) as HTMLElement | null;
  if (!detail || !viewLayer || !editLayer || !confirmBtn) return;

  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (!soulId) {
    // New soul mode — show edit layer directly, skip view
    soulFormIsNew = true;
    detail.style.display = "";
    viewLayer.style.display = "none";
    editLayer.style.display = "";
    confirmBtn.textContent = getString("pref-soul-add");
    if (cancelBtn) cancelBtn.style.display = "";
    if (nameInput) { nameInput.value = ""; nameInput.readOnly = false; }
    if (styleInput) { styleInput.value = ""; styleInput.readOnly = false; }
    if (boundaryInput) { boundaryInput.value = ""; boundaryInput.readOnly = false; }
    if (promptInput) { promptInput.value = ""; promptInput.readOnly = false; }
    return;
  }

  // Existing soul — show view layer
  soulFormIsNew = false;
  const soul = SoulManager.getSoul(soulId);
  if (!soul) {
    detail.style.display = "none";
    return;
  }

  detail.style.display = "";
  viewLayer.style.display = "";
  editLayer.style.display = "none";

  // Fill view layer content
  const viewName = doc.getElementById(`${PREFIX}-soul-view-name`);
  const viewStyle = doc.getElementById(`${PREFIX}-soul-view-style`);
  const viewBoundary = doc.getElementById(`${PREFIX}-soul-view-boundary`);
  const viewPrompt = doc.getElementById(`${PREFIX}-soul-view-prompt`);

  if (viewName) viewName.textContent = soul.name;
  if (viewStyle) viewStyle.textContent = soul.personality || "";
  if (viewBoundary) viewBoundary.textContent = soul.constraints || "";
  if (viewPrompt) viewPrompt.textContent = SoulManager.buildSystemPrompt(soulId);

  // Edit button: show only for custom souls
  if (editBtn) editBtn.style.display = soul.isPreset ? "none" : "";
}

function switchToSoulEdit(doc: Document) {
  const viewLayer = doc.getElementById(`${PREFIX}-soul-view`) as HTMLElement | null;
  const editLayer = doc.getElementById(`${PREFIX}-soul-edit`) as HTMLElement | null;
  const confirmBtn = doc.getElementById(`${PREFIX}-soul-confirm-btn`);
  const cancelBtn = doc.getElementById(`${PREFIX}-soul-cancel-btn`) as HTMLElement | null;
  if (!viewLayer || !editLayer || !confirmBtn) return;

  // Fill edit form from current soul
  const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
  const selected = soulList?.selectedItem;
  if (!selected) return;
  const soulId = selected.getAttribute("value");
  const soul = SoulManager.getSoul(soulId);
  if (!soul) return;

  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (nameInput) { nameInput.value = soul.name; nameInput.readOnly = false; }
  if (styleInput) { styleInput.value = soul.personality || ""; styleInput.readOnly = false; }
  if (boundaryInput) { boundaryInput.value = soul.constraints || ""; boundaryInput.readOnly = false; }
  if (promptInput) { promptInput.value = SoulManager.buildSystemPrompt(soulId); promptInput.readOnly = false; }

  viewLayer.style.display = "none";
  editLayer.style.display = "";
  confirmBtn.textContent = getString("pref-soul-save");
  (confirmBtn as HTMLElement).style.display = "";
  if (cancelBtn) (cancelBtn as HTMLElement).style.display = "";
}

function handleSoulConfirm(doc: Document) {
  const nameInput = doc.getElementById(`${PREFIX}-soul-name`) as HTMLInputElement;
  const styleInput = doc.getElementById(`${PREFIX}-soul-style`) as HTMLTextAreaElement;
  const boundaryInput = doc.getElementById(`${PREFIX}-soul-boundary`) as HTMLTextAreaElement;
  const promptInput = doc.getElementById(`${PREFIX}-soul-system-prompt`) as HTMLTextAreaElement;

  if (soulFormIsNew) {
    const name = nameInput?.value?.trim();
    if (!name) {
      Services.prompt.alert(null, "Leadero", getString("pref-soul-fields-required") || "Name is required");
      return;
    }

    const newSoul: any = {
      id: `custom-${Date.now()}`,
      name,
      personality: styleInput?.value?.trim() || name,
      constraints: boundaryInput?.value?.trim() || "",
      systemPrompt: promptInput?.value || "",
      isPreset: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    SoulManager.addCustomSoul(newSoul).then(() => {
      renderSoulList(doc);
      const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
      if (soulList) {
        const items = soulList.getElementsByAttribute("value", newSoul.id);
        if (items.length) soulList.selectedItem = items[0];
      }
      showSoulDetail(doc, newSoul.id);
    });
  } else {
    const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
    const selected = soulList?.selectedItem;
    if (!selected) return;

    const soulId = selected.getAttribute("value");
    const soul = SoulManager.getSoul(soulId);
    if (!soul || soul.isPreset) return;

    SoulManager.updateSoul(soulId, {
      name: nameInput?.value?.trim() || soul.name,
      personality: styleInput?.value?.trim() || "",
      constraints: boundaryInput?.value?.trim() || "",
      systemPrompt: promptInput?.value || "",
    }).then(() => {
      renderSoulList(doc);
      const restored = (soulList as any).getElementsByAttribute("value", soulId);
      if (restored.length) soulList.selectedItem = restored[0];
      showSoulDetail(doc, soulId);
    });
  }
}

function handleSoulCancel(doc: Document) {
  if (soulFormIsNew) {
    // New mode cancel → hide detail entirely
    const detail = doc.getElementById(`${PREFIX}-soul-detail`) as HTMLElement | null;
    if (detail) detail.style.display = "none";
    soulFormIsNew = false;
  } else {
    // Edit mode cancel → switch back to view for current soul
    const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
    const selected = soulList?.selectedItem;
    const soulId = selected?.getAttribute("value");
    showSoulDetail(doc, soulId);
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
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-skills-loaded");
    emptyItem.appendChild(emptyDiv);
    skillsList.appendChild(emptyItem);
    return;
  }

  // Migrate renamed skill IDs in skills.disabled preference (run once)
  let disabledSkills: string[] = safeJsonParse<string[]>((getPref("skills.disabled") as string) || "[]", []);
  if (!getPrefDynamic("skills.migrationV2Done")) {
    const skillIdMapping: Record<string, string> = {
      "search-items": "search-library",
      "smart-summary": "summarize-paper",
      "smart-recommend": "recommend-papers",
      "list-items-without-pdf": "list-missing-pdfs",
      "sort-by-relevance": "sort-items-by-relevance",
    };
    const migrated = disabledSkills.map((id: string) => skillIdMapping[id] || id);
    if (migrated.some((id, i) => id !== disabledSkills[i])) {
      setPref("skills.disabled", JSON.stringify(migrated));
      disabledSkills = migrated;
    }
    setPrefDynamic("skills.migrationV2Done", true);
  }

  const grouped = new Map<string, typeof skills>();
  for (const skill of skills) {
    const cat = skill.category || "other";
    if (!grouped.has(cat)) {
      grouped.set(cat, []);
    }
    grouped.get(cat)!.push(skill);
  }

  for (const [category, items] of grouped) {
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty";
    headerDiv.style.fontWeight = "600";
    headerDiv.textContent = category;
    headerItem.appendChild(headerDiv);
    skillsList.appendChild(headerItem);

    for (const skill of items) {
      const item = createXUL(doc, "richlistitem");
      (item as any).value = skill.id;

      const wrapper = doc.createElement("div");
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";

      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = !disabledSkills.includes(skill.id);
      checkbox.style.cssText = "width: 24px; margin: 0;";
      checkbox.addEventListener("change", () => {
        toggleSkill(skill.id, checkbox.checked);
      });

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = skill.name;
      nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

      const typeSpan = doc.createElement("span");
      if (skill.isPreset) {
        typeSpan.textContent = getString("prefs-skill-tag-preset");
        typeSpan.style.cssText = "width: 60px; color: #2196f3; font-size: 12px; white-space: nowrap; text-align: center;";
      } else {
        typeSpan.textContent = getString("prefs-skill-tag-builtin");
        typeSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";
      }

      wrapper.appendChild(checkbox);
      wrapper.appendChild(nameSpan);
      wrapper.appendChild(typeSpan);
      item.appendChild(wrapper);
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
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("prefs-no-prompts-loaded");
    emptyItem.appendChild(emptyDiv);
    promptsList.appendChild(emptyItem);
    return;
  }

  for (const tpl of templates) {
    const item = createXUL(doc, "richlistitem");
    (item as any).value = tpl.id;

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    const nameSpan = doc.createElement("span");
    nameSpan.textContent = `${tpl.name} \u2014 ${tpl.description}`;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    const sourceSpan = doc.createElement("span");
    if (tpl.source === "builtin") {
      sourceSpan.textContent = getString("prefs-prompt-tag-builtin");
      sourceSpan.style.cssText = "width: 60px; color: #2196f3; font-size: 12px; white-space: nowrap; text-align: center;";
    } else {
      sourceSpan.textContent = getString("prefs-prompt-tag-custom");
      sourceSpan.style.cssText = "width: 60px; color: #4caf50; font-size: 12px; white-space: nowrap; text-align: center;";
    }

    wrapper.appendChild(nameSpan);
    wrapper.appendChild(sourceSpan);
    item.appendChild(wrapper);

    // Add Edit and Refresh links for custom templates only
    if (tpl.source === "custom" && tpl.filePath) {
      const editLink = doc.createElement("span");
      editLink.textContent = "Edit";
      editLink.className = "pref-action-link";
      editLink.style.cursor = "pointer";
      editLink.addEventListener("click", () => handlePromptEdit(tpl.id));

      const refreshLink = doc.createElement("span");
      refreshLink.textContent = "Refresh";
      refreshLink.className = "pref-action-link";
      refreshLink.style.cursor = "pointer";
      refreshLink.addEventListener("click", async () => {
        try {
          await promptTemplateManager.reload();
          updatePromptsList(doc);
        } catch (error: any) {
          Services.prompt.alert(null, "Leadero", getString("prefs-refresh-templates-failed", { args: { error: error.message } }));
        }
      });

      wrapper.appendChild(editLink);
      wrapper.appendChild(refreshLink);
    }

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
    Services.prompt.alert(null, "Leadero", getString("prefs-cannot-edit-builtin"));
    return;
  }

  // Copy file path to clipboard using ClipboardManager (handles Zotero/XPCOM/Web APIs)
  const success = await writeClipboard(template.filePath);
  if (!success) {
    Services.prompt.alert(null, "Leadero", getString("prefs-copy-path-failed", { args: { path: template.filePath } }));
    return;
  }

  Services.prompt.alert(null, "Leadero", getString("prefs-path-copied", { args: { path: template.filePath } }));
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
    const headerItem = createXUL(doc, "richlistitem");
    headerItem.setAttribute("disabled", "true");
    const headerDiv = doc.createElement("div");
    headerDiv.className = "list-empty";
    headerDiv.style.fontWeight = "600";
    headerDiv.textContent = category;
    headerItem.appendChild(headerDiv);
    shortcutsList.appendChild(headerItem);

    for (const shortcut of items) {
      const item = createXUL(doc, "richlistitem");
      (item as any).value = shortcut.id;

      const wrapper = doc.createElement("div");
      wrapper.style.display = "flex";
      wrapper.style.alignItems = "center";

      const nameSpan = doc.createElement("span");
      nameSpan.textContent = shortcut.name;
      nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

      const keySpan = doc.createElement("span");
      keySpan.textContent = formatShortcutKey(shortcut.currentKey);
      keySpan.style.cssText = "width: 120px; font-family: monospace; font-size: 12px; white-space: nowrap; text-align: center;";

      wrapper.appendChild(nameSpan);
      wrapper.appendChild(keySpan);
      item.appendChild(wrapper);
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
//       "ask_leadero - Send query to Leadero agent",
//     ];
//     for (const tool of tools) {
//       const label = createXUL(doc, "label");
//       label.textContent = `• ${tool}`;
//       toolsList.appendChild(label);
//     }
//   }
// }

// ==================== Event Binding ====================

function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Soul add button
  doc.getElementById(`${PREFIX}-soul-add-btn`)?.addEventListener("click", () => {
    const soulList = doc.getElementById(`${PREFIX}-soul-list`) as any;
    if (soulList) soulList.clearSelection();
    showSoulDetail(doc);
  });

  // Soul edit button (switch from view to edit mode)
  doc.getElementById(`${PREFIX}-soul-edit-btn`)?.addEventListener("click", () => {
    switchToSoulEdit(doc);
  });

  // Soul confirm button
  doc.getElementById(`${PREFIX}-soul-confirm-btn`)?.addEventListener("click", () => {
    handleSoulConfirm(doc);
  });

  // Soul cancel button
  doc.getElementById(`${PREFIX}-soul-cancel-btn`)?.addEventListener("click", () => {
    handleSoulCancel(doc);
  });

  // Soul import button
  doc.getElementById(`${PREFIX}-soul-import-btn`)?.addEventListener("click", async () => {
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
        renderSoulList(doc);
      } catch (e) {
        Services.prompt.alert(null, "Leadero", getString("prefs-soul-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
    }
  });
}

function bindButtonEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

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
      Services.prompt.alert(null, "Leadero", (e as Error).message || "Failed to select directory");
    }
  });

  // Skills: CORE API Key
  function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
    const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
    if (!input) return;
    input.value = (getPrefDynamic(prefKey) as string) || "";
    input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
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

  // ── PDF Finder Custom Sources ──
  {
    const customSources = doc.getElementById(`${PREFIX}-pdffinder-custom-sources`) as HTMLTextAreaElement | null;
    if (customSources) {
      customSources.value = (getPrefDynamic("pdfFinder.customSources") as string) || "";
      customSources.addEventListener("input", () => setPrefDynamic("pdfFinder.customSources", customSources.value));
    }
  }

  // ── MinerU PDF Parser ──
  {
    const mineruEnabled = doc.getElementById(`${PREFIX}-mineru-enabled`) as HTMLInputElement | null;
    if (mineruEnabled) {
      mineruEnabled.checked = (getPref("pdfParser.mineru.enabled") as boolean) ?? false;
      mineruEnabled.addEventListener("change", () => setPref("pdfParser.mineru.enabled", mineruEnabled.checked));
    }

    const mineruUrl = doc.getElementById(`${PREFIX}-mineru-server-url`) as HTMLInputElement | null;
    if (mineruUrl) {
      mineruUrl.value = (getPref("pdfParser.mineru.serverUrl") as string) || "http://127.0.0.1:8000";
      mineruUrl.addEventListener("input", () => setPref("pdfParser.mineru.serverUrl", mineruUrl.value));
    }

    bindApiKeyField(doc, "mineru-api-key", "pdfParser.mineru.apiKey");

    function bindMenulist(elementId: string, prefKey: string, defaultValue: string) {
      const el = doc.getElementById(`${PREFIX}-${elementId}`) as any;
      if (!el) return;
      el.value = (getPref(prefKey as any) as string) || defaultValue;
      el.addEventListener("command", () => setPref(prefKey as any, el.value));
    }

    bindMenulist("mineru-backend", "pdfParser.mineru.backend", "hybrid-auto-engine");
    bindMenulist("mineru-parse-method", "pdfParser.mineru.parseMethod", "auto");
    bindMenulist("mineru-lang", "pdfParser.mineru.lang", "ch");

    const mineruFormula = doc.getElementById(`${PREFIX}-mineru-formula`) as HTMLInputElement | null;
    if (mineruFormula) {
      mineruFormula.checked = (getPref("pdfParser.mineru.formulaEnable") as boolean) ?? true;
      mineruFormula.addEventListener("change", () => setPref("pdfParser.mineru.formulaEnable", mineruFormula.checked));
    }

    const mineruTable = doc.getElementById(`${PREFIX}-mineru-table`) as HTMLInputElement | null;
    if (mineruTable) {
      mineruTable.checked = (getPref("pdfParser.mineru.tableEnable") as boolean) ?? true;
      mineruTable.addEventListener("change", () => setPref("pdfParser.mineru.tableEnable", mineruTable.checked));
    }

    const mineruImages = doc.getElementById(`${PREFIX}-mineru-images`) as HTMLInputElement | null;
    if (mineruImages) {
      mineruImages.checked = (getPref("pdfParser.mineru.returnImages") as boolean) ?? false;
      mineruImages.addEventListener("change", () => setPref("pdfParser.mineru.returnImages", mineruImages.checked));
    }

    const mineruTimeout = doc.getElementById(`${PREFIX}-mineru-timeout`) as HTMLInputElement | null;
    if (mineruTimeout) {
      mineruTimeout.value = String((getPref("pdfParser.mineru.timeout") as number) || 300);
      mineruTimeout.addEventListener("input", () => setPref("pdfParser.mineru.timeout", Number(mineruTimeout.value) || 300));
    }

    // MinerU: Test connection
    const testBtn = doc.getElementById(`${PREFIX}-mineru-test-btn`);
    testBtn?.addEventListener("click", async () => {
      const url = mineruUrl?.value?.trim() || "";
      if (!url) {
        showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, "请填写服务地址");
        return;
      }

      clearTestStatus(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`);
      try {
        const { checkHealth } = await import("../core/pdf/MinerUClient");
        const result = await checkHealth(url);
        if (result.healthy) {
          const ver = result.version ? ` (v${result.version})` : "";
          showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, true, `连接成功${ver}`);
        } else {
          showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, result.error || "服务不健康");
        }
      } catch (e: any) {
        showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, (e as Error).message || "连接失败");
      }
    });
  }

  // Skills: Enable all
  const enableAllBtn = doc.getElementById(`${PREFIX}-skills-enable-all`);
  enableAllBtn?.addEventListener("click", () => {
    setPref("skills.disabled", "[]");
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
  });

  // Skills: Disable all
  const disableAllBtn = doc.getElementById(`${PREFIX}-skills-disable-all`);
  disableAllBtn?.addEventListener("click", () => {
    const allSkills = SkillManager.listSkills();
    setPref("skills.disabled", JSON.stringify(allSkills.map(s => s.id)));
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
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
        Services.prompt.alert(null, "Leadero", getString("prefs-skills-dir-required"));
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
        Services.prompt.alert(null, "Leadero", getString("prefs-skills-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
      Services.prompt.alert(null, "Leadero", (e as Error).message || "Failed to open file picker");
    }
  });

  // Skills: Refresh
  const refreshBtn = doc.getElementById(`${PREFIX}-skills-refresh`);
  refreshBtn?.addEventListener("click", async () => {
    await SkillManager.reload();
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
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
      Services.prompt.alert(null, "Leadero", (e as Error).message || "Failed to select directory");
    }
  });

  // Prompts: Refresh
  const refreshPromptsBtn = doc.getElementById(`${PREFIX}-prompts-refresh`);
  refreshPromptsBtn?.addEventListener("click", async () => {
    await promptTemplateManager.reload();
    updatePromptsList(doc);
    reapplyListFilter(doc, `${PREFIX}-prompts-list`);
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
      "Leadero",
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
        "Leadero",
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
          Services.prompt.alert(null, "Leadero", getString("prefs-shortcut-update-failed"));
        }
      }
    } else {
      Services.prompt.alert(null, "Leadero", getString("prefs-shortcut-select-required"));
    }
  });
}

// ========== Action Feedback ==========

function showFeedback(doc: Document, id: string, message: string, isError: boolean) {
  const el = doc.getElementById(id);
  if (!el) return;
  el.textContent = message;
  el.setAttribute("style", `font-size: 12px; margin-left: 8px; color: ${isError ? "var(--color-danger, #dc3545)" : "var(--color-accent)"};`);
  setTimeout(() => { el.textContent = ""; el.removeAttribute("style"); }, 3000);
}

// ==================== Dictionary Manager ====================

const DICT_LIST_ID = "zotero-prefpane-__addonRef__-dict-list";
const DICT_STATS_ID = "zotero-prefpane-__addonRef__-dict-stats";
const DICT_CUSTOM_ID = "zotero-prefpane-__addonRef__-dict-custom-words";
const DICT_SAVE_CUSTOM_ID = "zotero-prefpane-__addonRef__-dict-save-custom";
const DICT_IMPORT_ID = "zotero-prefpane-__addonRef__-dict-import";

function getDictManager() {
  return import("../core/research/DictionaryManager").then(m => m.default);
}

async function renderDictList(doc: Document) {
  const list = doc.getElementById(DICT_LIST_ID);
  if (!list) return;
  while (list.firstChild) list.removeChild(list.firstChild);

  const dm = await getDictManager();
  const dicts = dm.getAllDictionaries();

  for (const dict of dicts) {
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", dict.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    // Checkbox
    const checkbox = doc.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = dm.isEnabled(dict.id);
    checkbox.style.cssText = "width: 14px; height: 14px; margin: 0 4px;";
    if (dict.source === "builtin") {
      checkbox.checked = true; // always enabled
    }
    checkbox.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      if (dict.source !== "builtin") {
        dm.toggleDict(dict.id, (e.target as HTMLInputElement).checked);
        updateDictStats(doc);
      }
    });
    wrapper.appendChild(checkbox);

    // Name
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = dict.name;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(nameSpan);

    // Language
    const langSpan = doc.createElement("span");
    const langKey = dict.lang === "zh" ? "pref-dict-lang-zh" : dict.lang === "en" ? "pref-dict-lang-en" : "pref-dict-lang-mixed";
    langSpan.textContent = getString(langKey) || dict.lang;
    langSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: 12px; text-align: center; white-space: nowrap;";
    wrapper.appendChild(langSpan);

    // Word count
    const wordsSpan = doc.createElement("span");
    if (dict.source === "builtin") {
      wordsSpan.textContent = String(dict.estimatedWords || 0);
    } else if (dm.isInstalled(dict.id)) {
      wordsSpan.textContent = "...";
      dm.getWordCount(dict.id).then(count => {
        wordsSpan.textContent = String(count);
      }).catch(() => { wordsSpan.textContent = "-"; });
    } else {
      wordsSpan.textContent = "-";
    }
    wordsSpan.style.cssText = "width: 70px; font-size: 12px; text-align: center;";
    wrapper.appendChild(wordsSpan);

    // Source
    const sourceSpan = doc.createElement("span");
    if (dict.source === "builtin") {
      sourceSpan.textContent = getString("pref-dict-source-builtin") || "Built-in";
    } else if (dict.source === "imported") {
      sourceSpan.textContent = getString("pref-dict-source-imported") || "Imported";
    } else {
      // Extract short source name from id (e.g., "thuocl-it" → "THUOCL")
      const sourceName = dict.id.split("-")[0].toUpperCase();
      sourceSpan.textContent = sourceName;
    }
    sourceSpan.style.cssText = "width: 70px; color: var(--fill-secondary); font-size: 11px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(sourceSpan);

    // License
    const licenseSpan = doc.createElement("span");
    licenseSpan.textContent = dict.license === "Built-in" ? "" : dict.license;
    licenseSpan.style.cssText = "width: 60px; color: var(--fill-secondary); font-size: 11px; text-align: center; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";
    wrapper.appendChild(licenseSpan);

    // Action button area
    const actionSpan = doc.createElement("span");
    actionSpan.style.cssText = "width: 80px; text-align: center;";

    if (dict.source === "builtin") {
      // No action for built-in
    } else if (!dm.isInstalled(dict.id) && dict.source === "downloadable") {
      const downloadBtn = doc.createElement("span");
      downloadBtn.textContent = getString("pref-dict-download") || "Download";
      downloadBtn.style.cssText = "color: var(--color-accent); cursor: pointer; font-size: 12px;";
      downloadBtn.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        downloadBtn.textContent = getString("pref-dict-downloading") || "Downloading...";
        downloadBtn.style.pointerEvents = "none";
        try {
          await dm.downloadDictionary(dict.id, (msg: string) => {
            downloadBtn.textContent = msg;
          });
          renderDictList(doc);
          updateDictStats(doc);
        } catch (err: any) {
          downloadBtn.textContent = getString("pref-dict-download") || "Download";
          downloadBtn.style.pointerEvents = "";
          Services.prompt.alert(null, "Leadero",
            getString("pref-dict-download-failed", { args: { error: err.message } }) || `Download failed: ${err.message}`);
        }
      });
      actionSpan.appendChild(downloadBtn);
    } else if (dm.isInstalled(dict.id)) {
      const deleteBtn = doc.createElement("span");
      deleteBtn.textContent = getString("pref-dict-delete") || "Delete";
      deleteBtn.style.cssText = "color: var(--color-danger, #dc3545); cursor: pointer; font-size: 12px;";
      deleteBtn.addEventListener("click", async (e: Event) => {
        e.stopPropagation();
        const confirmed = Services.prompt.confirm(null, "Leadero",
          getString("pref-dict-delete-confirm", { args: { name: dict.name } }) || `Delete "${dict.name}"?`);
        if (confirmed) {
          await dm.deleteDictionary(dict.id);
          renderDictList(doc);
          updateDictStats(doc);
        }
      });
      actionSpan.appendChild(deleteBtn);
    }

    wrapper.appendChild(actionSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  updateDictStats(doc);
  bindDictEvents(doc);
}

async function updateDictStats(doc: Document) {
  const statsEl = doc.getElementById(DICT_STATS_ID);
  if (!statsEl) return;

  const dm = await getDictManager();
  const prefs = dm.getPrefs();
  const enabledCount = prefs.enabled.length;
  let totalWords = 0;

  for (const id of prefs.enabled) {
    try {
      const count = await dm.getWordCount(id);
      totalWords += count;
    } catch { /* skip */ }
  }

  statsEl.textContent = getString("pref-dict-stats", { args: { count: enabledCount, words: totalWords } })
    || `${enabledCount} dictionaries enabled, ${totalWords} words total`;
  statsEl.setAttribute("data-l10n-id", "");
}

function bindDictEvents(doc: Document) {
  // Import button
  const importBtn = doc.getElementById(DICT_IMPORT_ID);
  if (importBtn && !importBtn.hasAttribute("data-bound")) {
    importBtn.setAttribute("data-bound", "true");
    importBtn.addEventListener("click", async () => {
      try {
        const { openFile } = await import("../utils/filePicker");
        const filePath = await openFile({
          title: getString("pref-dict-import-title") || "Import Dictionary",
          filters: [{ name: "Text", extensions: ["txt", "csv", "tsv"] }],
        });
        if (!filePath) return;

        // Ask for name
        const nameInput = { value: "" };
        const ok = Services.prompt.prompt(
          null, "Leadero",
          getString("pref-dict-import-name-prompt") || "Enter dictionary name",
          nameInput, null, null,
        );
        if (!ok || !nameInput.value.trim()) return;

        const dm = await getDictManager();
        const pathStr = Array.isArray(filePath) ? filePath[0] : filePath;
        const fileName = pathStr.split(/[\\/]/).pop() || "dictionary.txt";
        await dm.importDictionary(pathStr, fileName, nameInput.value.trim(), "zh");
        renderDictList(doc);
        Services.prompt.alert(null, "Leadero",
          getString("pref-dict-import-success", { args: { name: nameInput.value.trim(), count: "?" } })
          || `Dictionary "${nameInput.value.trim()}" imported`);
      } catch (err: any) {
        Services.prompt.alert(null, "Leadero",
          getString("pref-dict-import-failed", { args: { error: err.message } }) || `Import failed: ${err.message}`);
      }
    });
  }

  // Save custom words button
  const saveBtn = doc.getElementById(DICT_SAVE_CUSTOM_ID);
  if (saveBtn && !saveBtn.hasAttribute("data-bound")) {
    saveBtn.setAttribute("data-bound", "true");
    saveBtn.addEventListener("click", async () => {
      const textarea = doc.getElementById(DICT_CUSTOM_ID) as HTMLTextAreaElement | null;
      if (!textarea) return;

      const words = textarea.value.split("\n")
        .map(w => w.trim())
        .filter(w => w.length >= 2);

      const dm = await getDictManager();
      dm.setCustomWords(words);
      showFeedback(doc, DICT_SAVE_CUSTOM_ID, getString("pref-dict-saved") || "Saved", false);
    });
  }
}

// ========== List Filters ==========

function reapplyListFilter(doc: Document, listId: string) {
  const filterInput = doc.querySelector(`[data-filter-target="${listId}"]`) as HTMLInputElement | null;
  if (!filterInput?.value) return;
  const list = doc.getElementById(listId);
  if (!list) return;
  const query = filterInput.value.toLowerCase();
  Array.from(list.children).forEach((item) => {
    const text = item.textContent?.toLowerCase() || "";
    (item as HTMLElement).style.display = text.includes(query) ? "" : "none";
  });
}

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
        (item as HTMLElement).style.display = text.includes(query) ? "" : "none";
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
