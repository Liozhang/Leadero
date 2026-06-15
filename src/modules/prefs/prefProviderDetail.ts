import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import { PRESET_PROVIDERS } from "../../types/provider";
import { clearTestStatus, showConnectionResultGeneric } from "./prefUtils";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";
import { updateAuthSectionVisibility } from "./prefProviderAuth";
import { populateProviderDropdown, populatePresetProviderSelect } from "./prefProviderDropdown";
import { updateFeatureCheckboxes, populateFeatureConfigGrid } from "./prefProviderFeatureConfig";
import { renderUnifiedModelList } from "./prefProviderList";

// ==================== Provider Info (Read-only in Detail) ====================

export function showProviderInfo(doc: Document, providerId: string) {
  // Legacy compat: no-op. Provider fields are now directly in the unified form.
  void doc; void providerId;
}

/** Load provider fields into the unified form's editable inputs */
export function loadProviderFields(doc: Document, providerId: string) {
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
  if (providerModelState.modelFormIsNew && preset) {
    applyDefaultParams(doc, providerId);
  }
}

/** Populate recommended models datalist based on selected provider */
export function populateRecommendedModels(doc: Document, providerId: string) {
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

export function handleProviderEditToggle(doc: Document) {
  void doc; // No-op: provider fields are always visible in unified form
}

// ==================== Preset Provider Quick Add (Orchestration) ====================

export function handlePresetProviderQuickAdd(doc: Document) {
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
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true,
      getString("pref-preset-provider-added", { args: { name: preset.name || preset.id } }));
  } else {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true,
      getString("pref-provider-added-success"));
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

export function showModelDetail(doc: Document, modelId?: string) {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  const featureCheckboxesEl = doc.getElementById("leadero-feature-checkboxes") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  if (!modelId) {
    // New model mode
    providerModelState.modelFormIsNew = true;
    providerModelState.providerFormIsNew = true;
    providerModelState.currentSelectedModelId = null;
    detail.style.display = "";
    confirmBtn.textContent = getString("pref-model-add-confirm");
    if (cancelBtn) cancelBtn.style.display = "";
    if (featureCheckboxesEl) featureCheckboxesEl.style.display = "";
    // Set modal title
    const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
    if (modalTitle) modalTitle.textContent = getString("pref-model-add");

    // Clear model fields
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const contextWindowInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const maxOutputInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
    const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;
    const visionCheckbox = doc.getElementById("leadero-model-vision") as any;

    if (modelIdInput) modelIdInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (contextWindowInput) contextWindowInput.value = "128000";
    if (maxOutputInput) maxOutputInput.value = "";
    if (thinkingCheckbox) thinkingCheckbox.checked = false;
    if (visionCheckbox) visionCheckbox.checked = false;

    // Clear capability checkboxes
    for (const feature of ALL_FEATURES) {
      const cb = doc.getElementById(`leadero-feature-${feature}`) as any;
      if (cb) cb.checked = false;
    }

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
  providerModelState.modelFormIsNew = false;
  providerModelState.providerFormIsNew = false;
  providerModelState.currentSelectedModelId = modelId;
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

  if (modelIdInput) modelIdInput.value = model.modelId;
  if (tempInput) tempInput.value = String(model.temperature);
  if (contextWindowInput) contextWindowInput.value = String(model.contextWindow);
  if (maxOutputInput) maxOutputInput.value = model.maxOutputTokens ? String(model.maxOutputTokens) : "";
  if (thinkingCheckbox) thinkingCheckbox.checked = model.thinkingEnabled;
  if (visionCheckbox) visionCheckbox.checked = model.supportsVision || false;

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

  // Update capability checkboxes
  updateFeatureCheckboxes(doc, model.id);

  // Refresh feature config grid to reflect this model's capabilities
  populateFeatureConfigGrid(doc);

  clearTestStatus(doc, "leadero-model-test-status", "leadero-model-test-message");
  clearTestStatus(doc, "leadero-provider-test-status", "leadero-provider-test-message");
}
