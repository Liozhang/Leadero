import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType, AuthMode } from "../../types/provider";
import { generateProviderId, generateModelId, ADAPTER_NAMES } from "../../types/provider";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import { logError, showFeedback, showConnectionResultGeneric, clearTestStatus, createXUL } from "./prefUtils";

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

export function initProviderModelUI(doc: Document) {
  try { renderProviderList(doc); } catch (e) { logError("renderProviderList", e); }
  try { renderModelList(doc); } catch (e) { logError("renderModelList", e); }
  try { renderFeatureAssignment(doc); } catch (e) { logError("renderFeatureAssignment", e); }
  bindProviderModelEvents(doc);
}

// ---------- Provider List ----------

export function renderProviderList(doc: Document) {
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

export function renderModelList(doc: Document, filterProviderId?: string) {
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

export function renderFeatureAssignment(doc: Document) {
  const features = ["translation", "chat", "agent", "vision", "metadata", "embedding", "image-gen", "image-edit"] as const;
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
        item.setAttribute("value", model.modelId);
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
  const features = ["translation", "chat", "agent", "vision", "metadata", "embedding", "image-gen", "image-edit"] as const;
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
