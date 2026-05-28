import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType, AuthMode } from "../../types/provider";
import { generateProviderId, generateModelId, ADAPTER_NAMES, PRESET_PROVIDERS } from "../../types/provider";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import { logError, showFeedback, showConnectionResultGeneric, clearTestStatus, createXUL, NULL_WIN } from "./prefUtils";

// ==================== AI Provider / Model / Feature ====================

const ALL_FEATURES = ["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"] as const;
type FeatureKey = typeof ALL_FEATURES[number];

/** Locale key for each feature's display label */
const FEATURE_LABEL_KEYS: Record<FeatureKey, string> = {
  translation: "pref-ai-feature-translation-label",
  chat: "pref-ai-feature-chat-label",
  agent: "pref-ai-feature-agent-label",
  vision: "pref-ai-feature-vision-label",
  embedding: "pref-ai-feature-embedding-label",
  "image-gen": "pref-ai-feature-image-gen-label",
  "image-edit": "pref-ai-feature-image-edit-label",
};

// ---------- Provider Classification ----------

const CHINA_PROVIDER_IDS = new Set([
  "zhipu", "glmcoding", "deepseek", "qwen", "moonshot", "minimax", "stepfun",
  "siliconflow", "baichuan", "yi", "spark", "modelscope",
]);
const LOCAL_PROVIDER_IDS = new Set(["ollama", "vllm", "lmstudio"]);
const OAUTH_PROVIDER_IDS = new Set(["copilot", "codex"]);

function isChinaProvider(p: ProviderConfig): boolean { return CHINA_PROVIDER_IDS.has(p.id); }
function isLocalProvider(p: ProviderConfig): boolean { return LOCAL_PROVIDER_IDS.has(p.id); }
function isOAuthProvider(p: ProviderConfig): boolean { return OAUTH_PROVIDER_IDS.has(p.id); }

/** Track whether the model form is in "add new" mode */
let modelFormIsNew = false;

/** Track whether the provider form is in "add new" mode */
let providerFormIsNew = false;
let copilotLoginCancelled = { value: false };

/** Currently selected model ID in the unified list */
let currentSelectedModelId: string | null = null;

/** Debounce timer for renderUnifiedModelList to avoid flicker on fast typing */
let renderTimer: ReturnType<typeof setTimeout> | null = null;

// ---------- Auth Section Helpers ----------

function getProviderAuthMode(providerId?: string): AuthMode {
  if (!providerId || providerId === "__custom__") return "api_key";
  const provider = ConfigManager.getProvider(providerId);
  if (provider?.authMode) return provider.authMode;
  // Also check preset data for unconfigured providers
  const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
  return preset?.authMode || "api_key";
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
      Services.prompt.alert(NULL_WIN, "GitHub Copilot",
        `Could not open browser. Please visit: ${device.verification_uri}`);
    }

    const ok = Services.prompt.confirm(
      NULL_WIN, "GitHub Copilot",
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
  const confirmed = Services.prompt.confirm(NULL_WIN, "GitHub Copilot",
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
      Services.prompt.alert(NULL_WIN, "Codex (ChatGPT)",
        `Could not open browser. Please visit: ${device.verification_uri}`);
    }

    const ok = Services.prompt.confirm(
      NULL_WIN, "Codex (ChatGPT)",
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
  const confirmed = Services.prompt.confirm(NULL_WIN, "Codex (ChatGPT)",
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
  // Legacy compat: no-op. Provider fields are now directly in the unified form.
  void doc; void providerId;
}

/** Load provider fields into the unified form's editable inputs */
function loadProviderFields(doc: Document, providerId: string) {
  // Try ConfigManager first (configured provider), then fall back to PRESET_PROVIDERS
  const provider = ConfigManager.getProvider(providerId);
  const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
  const source = provider || preset;
  if (!source) return;

  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;

  if (adapterSelect) adapterSelect.value = source.adapter;
  if (baseUrlInput) baseUrlInput.value = source.baseUrl;
  if (apiKeyInput) apiKeyInput.value = provider?.apiKey || "";

  // Lock base URL for preset providers
  const isPreset = preset != null;
  if (baseUrlInput) {
    baseUrlInput.readOnly = isPreset;
    baseUrlInput.style.opacity = isPreset ? "0.6" : "";
    baseUrlInput.style.cursor = isPreset ? "default" : "";
  }
  if (lockEl) {
    lockEl.textContent = isPreset ? "🔒" : "";
    lockEl.style.display = isPreset ? "" : "none";
  }

  // Show/hide auth section based on authMode
  updateAuthSectionVisibility(doc, source.authMode || "api_key");

  // Update recommended models dropdown and apply default params for new model mode
  populateRecommendedModels(doc, providerId);
  if (modelFormIsNew && preset) {
    applyDefaultParams(doc, providerId);
  }
}

/** Populate recommended models datalist based on selected provider */
function populateRecommendedModels(doc: Document, providerId: string) {
  const datalist = doc.getElementById("leadero-model-recommended-list");
  if (!datalist) return;

  while (datalist.firstChild) datalist.removeChild(datalist.firstChild);

  // Find preset data for this provider
  const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
  if (preset?.recommendedModels?.length) {
    for (const modelId of preset.recommendedModels) {
      const option = doc.createElement("option");
      option.setAttribute("value", modelId);
      datalist.appendChild(option);
    }
  }
}

/** Apply default parameters from preset provider to form fields */
function applyDefaultParams(doc: Document, providerId: string) {
  const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
  if (!preset?.defaultParams) return;

  const { temperature, contextWindow, maxOutputTokens } = preset.defaultParams;

  const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
  const contextInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
  const maxOutputInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;

  if (tempInput) tempInput.value = String(temperature);
  if (contextInput) contextInput.value = String(contextWindow);
  if (maxOutputInput && maxOutputTokens) maxOutputInput.value = String(maxOutputTokens);
}

// ==================== Provider Edit Toggle (removed, kept as stub) ====================

function handleProviderEditToggle(doc: Document) {
  void doc; // No-op: provider fields are always visible in unified form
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

  // Set adapter first so provider dropdown filters correctly
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (adapterSelect) adapterSelect.value = preset.adapter;

  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) populateProviderDropdown(doc, modelProviderSelect);

  // Open the add-model form with this provider pre-selected
  showModelDetail(doc);
  // Re-set adapter and populate after showModelDetail resets fields
  if (adapterSelect) adapterSelect.value = preset.adapter;
  if (modelProviderSelect) {
    populateProviderDropdown(doc, modelProviderSelect);
    modelProviderSelect.value = presetId;
  }

  // Load provider fields into the unified form
  loadProviderFields(doc, presetId);

  // Apply default params for the preset
  applyDefaultParams(doc, presetId);
}

// ==================== Model Detail (combined model form + provider info) ====================

function showModelDetail(doc: Document, modelId?: string) {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  const featureCheckboxesEl = doc.getElementById("leadero-feature-checkboxes") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  if (!modelId) {
    // New model mode
    modelFormIsNew = true;
    providerFormIsNew = true;
    currentSelectedModelId = null;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-model-add-confirm");
    if (cancelBtn) cancelBtn.style.display = "";
    if (featureCheckboxesEl) featureCheckboxesEl.style.display = "none";
    // Set modal title
    const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
    if (modalTitle) modalTitle.textContent = getString("pref-model-add") || "添加模型";

    // Clear model fields
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const contextWindowInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const maxOutputInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
    const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
    const visionCheckbox = doc.getElementById("leadero-model-vision") as any;
    const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
    const imageEditCheckbox = doc.getElementById("leadero-model-image-edit") as any;

    if (modelIdInput) modelIdInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (contextWindowInput) contextWindowInput.value = "128000";
    if (maxOutputInput) maxOutputInput.value = "";
    if (thinkingCheckbox) thinkingCheckbox.checked = false;
    if (visionCheckbox) visionCheckbox.checked = false;
    if (imageGenCheckbox) imageGenCheckbox.checked = false;
    if (imageEditCheckbox) imageEditCheckbox.checked = false;

    // Clear provider fields
    const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
    const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
    const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
    const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;
    if (adapterSelect) adapterSelect.value = "openai";
    if (baseUrlInput) { baseUrlInput.value = ""; baseUrlInput.readOnly = false; baseUrlInput.style.opacity = ""; baseUrlInput.style.cursor = ""; }
    if (apiKeyInput) apiKeyInput.value = "";
    if (lockEl) { lockEl.textContent = ""; lockEl.style.display = "none"; }

    // Hide image params
    const paramsSection = doc.getElementById("leadero-image-params-section") as HTMLElement | null;
    if (paramsSection) paramsSection.style.display = "none";

    // Populate provider dropdown
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    populateProviderDropdown(doc, providerSelect);

    clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
    clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
    return;
  }

  // Edit existing model mode
  modelFormIsNew = false;
  providerFormIsNew = false;
  currentSelectedModelId = modelId;
  detail.style.display = "";
  confirmBtn.textContent = getString("pref-model-save");
  if (cancelBtn) cancelBtn.style.display = "";
  if (featureCheckboxesEl) featureCheckboxesEl.style.display = "";
  // Set modal title with model name
  const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
  const model = ConfigManager.getModel(modelId);
  if (modalTitle && model) modalTitle.textContent = model.name || model.modelId;

  if (!model) {
    detail.style.display = "none";
    return;
  }

  // Fill model fields
  const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
  const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
  const contextWindowInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
  const maxOutputInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
  const visionCheckbox = doc.getElementById("leadero-model-vision") as any;
  const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
  const imageEditCheckbox = doc.getElementById("leadero-model-image-edit") as any;

  if (modelIdInput) modelIdInput.value = model.modelId;
  if (tempInput) tempInput.value = String(model.temperature);
  if (contextWindowInput) contextWindowInput.value = String(model.contextWindow);
  if (maxOutputInput) maxOutputInput.value = model.maxOutputTokens ? String(model.maxOutputTokens) : "";
  if (thinkingCheckbox) thinkingCheckbox.checked = model.thinkingEnabled;
  if (visionCheckbox) visionCheckbox.checked = model.supportsVision || false;
  if (imageGenCheckbox) imageGenCheckbox.checked = model.supportsImageGen || false;
  if (imageEditCheckbox) imageEditCheckbox.checked = model.supportsImageEdit || false;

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
  // Set adapter first so dropdown filters correctly
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const provider = ConfigManager.getProvider(model.providerId);
  if (adapterSelect && provider) adapterSelect.value = provider.adapter;

  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  populateProviderDropdown(doc, providerSelect, model.providerId);

  // Load provider fields into editable inputs
  if (model.providerId) {
    loadProviderFields(doc, model.providerId);
  }

  // Update feature checkboxes
  updateFeatureCheckboxes(doc, model.modelId);

  clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
  clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
}

// ==================== Provider Dropdown ====================

function populateProviderDropdown(doc: Document, menulist: any, selectedProviderId?: string) {
  if (!menulist) return;

  let popup = menulist.menupopup;
  if (!popup) popup = menulist.querySelector("menupopup");
  if (!popup) return;

  while (popup.firstChild) popup.removeChild(popup.firstChild);

  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const currentAdapter = (adapterSelect?.value || "openai") as AdapterType;
  const matching = PRESET_PROVIDERS.filter(p => p.adapter === currentAdapter);
  const configured = ConfigManager.getAllProviders();

  // Helper: add a labeled group
  const addGroup = (label: string, items: ProviderConfig[]) => {
    if (items.length === 0) return;
    const header = createXUL(doc, "menuitem");
    header.setAttribute("label", `── ${label} ──`);
    header.setAttribute("value", "");
    header.setAttribute("disabled", "true");
    popup.appendChild(header);
    for (const preset of items) {
      const mi = createXUL(doc, "menuitem");
      const configuredP = configured.find(c => c.id === preset.id);
      const suffix = configuredP && (configuredP.apiKey || isOAuthProvider(configuredP)) ? " ✓" : "";
      mi.setAttribute("label", preset.name + suffix);
      mi.setAttribute("value", preset.id);
      popup.appendChild(mi);
    }
  };

  // International providers
  addGroup(
    getString("pref-provider-international") || "International",
    matching.filter(p => !isChinaProvider(p) && !isLocalProvider(p) && !isOAuthProvider(p)),
  );

  // China providers
  const chinaPresets = matching.filter(p => isChinaProvider(p));
  if (chinaPresets.length > 0) {
    addGroup(getString("pref-provider-china") || "China", chinaPresets);
  }

  // Local providers
  const localPresets = matching.filter(p => isLocalProvider(p));
  if (localPresets.length > 0) {
    addGroup(getString("pref-provider-local") || "Local", localPresets);
  }

  // OAuth providers
  const oauthPresets = matching.filter(p => isOAuthProvider(p));
  if (oauthPresets.length > 0) {
    addGroup("OAuth", oauthPresets);
  }

  // User-added custom providers matching this adapter
  const customConfigured = configured.filter(
    c => !c.isPreset && c.adapter === currentAdapter && (c.apiKey || c.baseUrl),
  );
  if (customConfigured.length > 0) {
    addGroup(getString("pref-provider-custom") || "Custom", customConfigured);
  }

  // Custom new provider option
  const sep = createXUL(doc, "menuseparator");
  popup.appendChild(sep);
  const custom = createXUL(doc, "menuitem");
  custom.setAttribute("label", getString("pref-provider-custom-new") || "+ Custom Provider...");
  custom.setAttribute("value", "__custom__");
  popup.appendChild(custom);

  if (selectedProviderId) {
    menulist.value = selectedProviderId;
  }
}

// ==================== Feature Config Modal ====================

const FEATURE_MENULIST_IDS: Record<FeatureKey, string> = {
  translation: "leadero-feature-select-translation",
  chat: "leadero-feature-select-chat",
  agent: "leadero-feature-select-agent",
  vision: "leadero-feature-select-vision",
  embedding: "leadero-feature-select-embedding",
  "image-gen": "leadero-feature-select-image-gen",
  "image-edit": "leadero-feature-select-image-edit",
};

function populateFeatureConfigModal(doc: Document) {
  const grid = doc.getElementById("leadero-feature-config-grid");
  if (!grid) return;

  // Clear previous content
  while (grid.firstChild) grid.removeChild(grid.firstChild);

  const allModels = ConfigManager.getAllModels();

  for (const feature of ALL_FEATURES) {
    const fk = feature as FeatureKey;
    const label = doc.createElement("label") as HTMLElement;
    label.setAttribute("data-l10n-id", FEATURE_LABEL_KEYS[fk]);
    // data-l10n-id handles localization; textContent is fallback
    label.textContent = feature;

    const menulist = createXUL(doc, "menulist") as any;
    menulist.id = FEATURE_MENULIST_IDS[fk];
    menulist.setAttribute("native", "true");
    menulist.setAttribute("style", "width: 220px;");

    const popup = createXUL(doc, "menupopup");

    // Empty option
    const emptyItem = createXUL(doc, "menuitem");
    emptyItem.setAttribute("label", getString("pref-feature-select") || "-- Select --");
    emptyItem.setAttribute("value", "");
    popup.appendChild(emptyItem);

    // All models
    for (const model of allModels) {
      const item = createXUL(doc, "menuitem");
      item.setAttribute("label", model.modelId);
      item.setAttribute("value", model.modelId);
      popup.appendChild(item);
    }

    menulist.appendChild(popup);

    // Set current value
    const currentModelId = ConfigManager.getModelForFeature(feature as any);
    menulist.value = currentModelId || "";

    grid.appendChild(label);
    grid.appendChild(menulist as unknown as Node);
  }
}

function openFeatureConfigModal(doc: Document) {
  populateFeatureConfigModal(doc);
  const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
  if (modal) modal.style.display = "";
}

function closeFeatureConfigModal(doc: Document) {
  const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
  if (modal) modal.style.display = "none";
}

function handleFeatureConfigSave(doc: Document) {
  for (const feature of ALL_FEATURES) {
    const fk = feature as FeatureKey;
    const menulist = doc.getElementById(FEATURE_MENULIST_IDS[fk]) as any;
    if (!menulist) continue;
    const modelId = menulist.value || "";
    ConfigManager.setModelForFeature(feature as any, modelId);
  }
  closeFeatureConfigModal(doc);
  renderUnifiedModelList(doc);
}

// ==================== Unified Event Binding ====================

function bindUnifiedEvents(doc: Document) {
  // Model list selection (bind once)
  const modelList = doc.getElementById("leadero-model-list") as any;
  if (modelList) {
    modelList.addEventListener("select", () => {
      if (modelFormIsNew) {
        modelFormIsNew = false;
        providerFormIsNew = false;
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

  // Modal close button
  doc.getElementById("leadero-modal-close")?.addEventListener("click", () => {
    handleModelCancel(doc);
  });

  // Modal backdrop click (close on click outside dialog)
  const backdrop = doc.getElementById("leadero-modal-backdrop");
  if (backdrop) {
    backdrop.addEventListener("click", () => {
      handleModelCancel(doc);
    });
  }

  // ESC key to close modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
      if (detail && detail.style.display !== "none") {
        handleModelCancel(doc);
        e.preventDefault();
      }
    }
  });

  // Provider edit toggle
  doc.getElementById("leadero-provider-edit-btn")?.addEventListener("click", () => {
    handleProviderEditToggle(doc);
  });

  // Provider test button
  doc.getElementById("leadero-provider-test-btn")?.addEventListener("click", async () => {
    try {
      await testProviderConnection(doc);
    } catch (error: any) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
        `${getString("pref-test-connection-error")} ${error?.message || String(error)}`);
    }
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
      checkbox.addEventListener("change", () => {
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

  // Adapter change: re-populate provider dropdown (only in new-model mode)
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (adapterSelect) {
    adapterSelect.addEventListener("command", () => {
      if (!modelFormIsNew) return; // In edit mode, adapter save is handled by bindProviderAdapterSave

      const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
      if (modelProviderSelect) {
        populateProviderDropdown(doc, modelProviderSelect);
        modelProviderSelect.value = "";
      }
      // Clear base URL + API key
      const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
      const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
      const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;
      if (baseUrlInput) { baseUrlInput.value = ""; baseUrlInput.readOnly = false; baseUrlInput.style.opacity = ""; baseUrlInput.style.cursor = ""; }
      if (apiKeyInput) apiKeyInput.value = "";
      if (lockEl) { lockEl.textContent = ""; lockEl.style.display = "none"; }
    });
  }

  // Provider change in model form: auto-fill base URL, lock/unlock, update auth
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) {
    modelProviderSelect.addEventListener("command", () => {
      const providerId = modelProviderSelect.value;
      if (!providerId) return;

      if (providerId === "__custom__") {
        // Custom mode: unlock base URL, clear fields
        const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
        const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
        const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;
        if (baseUrlInput) { baseUrlInput.value = ""; baseUrlInput.readOnly = false; baseUrlInput.style.opacity = ""; baseUrlInput.style.cursor = ""; }
        if (apiKeyInput) apiKeyInput.value = "";
        if (lockEl) { lockEl.textContent = ""; lockEl.style.display = "none"; }
        updateAuthSectionVisibility(doc, "api_key");
        // Clear recommended models for custom
        populateRecommendedModels(doc, "");
      } else {
        loadProviderFields(doc, providerId);
      }
    });
  }

  // Feature config modal
  doc.getElementById("leadero-feature-config-btn")?.addEventListener("click", () => {
    openFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-close")?.addEventListener("click", () => {
    closeFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-backdrop")?.addEventListener("click", () => {
    closeFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-save")?.addEventListener("click", () => {
    handleFeatureConfigSave(doc);
  });

  // ESC key to close feature config modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
      if (modal && modal.style.display !== "none") {
        closeFeatureConfigModal(doc);
        e.preventDefault();
      }
    }
  });

}

// ==================== Provider Field Save Helpers ====================

/** Save provider field on input -- only when editing existing provider */
function bindProviderFieldSave(doc: Document, elementId: string, field: keyof ProviderConfig) {
  const input = doc.getElementById(elementId) as HTMLInputElement;
  if (!input) return;

  input.addEventListener("input", () => {
    if (providerFormIsNew) return;
    // Don't save if field is read-only (locked preset)
    if (input.readOnly) return;

    // API key must be ASCII-only — HTTP headers reject non-ASCII bytes
    if (field === "apiKey" && input.value && /[^\x20-\x7E]/.test(input.value)) {
      input.style.borderColor = "var(--color-danger, red)";
      input.title = "API key contains non-ASCII characters which will cause HTTP errors. Please remove them.";
    } else if (field === "apiKey") {
      input.style.borderColor = "";
      input.title = "";
    }

    // Get provider ID from the model form's provider dropdown
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    if (!providerId) return;

    const provider = ConfigManager.getProvider(providerId);
    if (!provider) return;

    (provider as any)[field] = input.value;
    ConfigManager.updateProvider(provider);

    // Refresh provider info section (no-op in unified form, kept for compat)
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
  const fields: Array<{ elementId: string; key: keyof ModelConfig; parse?: (v: string) => any; fallback?: any }> = [
    { elementId: "leadero-model-modelid", key: "modelId" },
    { elementId: "leadero-model-temperature", key: "temperature", parse: parseFloat, fallback: 0.7 },
    { elementId: "leadero-model-contextwindow", key: "contextWindow", parse: parseInt, fallback: 128000 },
    { elementId: "leadero-model-maxoutput", key: "maxOutputTokens", parse: parseInt },
  ];

  for (const { elementId, key, parse, fallback } of fields) {
    const input = doc.getElementById(elementId) as HTMLInputElement;
    if (!input) continue;

    input.addEventListener("input", () => {
      if (modelFormIsNew) return;
      if (!currentSelectedModelId) return;

      const model = ConfigManager.getModel(currentSelectedModelId);
      if (!model) return;

      const rawValue = parse ? parse(input.value) : input.value;
      if (parse && (rawValue === null || isNaN(rawValue))) {
        // Use fallback for required numeric fields, skip for optional ones
        if (fallback !== undefined) {
          (model as any)[key] = fallback;
          ConfigManager.updateModel(model);
          // Sync input with fallback so UI reflects the actual saved value
          input.value = String(fallback);
        }
        return;
      }
      // If modelId is about to change, migrate feature assignments first
      if (key === "modelId" && typeof rawValue === "string" && rawValue !== (model as any).modelId) {
        const oldModelId = (model as any).modelId;
        for (const feature of ALL_FEATURES) {
          const assigned = ConfigManager.getModelForFeature(feature as any);
          if (assigned === oldModelId) {
            ConfigManager.setModelForFeature(feature as any, rawValue);
          }
        }
      }
      (model as any)[key] = rawValue;
      ConfigManager.updateModel(model);

      // Debounced list re-render to prevent flicker on fast typing
      if (renderTimer) clearTimeout(renderTimer);
      const savedId = currentSelectedModelId;
      renderTimer = setTimeout(() => {
        renderUnifiedModelList(doc);
        // Restore selection using the ID captured at save time
        const modelList = doc.getElementById("leadero-model-list") as any;
        if (modelList && savedId) {
          const restored = modelList.getElementsByAttribute("value", savedId);
          if (restored.length) modelList.selectedItem = restored[0];
        }
      }, 150);
    });
  }

  // Thinking checkbox
  const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
  if (thinkingCheckbox) {
    thinkingCheckbox.addEventListener("change", () => {
      if (modelFormIsNew) return;
      if (!currentSelectedModelId) return;

      const model = ConfigManager.getModel(currentSelectedModelId);
      if (!model) return;

      model.thinkingEnabled = thinkingCheckbox.checked;
      ConfigManager.updateModel(model);
    });
  }

  // Vision checkbox
  const visionCheckbox = doc.getElementById("leadero-model-vision") as any;
  if (visionCheckbox) {
    visionCheckbox.addEventListener("change", () => {
      if (!modelFormIsNew && currentSelectedModelId) {
        const model = ConfigManager.getModel(currentSelectedModelId);
        if (model) {
          model.supportsVision = visionCheckbox.checked;
          ConfigManager.updateModel(model);
          // Clear vision feature assignment if this model no longer supports it
          if (!visionCheckbox.checked) {
            const assigned = ConfigManager.getModelForFeature("vision" as any);
            if (assigned === model.modelId) {
              ConfigManager.setModelForFeature("vision" as any, "");
            }
          }
        }
      }
    });
  }

  // Image-gen checkbox: toggle imageParams section visibility
  const imageGenCheckbox = doc.getElementById("leadero-model-image-gen") as any;
  if (imageGenCheckbox) {
    imageGenCheckbox.addEventListener("change", () => {
      const paramsSection = doc.getElementById("leadero-image-params-section") as HTMLElement;
      const imageEditCheckbox = doc.getElementById("leadero-model-image-edit") as any;
      const showParams = imageGenCheckbox.checked || (imageEditCheckbox?.checked || false);
      if (paramsSection) {
        paramsSection.style.display = imageGenCheckbox.checked ? "" : "none";
      }
      if (!modelFormIsNew && currentSelectedModelId) {
        const model = ConfigManager.getModel(currentSelectedModelId);
        if (model) {
          model.supportsImageGen = imageGenCheckbox.checked;
          ConfigManager.updateModel(model);
          // Clear image-gen feature assignment if this model no longer supports it
          if (!imageGenCheckbox.checked) {
            const assigned = ConfigManager.getModelForFeature("image-gen" as any);
            if (assigned === model.modelId) {
              ConfigManager.setModelForFeature("image-gen" as any, "");
            }
          }
        }
      }
    });
  }

  // Image-edit checkbox
  const imageEditCheckbox = doc.getElementById("leadero-model-image-edit") as any;
  if (imageEditCheckbox) {
    imageEditCheckbox.addEventListener("change", () => {
      if (!modelFormIsNew && currentSelectedModelId) {
        const model = ConfigManager.getModel(currentSelectedModelId);
        if (model) {
          model.supportsImageEdit = imageEditCheckbox.checked;
          ConfigManager.updateModel(model);
          // Clear image-edit feature assignment if this model no longer supports it
          if (!imageEditCheckbox.checked) {
            const assigned = ConfigManager.getModelForFeature("image-edit" as any);
            if (assigned === model.modelId) {
              ConfigManager.setModelForFeature("image-edit" as any, "");
            }
          }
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

  // Editing existing provider: test connection
  const providerSelect = doc.getElementById("leadero-model-provider") as any;
  const providerId = providerSelect?.value;
  if (!providerId) return;
  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;

  const baseUrl = (doc.getElementById("leadero-provider-baseurl") as HTMLInputElement)?.value?.trim() || provider.baseUrl;
  const apiKey = (doc.getElementById("leadero-provider-apikey") as HTMLInputElement)?.value?.trim() || provider.apiKey || "";
  const adapter = (doc.getElementById("leadero-provider-adapter") as any)?.value || provider.adapter;

  const testSuccess = await testProviderConnectivity(
    doc, adapter, baseUrl, apiKey,
    "leadero-provider-test-status", "leadero-provider-test-message"
  );
  if (!testSuccess) return;

  // Update testedAt on success
  provider.testedAt = Date.now();
  ConfigManager.updateProvider(provider);
}

async function handleAddProviderPersist(doc: Document) {
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const messageEl = doc.getElementById("leadero-provider-test-message");

  const baseUrl = baseUrlInput?.value?.trim();
  if (!baseUrl) {
    if (messageEl) {
      messageEl.textContent = getString("pref-provider-fields-required");
      messageEl.className = "connection-message error";
    }
    return;
  }

  const apiKey = apiKeyInput?.value?.trim();
  const adapter = (adapterSelect?.value || "openai") as AdapterType;

  showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true, getString("pref-test-connection-testing"));

  const testSuccess = await testProviderConnectivity(
    doc, adapter, baseUrl, apiKey || "",
    "leadero-provider-test-status", "leadero-provider-test-message"
  );

  if (!testSuccess) return;

  const id = generateProviderId();
  const newProvider: ProviderConfig = {
    id,
    name: baseUrl.replace(/https?:\/\//, "").split("/")[0],
    adapter,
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
  if (modelProviderSelect) populateProviderDropdown(doc, modelProviderSelect, newProvider.id);

  // Load the new provider's fields
  loadProviderFields(doc, newProvider.id);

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
  providerFormIsNew = false;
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

  // Read checkbox states from DOM before testing — real-time handlers may not have fired
  const imageGenCb = doc.getElementById("leadero-model-image-gen") as any;
  model.supportsImageGen = !!imageGenCb?.checked;

  // Always test connection — local LLMs may not need an API key
  const testSuccess = await testModelConnection(
    doc, provider.adapter, provider.baseUrl, provider.apiKey || "", model.modelId,
    "leadero-model-test-status", "leadero-model-test-message",
    model.supportsImageGen || false
  );
  if (!testSuccess) return;

  try {
    // Explicitly save all form fields to ensure persistence
    // (real-time save via input events may miss browser autofill or paste-same-value)
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const ctxInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const maxOutInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
    const thinkingCb = doc.getElementById("leadero-model-thinking") as any;
    const visionCb = doc.getElementById("leadero-model-vision") as any;
    const imageGenCb = doc.getElementById("leadero-model-image-gen") as any;
    const imageEditCb = doc.getElementById("leadero-model-image-edit") as any;

  if (modelIdInput?.value?.trim()) {
    const newModelId = modelIdInput.value.trim();
    // Update feature assignments if modelId changed (feature map uses modelId as key)
    if (newModelId !== model.modelId) {
      for (const feature of ALL_FEATURES) {
        const assigned = ConfigManager.getModelForFeature(feature as any);
        if (assigned === model.modelId) {
          ConfigManager.setModelForFeature(feature as any, newModelId);
        }
      }
    }
    model.modelId = newModelId;
    // Update display name to reflect the new modelId
    model.name = `${provider?.name || model.providerId}/${newModelId}`;
  }
  model.temperature = parseFloat(tempInput?.value) || 0.7;
  model.contextWindow = parseInt(ctxInput?.value || "128000") || 128000;
  const maxOut = parseInt(maxOutInput?.value || "");
  model.maxOutputTokens = isNaN(maxOut) ? undefined : maxOut;
  model.thinkingEnabled = !!thinkingCb?.checked;
  model.supportsVision = !!visionCb?.checked;
  model.supportsImageGen = !!imageGenCb?.checked;
  model.supportsImageEdit = !!imageEditCb?.checked;
  model.imageParams = readImageParamsFromForm(doc);
    ConfigManager.updateModel(model);
    // Clear vision feature assignment if this model no longer supports it
    if (!visionCb?.checked) {
      const assigned = ConfigManager.getModelForFeature("vision" as any);
      if (assigned === model.modelId) {
        ConfigManager.setModelForFeature("vision" as any, "");
      }
    }
  } catch {
    // If explicit save fails, real-time save may have already persisted most fields
  }

  // Close detail panel after successful test and save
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

  let providerId = providerSelect?.value;
  const modelId = modelIdInput?.value?.trim();

  if (!providerId || !modelId) {
    if (messageEl) {
      messageEl.textContent = getString("pref-model-fields-required");
      messageEl.className = "connection-message error";
    }
    return;
  }

  // Resolve provider: create on-the-fly if needed
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrl = baseUrlInput?.value?.trim() || "";
  const apiKey = apiKeyInput?.value?.trim() || "";
  const adapter = (adapterSelect?.value || "openai") as AdapterType;

  if (providerId === "__custom__") {
    // Create custom provider from form values
    if (!baseUrl) {
      if (messageEl) {
        messageEl.textContent = getString("pref-provider-fields-required");
        messageEl.className = "connection-message error";
      }
      return;
    }
    const newProvider: ProviderConfig = {
      id: generateProviderId(),
      name: baseUrl.replace(/https?:\/\//, "").split("/")[0],
      adapter,
      baseUrl,
      apiKey,
      isPreset: false,
      testedAt: Date.now(),
    };
    ConfigManager.addProvider(newProvider);
    providerId = newProvider.id;
  } else {
    // Preset provider: auto-create if not yet in config
    const existing = ConfigManager.getProvider(providerId);
    if (!existing) {
      const preset = PRESET_PROVIDERS.find(p => p.id === providerId);
      if (preset) {
        ConfigManager.addProvider({ ...preset, apiKey });
      }
    } else if (apiKey && apiKey !== existing.apiKey) {
      // Update API key if user entered a new one
      existing.apiKey = apiKey;
      ConfigManager.updateProvider(existing);
    }
  }

  const provider = ConfigManager.getProvider(providerId);
  if (!provider) return;

  // Test connection if provider has credentials
  const isOAuth = provider.authMode && provider.authMode !== "api_key";
  if (provider.apiKey || isOAuth) {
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
    temperature: parseFloat(tempInput?.value) || 0.7,
    contextWindow: parseInt(maxTokensInput?.value || "128000") || 128000,
    maxOutputTokens: parseInt((doc.getElementById("leadero-model-maxoutput") as HTMLInputElement)?.value || "") || undefined,
    thinkingEnabled: thinkingCheckbox?.checked || false,
    thinkingModel: "",
    supportsVision: (doc.getElementById("leadero-model-vision") as any)?.checked || false,
    supportsImageGen: (doc.getElementById("leadero-model-image-gen") as any)?.checked || false,
    supportsImageEdit: (doc.getElementById("leadero-model-image-edit") as any)?.checked || false,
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
    NULL_WIN,
    "Leadero",
    getString("pref-model-delete-confirm"),
  );
  if (!confirmed) return;

  // Clean up feature assignments pointing to this model before removing it
  for (const feature of ALL_FEATURES) {
    const assigned = ConfigManager.getModelForFeature(feature as any);
    if (assigned === model.modelId) {
      ConfigManager.setModelForFeature(feature as any, "");
    }
  }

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
  try {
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

    if (apiKey && /[^\x20-\x7E]/.test(apiKey)) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
        "API key contains non-ASCII characters. Please remove them.");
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
    if (!provider) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-select-required"));
      return;
    }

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
  } catch (error: any) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
      `${getString("pref-test-connection-error")} ${error?.message || String(error)}`);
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
    let method: "GET" | "POST" = "GET";
    let body: string | undefined;

    if (adapter === "anthropic") {
      // Anthropic has no /v1/models endpoint — use minimal /v1/messages request
      url = `${baseUrl}/v1/messages`;
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      headers["Content-Type"] = "application/json";
      body = JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1, messages: [{ role: "user", content: "hi" }] });
      method = "POST";
    } else if (adapter === "google") {
      url = `${baseUrl}/v1beta/models?key=${apiKey}`;
    } else {
      // OpenAI compatible -- list models endpoint
      url = `${baseUrl}/models`;
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const response = await Zotero.HTTP.request(
      method,
      url,
      {
        headers,
        ...(body ? { body } : {}),
        responseType: "json",
        timeout: 15000,
      }
    );

    if (response.status >= 400) {
      const errorData = response.response as any;
      let errorMsg = `HTTP ${response.status}`;
      if (errorData?.error?.message) {
        errorMsg = errorData.error.message;
      } else if (errorData?.error?.type) {
        errorMsg = `${errorData.error.type}: ${errorData.error.message || ""}`;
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
