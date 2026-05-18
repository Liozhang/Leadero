import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType, AuthMode } from "../../types/provider";
import { generateProviderId, generateModelId, ADAPTER_NAMES, PRESET_PROVIDERS } from "../../types/provider";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import { logError, showFeedback, showConnectionResultGeneric, clearTestStatus, createXUL } from "./prefUtils";

// ==================== AI Provider / Model / Feature ====================

const ALL_FEATURES = ["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"] as const;
type FeatureKey = typeof ALL_FEATURES[number];

/** Track whether the model form is in "add new" mode */
let modelFormIsNew = false;

/** Track whether the provider form is in "add new" mode */
let providerFormIsNew = false;
let copilotLoginCancelled = { value: false };

/** Currently selected model ID in the unified list */
let currentSelectedModelId: string | null = null;

// ---------- Auth Section Helpers ----------

function getProviderAuthMode(providerId?: string): AuthMode {
  if (!providerId || providerFormIsNew) return "api_key";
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
    } catch (_) {
      // Browser launch failed — show URL for manual copy
      Services.prompt.alert(null, "GitHub Copilot",
        `Could not open browser. Please visit: ${device.verification_uri}`);
    }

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
    } catch (_) {
      Services.prompt.alert(null, "Codex (ChatGPT)",
        `Could not open browser. Please visit: ${device.verification_uri}`);
    }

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

// ==================== Init ====================

export function initProviderModelUI(doc: Document) {
  try { renderUnifiedModelList(doc); } catch (e) { logError("renderUnifiedModelList", e); }
  try { populatePresetProviderSelect(doc); } catch (e) { logError("populatePresetProviderSelect", e); }
  bindUnifiedEvents(doc);
}

// ==================== Unified Model List ====================

/** Build a map of modelId -> feature names that use it */
function buildFeatureMap(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const feature of ALL_FEATURES) {
    const assignedModelId = ConfigManager.getModelForFeature(feature as any);
    if (!assignedModelId) continue;
    const existing = map.get(assignedModelId) || [];
    existing.push(feature);
    map.set(assignedModelId, existing);
  }
  return map;
}

/** Format feature names for badge display */
function formatFeatureBadge(features: string[]): string {
  return features.map(f => {
    // Capitalize first letter
    const parts = f.split("-");
    return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join("");
  }).join(",");
}

export function renderUnifiedModelList(doc: Document) {
  const list = doc.getElementById("leadero-model-list");
  if (!list) return;

  while (list.firstChild) list.removeChild(list.firstChild);

  const allModels = ConfigManager.getAllModels();
  const providers = ConfigManager.getAllProviders();
  const featureMap = buildFeatureMap();

  if (allModels.length === 0) {
    const emptyItem = createXUL(doc, "richlistitem");
    emptyItem.setAttribute("disabled", "true");
    const emptyDiv = doc.createElement("div");
    emptyDiv.className = "list-empty";
    emptyDiv.textContent = getString("pref-no-models") || "-- No models --";
    emptyItem.appendChild(emptyDiv);
    list.appendChild(emptyItem);
    return;
  }

  for (const model of allModels) {
    const provider = providers.find(p => p.id === model.providerId);
    const item = createXUL(doc, "richlistitem");
    item.setAttribute("value", model.id);

    const wrapper = doc.createElement("div");
    wrapper.style.display = "flex";
    wrapper.style.alignItems = "center";

    // Model ID (flex:1)
    const nameSpan = doc.createElement("span");
    nameSpan.textContent = model.modelId;
    nameSpan.style.cssText = "flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;";

    // Provider name (130px)
    const providerSpan = doc.createElement("span");
    providerSpan.textContent = provider?.name || "";
    providerSpan.style.cssText = "width: 130px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; text-align: center;";

    // Temperature (50px)
    const tempSpan = doc.createElement("span");
    tempSpan.textContent = `T:${model.temperature}`;
    tempSpan.style.cssText = "width: 50px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    // Context window (65px)
    const contextSpan = doc.createElement("span");
    contextSpan.textContent = `${model.contextWindow}`;
    contextSpan.style.cssText = "width: 65px; color: var(--fill-secondary); font-size: 12px; white-space: nowrap; text-align: center;";

    // Feature badges (80px)
    const featureSpan = doc.createElement("span");
    const assignedFeatures = featureMap.get(model.modelId) || [];
    if (assignedFeatures.length > 0) {
      const badge = doc.createElement("span");
      badge.className = "feature-badge";
      badge.textContent = formatFeatureBadge(assignedFeatures);
      featureSpan.appendChild(badge);
    }
    featureSpan.style.cssText = "width: 80px; text-align: center;";

    // Delete (30px)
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
    wrapper.appendChild(contextSpan);
    wrapper.appendChild(featureSpan);
    wrapper.appendChild(deleteSpan);
    item.appendChild(wrapper);
    list.appendChild(item);
  }

  // Restore selection if there was one
  if (currentSelectedModelId) {
    const items = list.querySelectorAll("richlistitem");
    for (const item of items) {
      if (item.getAttribute("value") === currentSelectedModelId) {
        (list as any).selectedItem = item;
        break;
      }
    }
  }
}

// ==================== Feature Checkboxes ====================

function updateFeatureCheckboxes(doc: Document, modelId: string) {
  for (const feature of ALL_FEATURES) {
    const checkbox = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (!checkbox) continue;
    const assignedModelId = ConfigManager.getModelForFeature(feature as any);
    checkbox.checked = assignedModelId === modelId;
  }
}

function handleFeatureCheckboxChange(doc: Document, feature: string, checked: boolean) {
  const modelId = currentSelectedModelId;
  if (!modelId) return;

  const model = ConfigManager.getModel(modelId);
  if (!model) return;

  if (checked) {
    ConfigManager.setModelForFeature(feature as any, model.modelId);
  } else {
    ConfigManager.setModelForFeature(feature as any, "");
  }

  // Refresh feature badges in list
  renderUnifiedModelList(doc);
}

// ==================== Provider Info (Read-only in Detail) ====================

function showProviderInfo(doc: Document, providerId: string) {
  const providerInfoEl = doc.getElementById("leadero-provider-info") as HTMLElement | null;
  if (!providerInfoEl) return;

  const provider = ConfigManager.getProvider(providerId);
  const emptyEl = doc.getElementById("leadero-provider-empty") as HTMLElement | null;
  if (!provider) {
    providerInfoEl.style.display = "none";
    if (emptyEl) emptyEl.style.display = "";
    return;
  }
  if (emptyEl) emptyEl.style.display = "none";

  providerInfoEl.style.display = "";

  const nameEl = doc.getElementById("leadero-provider-info-name") as HTMLElement | null;
  const adapterEl = doc.getElementById("leadero-provider-info-adapter") as HTMLElement | null;
  const urlEl = doc.getElementById("leadero-provider-info-baseurl") as HTMLElement | null;
  const keyEl = doc.getElementById("leadero-provider-info-apikey") as HTMLElement | null;

  if (nameEl) nameEl.textContent = provider.name;
  if (adapterEl) adapterEl.textContent = ADAPTER_NAMES[provider.adapter] || provider.adapter;
  if (urlEl) urlEl.textContent = provider.baseUrl;
  if (keyEl) keyEl.textContent = provider.apiKey ? `${provider.apiKey.slice(0, 4)}${"*".repeat(12)}` : "(not set)";

  // Show/hide auth section based on authMode
  updateAuthSectionVisibility(doc, provider.authMode || "api_key");
}

// ==================== Provider Edit Toggle ====================

function handleProviderEditToggle(doc: Document) {
  const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
  const toggleBtn = doc.getElementById("leadero-provider-edit-btn") as HTMLElement | null;
  if (!editPanel) return;

  const isVisible = editPanel.style.display !== "none";
  editPanel.style.display = isVisible ? "none" : "";

  if (toggleBtn) {
    toggleBtn.textContent = isVisible
      ? getString("pref-provider-edit")
      : getString("pref-provider-edit-cancel");
  }

  if (!isVisible) {
    // Opening edit: populate with current provider info
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    if (providerId) {
      const provider = ConfigManager.getProvider(providerId);
      if (provider) {
        providerFormIsNew = false;
        const nameInput = doc.getElementById("leadero-provider-name") as HTMLInputElement;
        const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
        const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
        const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;

        if (nameInput) nameInput.value = provider.name;
        if (adapterSelect) adapterSelect.value = provider.adapter;
        if (baseUrlInput) baseUrlInput.value = provider.baseUrl;
        if (apiKeyInput) apiKeyInput.value = provider.apiKey;

        clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
      }
    }
  } else {
    providerFormIsNew = false;
  }
}

// ==================== Preset Provider Quick Add ====================

function populatePresetProviderSelect(doc: Document) {
  const select = doc.getElementById("leadero-preset-provider-select") as any;
  if (!select) return;

  let popup = select.menupopup;
  if (!popup) popup = select.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  // Placeholder
  const placeholder = createXUL(doc, "menuitem");
  placeholder.setAttribute("label", getString("pref-preset-provider-placeholder") || "-- Quick add provider --");
  placeholder.setAttribute("value", "");
  popup.appendChild(placeholder);

  const providers = ConfigManager.getAllProviders();
  const configuredIds = new Set(providers.filter(p => p.apiKey || isProviderOAuthActive(p)).map(p => p.id));

  for (const preset of PRESET_PROVIDERS) {
    // Only show presets that are NOT yet configured
    if (configuredIds.has(preset.id)) continue;

    const item = createXUL(doc, "menuitem");
    item.setAttribute("label", preset.name);
    item.setAttribute("value", preset.id);
    popup.appendChild(item);
  }

  select.value = "";
}

function handlePresetProviderQuickAdd(doc: Document) {
  const select = doc.getElementById("leadero-preset-provider-select") as any;
  if (!select) return;

  const presetId = select.value;
  if (!presetId) return;

  const preset = PRESET_PROVIDERS.find(p => p.id === presetId);
  if (!preset) return;

  // Check if provider already exists
  const existing = ConfigManager.getProvider(presetId);
  if (!existing) {
    // Add the preset provider
    ConfigManager.addProvider({ ...preset });
  }

  // Reset select
  select.value = "";
  populatePresetProviderSelect(doc);

  // Refresh model list and provider dropdown
  renderUnifiedModelList(doc);
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) populateProviderDropdown(doc, modelProviderSelect);

  // Open the add-model form with this provider pre-selected
  showModelDetail(doc);
  if (modelProviderSelect) modelProviderSelect.value = presetId;
}

// ==================== Model Detail (combined model form + provider info) ====================

function showModelDetail(doc: Document, modelId?: string) {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  const providerInfoEl = doc.getElementById("leadero-provider-info") as HTMLElement | null;
  const featureCheckboxesEl = doc.getElementById("leadero-feature-checkboxes") as HTMLElement | null;
  const providerEditToggle = doc.getElementById("leadero-provider-edit-btn") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  // Hide provider edit panel when switching and reset toggle button text
  const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
  if (editPanel) editPanel.style.display = "none";
  const toggleBtn = doc.getElementById("leadero-provider-edit-btn") as HTMLElement | null;
  if (toggleBtn) toggleBtn.textContent = getString("pref-provider-edit");

  if (!modelId) {
    // New model mode
    modelFormIsNew = true;
    currentSelectedModelId = null;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-model-add-confirm");
    if (cancelBtn) cancelBtn.style.display = "";
    if (providerInfoEl) providerInfoEl.style.display = "none";
    if (featureCheckboxesEl) featureCheckboxesEl.style.display = "none";
    if (providerEditToggle) providerEditToggle.style.display = "none";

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

    clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
    return;
  }

  // Edit existing model mode
  modelFormIsNew = false;
  currentSelectedModelId = modelId;
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-model-save");
  if (cancelBtn) cancelBtn.style.display = "";
  if (featureCheckboxesEl) featureCheckboxesEl.style.display = "";
  if (providerEditToggle) providerEditToggle.style.display = "";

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

  // Image params section visibility and values
  const paramsSection = doc.getElementById("leadero-image-params-section") as HTMLElement;
  if (paramsSection) {
    paramsSection.style.display = model.supportsImageGen ? "" : "none";
    const p = model.imageParams || {};
    const sizeInput = doc.getElementById("leadero-image-size") as HTMLInputElement;
    const qualityList = doc.getElementById("leadero-image-quality") as any;
    const styleList = doc.getElementById("leadero-image-style") as any;
    const formatList = doc.getElementById("leadero-image-format") as any;
    const stepsInput = doc.getElementById("leadero-image-steps") as HTMLInputElement;
    const guidanceInput = doc.getElementById("leadero-image-guidance") as HTMLInputElement;
    if (sizeInput) sizeInput.value = p.size || "";
    if (qualityList) qualityList.value = p.quality || "";
    if (styleList) styleList.value = p.style || "";
    if (formatList) formatList.value = p.format || "";
    if (stepsInput) stepsInput.value = p.steps != null ? String(p.steps) : "";
    if (guidanceInput) guidanceInput.value = p.guidanceScale != null ? String(p.guidanceScale) : "";
  }

  // Populate provider dropdown and select current
  populateProviderDropdown(doc, providerSelect, model.providerId);

  // Show provider info (read-only)
  if (model.providerId) {
    showProviderInfo(doc, model.providerId);
  }

  // Update feature checkboxes
  updateFeatureCheckboxes(doc, model.modelId);

  clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
}

// ==================== Provider Dropdown ====================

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

// ==================== Unified Event Binding ====================

function bindUnifiedEvents(doc: Document) {
  // Model list selection (bind once)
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
        currentSelectedModelId = selected.getAttribute("value");
        showModelDetail(doc, currentSelectedModelId!);
      }
    });
  }

  // Model add button
  doc.getElementById("leadero-model-add-btn")?.addEventListener("click", () => {
    // Deselect any selected model
    if (modelList) modelList.clearSelection();
    showModelDetail(doc);
  });

  // Model confirm button
  doc.getElementById("leadero-model-confirm-btn")?.addEventListener("click", async () => {
    await handleModelConfirm(doc);
  });

  // Model cancel button
  doc.getElementById("leadero-model-cancel-btn")?.addEventListener("click", () => {
    handleModelCancel(doc);
  });

  // Provider add button (now opens preset quick add + model form)
  doc.getElementById("leadero-provider-add-btn")?.addEventListener("click", () => {
    // Deselect model, open new model form
    if (modelList) modelList.clearSelection();
    showModelDetail(doc);
  });

  // Preset provider quick add
  const presetSelect = doc.getElementById("leadero-preset-provider-select") as any;
  if (presetSelect) {
    presetSelect.addEventListener("command", () => {
      handlePresetProviderQuickAdd(doc);
    });
  }

  // Provider edit toggle
  doc.getElementById("leadero-provider-edit-btn")?.addEventListener("click", () => {
    handleProviderEditToggle(doc);
  });

  // Provider test button
  doc.getElementById("leadero-provider-test-btn")?.addEventListener("click", async () => {
    await testProviderConnection(doc);
  });

  // Provider save button (inside edit panel)
  doc.getElementById("leadero-provider-confirm-btn")?.addEventListener("click", async () => {
    await handleProviderEditSave(doc);
  });

  // Provider cancel button (inside edit panel)
  doc.getElementById("leadero-provider-cancel-btn")?.addEventListener("click", () => {
    const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
    if (editPanel) editPanel.style.display = "none";
    providerFormIsNew = false;
  });

  // Auth buttons
  doc.getElementById("leadero-auth-login-btn")?.addEventListener("click", async () => {
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    const authMode = getProviderAuthMode(providerId);
    if (authMode === "codex_auth") {
      await handleCodexLogin(doc);
    } else {
      await handleCopilotLogin(doc);
    }
  });
  doc.getElementById("leadero-auth-logout-btn")?.addEventListener("click", () => {
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    const authMode = getProviderAuthMode(providerId);
    if (authMode === "codex_auth") {
      handleCodexLogout(doc);
    } else {
      handleCopilotLogout(doc);
    }
  });

  // Feature checkboxes
  for (const feature of ALL_FEATURES) {
    const checkbox = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (checkbox) {
      checkbox.addEventListener("command", () => {
        handleFeatureCheckboxChange(doc, feature, checkbox.checked);
      });
    }
  }

  // Provider field real-time save (inside edit panel)
  bindProviderFieldSave(doc, "leadero-provider-name", "name");
  bindProviderFieldSave(doc, "leadero-provider-baseurl", "baseUrl");
  bindProviderFieldSave(doc, "leadero-provider-apikey", "apiKey");
  bindProviderAdapterSave(doc);

  // Edit model: real-time save on input events
  bindModelFieldSave(doc);

  // Provider change in model form: update provider info section
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) {
    modelProviderSelect.addEventListener("command", () => {
      const providerId = modelProviderSelect.value;
      if (providerId) {
        showProviderInfo(doc, providerId);
      }
    });
  }
}

// ==================== Provider Field Save Helpers ====================

/** Save provider field on input -- only when editing existing provider in edit panel */
function bindProviderFieldSave(doc: Document, elementId: string, field: keyof ProviderConfig) {
  const input = doc.getElementById(elementId) as HTMLInputElement;
  if (!input) return;

  input.addEventListener("input", () => {
    if (providerFormIsNew) return;

    // Get provider ID from the model form's provider dropdown
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    if (!providerId) return;

    const provider = ConfigManager.getProvider(providerId);
    if (!provider) return;

    (provider as any)[field] = input.value;
    ConfigManager.updateProvider(provider);

    // Refresh provider info section
    showProviderInfo(doc, providerId);
  });
}

/** Save adapter change on command */
function bindProviderAdapterSave(doc: Document) {
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (!adapterSelect) return;

  adapterSelect.addEventListener("command", () => {
    if (providerFormIsNew) return;

    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    if (!providerId) return;

    const provider = ConfigManager.getProvider(providerId);
    if (!provider) return;

    provider.adapter = adapterSelect.value as AdapterType;
    ConfigManager.updateProvider(provider);

    // Refresh provider info section
    showProviderInfo(doc, providerId);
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
      if (modelFormIsNew) return;
      if (!currentSelectedModelId) return;

      const model = ConfigManager.getModel(currentSelectedModelId);
      if (!model) return;

      const rawValue = parse ? parse(input.value) : input.value;
      if (parse && (rawValue === null || isNaN(rawValue))) return;
      (model as any)[key] = rawValue;
      ConfigManager.updateModel(model);
      renderUnifiedModelList(doc);
      // Restore selection
      const modelList = doc.getElementById("leadero-model-list") as any;
      if (modelList) {
        const restored = modelList.getElementsByAttribute("value", currentSelectedModelId);
        if (restored.length) modelList.selectedItem = restored[0];
      }
    });
  }

  // Thinking checkbox
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
  if (thinkingCheckbox) {
    thinkingCheckbox.addEventListener("command", () => {
      if (modelFormIsNew) return;
      if (!currentSelectedModelId) return;

      const model = ConfigManager.getModel(currentSelectedModelId);
      if (!model) return;

      model.thinkingEnabled = thinkingCheckbox.checked;
      const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
      model.supportsImageGen = imageGenCheckbox?.checked || false;
      ConfigManager.updateModel(model);
    });
  }

  // Image-gen checkbox: toggle imageParams section visibility
  const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
  if (imageGenCheckbox) {
    imageGenCheckbox.addEventListener("command", () => {
      const paramsSection = doc.getElementById("leadero-image-params-section") as HTMLElement;
      if (paramsSection) {
        paramsSection.style.display = imageGenCheckbox.checked ? "" : "none";
      }
      if (!modelFormIsNew && currentSelectedModelId) {
        const model = ConfigManager.getModel(currentSelectedModelId);
        if (model) {
          model.supportsImageGen = imageGenCheckbox.checked;
          ConfigManager.updateModel(model);
        }
      }
    });
  }

  // Image params fields: real-time save
  const imageParamFields: Array<{ elementId: string; key: string; parse?: (v: string) => any }> = [
    { elementId: "leadero-image-size", key: "size" },
    { elementId: "leadero-image-quality", key: "quality" },
    { elementId: "leadero-image-style", key: "style" },
    { elementId: "leadero-image-format", key: "format" },
    { elementId: "leadero-image-steps", key: "steps", parse: parseInt },
    { elementId: "leadero-image-guidance", key: "guidanceScale", parse: parseFloat },
  ];

  const saveImageParams = () => {
    if (modelFormIsNew || !currentSelectedModelId) return;
    const model = ConfigManager.getModel(currentSelectedModelId);
    if (!model) return;

    const params: any = {};
    for (const { elementId, key, parse } of imageParamFields) {
      const el = doc.getElementById(elementId) as any;
      if (!el) continue;
      const raw = (el.value ?? "").trim();
      if (!raw) continue;
      const val = parse ? parse(raw) : raw;
      if (parse && (val === null || isNaN(val))) continue;
      params[key] = val;
    }
    model.imageParams = Object.keys(params).length > 0 ? params : undefined;
    ConfigManager.updateModel(model);
  };

  for (const { elementId } of imageParamFields) {
    const el = doc.getElementById(elementId);
    if (!el) continue;
    const eventType = (el as any).tagName === "menulist" ? "command" : "input";
    el.addEventListener(eventType, saveImageParams);
  }
}

// ==================== Provider Edit Save ====================

async function handleProviderEditSave(doc: Document) {
  if (providerFormIsNew) {
    await handleAddProviderPersist(doc);
    return;
  }

  // Editing existing provider: test connection before closing
  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  const providerId = providerSelect?.value;
  if (!providerId) return;
  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;

  const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
  const baseUrl = (doc.getElementById("leadero-provider-baseurl") as HTMLInputElement)?.value?.trim() || provider.baseUrl;
  const apiKey = (doc.getElementById("leadero-provider-apikey") as HTMLInputElement)?.value?.trim() || provider.apiKey || "";

  const testSuccess = await testProviderConnectivity(
    doc, provider.adapter, baseUrl, apiKey,
    "leadero-provider-test-status", "leadero-provider-test-message"
  );
  if (!testSuccess) return;

  // Update testedAt on success
  provider.testedAt = Date.now();
  ConfigManager.updateProvider(provider);

  // Refresh provider info and close edit panel
  showProviderInfo(doc, providerId);
  if (editPanel) editPanel.style.display = "none";

  const toggleBtn = doc.getElementById("leadero-provider-edit-btn") as HTMLElement | null;
  if (toggleBtn) toggleBtn.textContent = getString("pref-provider-edit");
}

async function handleAddProviderPersist(doc: Document) {
  const nameInput = doc.getElementById("leadero-provider-name") as HTMLInputElement;
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const messageEl = doc.getElementById("leadero-provider-test-message");
  const confirmBtn = doc.getElementById("leadero-provider-confirm-btn");

  const name = nameInput?.value?.trim();
  const baseUrl = baseUrlInput?.value?.trim();
  if (!name || !baseUrl) {
    if (messageEl) {
      messageEl.textContent = getString("pref-provider-fields-required");
      messageEl.className = "connection-message error";
    }
    return;
  }

  const apiKey = apiKeyInput?.value?.trim();
  const adapter = (adapterSelect?.value || "openai") as AdapterType;

  // Always test connection — local LLMs may not need an API key
  if (confirmBtn) confirmBtn.textContent = getString("pref-provider-testing");
  showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true, getString("pref-test-connection-testing"));

  const testSuccess = await testProviderConnectivity(
    doc, adapter, baseUrl, apiKey || "",
    "leadero-provider-test-status", "leadero-provider-test-message"
  );

  if (confirmBtn) confirmBtn.textContent = getString("pref-provider-add-confirm");
  if (!testSuccess) return;

  const id = generateProviderId();
  const newProvider: ProviderConfig = {
    id,
    name,
    adapter: (adapterSelect?.value || "openai") as AdapterType,
    baseUrl,
    apiKey: apiKey || "",
    isPreset: false,
    testedAt: Date.now(),
  };

  ConfigManager.addProvider(newProvider);
  providerFormIsNew = false;

  // Refresh UI
  renderUnifiedModelList(doc);
  populatePresetProviderSelect(doc);
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) populateProviderDropdown(doc, modelProviderSelect);

  // Hide edit panel
  const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
  if (editPanel) editPanel.style.display = "none";

  if (messageEl) {
    messageEl.textContent = getString("pref-provider-added-success");
    messageEl.className = "connection-message success";
  }
}

// ==================== Helper: Read imageParams from form ====================

function readImageParamsFromForm(doc: Document): import("../../types/provider").ImageGenParams | undefined {
  const params: Record<string, any> = {};
  const fields: Array<{ id: string; key: string; parse?: (v: string) => any }> = [
    { id: "leadero-image-size", key: "size" },
    { id: "leadero-image-quality", key: "quality" },
    { id: "leadero-image-style", key: "style" },
    { id: "leadero-image-format", key: "format" },
    { id: "leadero-image-steps", key: "steps", parse: parseInt },
    { id: "leadero-image-guidance", key: "guidanceScale", parse: parseFloat },
  ];
  for (const { id, key, parse } of fields) {
    const el = doc.getElementById(id) as any;
    if (!el) continue;
    const raw = (el.value ?? "").trim();
    if (!raw) continue;
    const val = parse ? parse(raw) : raw;
    if (parse && (val === null || isNaN(val))) continue;
    params[key] = val;
  }
  return Object.keys(params).length > 0 ? params : undefined;
}

// ==================== Model CRUD ====================

function handleModelCancel(doc: Document) {
  modelFormIsNew = false;
  currentSelectedModelId = null;
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  if (cancelBtn) cancelBtn.style.display = "none";
}

async function handleModelConfirm(doc: Document) {
  if (modelFormIsNew) {
    await handleAddModel(doc);
  } else {
    await handleEditModelSave(doc);
  }
}

async function handleEditModelSave(doc: Document) {
  if (!currentSelectedModelId) return;
  const model = ConfigManager.getModel(currentSelectedModelId);
  if (!model) return;

  const provider = ConfigManager.getProvider(model.providerId);
  if (!provider) return;

  // Always test connection — local LLMs may not need an API key
  const testSuccess = await testModelConnection(
    doc, provider.adapter, provider.baseUrl, provider.apiKey || "", model.modelId,
    "leadero-model-test-status", "leadero-model-test-message",
    model.supportsImageGen || false
  );
  if (!testSuccess) return;

  // Close detail panel after successful test
  handleModelCancel(doc);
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
    imageParams: readImageParamsFromForm(doc),
  };

  ConfigManager.addModel(newModel);
  modelFormIsNew = false;
  currentSelectedModelId = newModel.id;

  // Re-render list and select the new model
  renderUnifiedModelList(doc);

  // Switch to edit mode for the new model
  showModelDetail(doc, newModel.id);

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

  // Clear selection if deleted model was selected
  if (currentSelectedModelId === modelId) {
    currentSelectedModelId = null;
  }

  renderUnifiedModelList(doc);

  // Hide detail panel
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}

// ==================== Connection Testing ====================

async function testProviderConnection(doc: Document) {
  const adapter = (doc.getElementById("leadero-provider-adapter") as any)?.value || "openai";
  const baseUrl = (doc.getElementById("leadero-provider-baseurl") as HTMLInputElement)?.value?.trim();
  const apiKey = (doc.getElementById("leadero-provider-apikey") as HTMLInputElement)?.value?.trim();

  // Determine provider ID from model form dropdown
  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  const providerId = providerSelect?.value;
  const authMode = getProviderAuthMode(providerId);

  if (!baseUrl) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-fields-required"));
    return;
  }

  if (authMode === "api_key" && !apiKey) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("prefs-apikey-required"));
    return;
  }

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
  if (!providerId) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-select-required"));
    return;
  }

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

  if (testSuccess) {
    provider.testedAt = Date.now();
    ConfigManager.updateProvider(provider);
    renderUnifiedModelList(doc);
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
      // OpenAI compatible -- list models endpoint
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

// ==================== Backward-compat exports (kept for type signature) ====================

/** @deprecated Use renderUnifiedModelList instead */
export function renderModelList(doc: Document) {
  renderUnifiedModelList(doc);
}
