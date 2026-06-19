import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType } from "../../types/provider";
import { generateProviderId, generateModelId, PRESET_PROVIDERS } from "../../types/provider";
import { clearTestStatus, createXUL, showConnectionResultGeneric, NULL_WIN } from "./prefUtils";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";
import { updateAuthSectionVisibility } from "./prefProviderAuth";
import { testProviderConnectivity, testModelConnection } from "./prefProviderConnection";
import { populateProviderDropdown, populatePresetProviderSelect } from "./prefProviderDropdown";
import { updateFeatureCheckboxes, populateFeatureConfigGrid } from "./prefProviderFeatureConfig";
import { renderUnifiedModelList } from "./prefProviderList";

// ==================== Provider Fields ====================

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
    const feedbackEl = doc.getElementById("leadero-model-feedback");
    if (feedbackEl) {
      feedbackEl.textContent = getString("pref-preset-provider-added", { args: { name: preset.name || preset.id } });
      feedbackEl.className = "connection-message success";
    }
  } else {
    const feedbackEl = doc.getElementById("leadero-model-feedback");
    if (feedbackEl) {
      feedbackEl.textContent = getString("pref-provider-added-success");
      feedbackEl.className = "connection-message success";
    }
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

// ==================== Model Detail Form ====================

export function showModelDetail(doc: Document, modelId?: string) {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  const featureCheckboxesEl = doc.getElementById("leadero-feature-checkboxes") as HTMLElement | null;
  if (!detail || !confirmBtn) return;

  // Always reset to text generation tab
  switchModalTab(doc, 0);

  if (!modelId) {
    // New model mode
    providerModelState.modelFormIsNew = true;
    providerModelState.providerFormIsNew = true;
    providerModelState.currentSelectedModelId = null;
    detail.style.display = "";
    // Restore footer buttons (may be hidden after embedding/mineru tab)
    if (confirmBtn) (confirmBtn as HTMLElement).style.display = "";
    confirmBtn.textContent = getString("pref-model-add-confirm");
    if (cancelBtn) cancelBtn.style.display = "";
    if (featureCheckboxesEl) featureCheckboxesEl.style.display = "";
    const testBtn = doc.getElementById("leadero-provider-test-btn") as HTMLElement | null;
    if (testBtn) testBtn.style.display = "";
    // Set modal title
    const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
    if (modalTitle) modalTitle.textContent = getString("pref-model-add");

    // Clear model fields
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const contextWindowInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const maxOutputInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
    const thinkingCheckbox = doc.getElementById("leadero-model-thinking") as any;

    if (modelIdInput) modelIdInput.value = "";
    if (tempInput) tempInput.value = "0.7";
    if (contextWindowInput) contextWindowInput.value = "128000";
    if (maxOutputInput) maxOutputInput.value = "";
    if (thinkingCheckbox) thinkingCheckbox.checked = false;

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

  if (modelIdInput) modelIdInput.value = model.modelId;
  if (tempInput) tempInput.value = String(model.temperature);
  if (contextWindowInput) contextWindowInput.value = String(model.contextWindow);
  if (maxOutputInput) maxOutputInput.value = model.maxOutputTokens ? String(model.maxOutputTokens) : "";
  if (thinkingCheckbox) thinkingCheckbox.checked = model.thinkingEnabled;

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

// ==================== Tab-based Modal Open ====================

/** Switch the modal tab UI (pure HTML tab buttons + panels). */
function switchModalTab(doc: Document, index: number) {
  const tabsContainer = doc.getElementById("leadero-model-tabs");
  const panelsContainer = doc.getElementById("leadero-model-tabpanels");
  if (!tabsContainer || !panelsContainer) return;

  const buttons = tabsContainer.querySelectorAll<HTMLElement>(".pref-modal-tab");
  const panels = panelsContainer.querySelectorAll<HTMLElement>(".pref-modal-tabpanel");

  buttons.forEach((btn: HTMLElement, i: number) => {
    btn.classList.toggle("active", i === index);
  });
  panels.forEach((panel: HTMLElement, i: number) => {
    panel.classList.toggle("active", i === index);
  });
}

/** Bind click events on tab buttons (called once during init). */
export function bindModalTabs(doc: Document) {
  const tabsContainer = doc.getElementById("leadero-model-tabs");
  if (!tabsContainer) return;

  tabsContainer.querySelectorAll<HTMLElement>(".pref-modal-tab").forEach((btn: HTMLElement) => {
    btn.addEventListener("click", () => {
      const idx = Number((btn as HTMLElement).getAttribute("data-tab"));
      if (!isNaN(idx)) switchModalTab(doc, idx);
    });
  });
}

/** Open the model config modal and switch to a specific tab. */
export function showModelDetailForTab(doc: Document, tab: "text" | "embedding" | "mineru") {
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (!detail) return;

  const tabMap: Record<string, number> = { text: 0, embedding: 1, mineru: 2 };
  switchModalTab(doc, tabMap[tab]);

  if (tab === "text") {
    // Reuse existing showModelDetail for text generation (new model)
    showModelDetail(doc);
  } else if (tab === "embedding") {
    // Open modal for embedding config (no model CRUD, just config editing)
    detail.style.display = "";
    const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
    if (modalTitle) modalTitle.textContent = getString("pref-model-tab-embedding");

    // Hide text-generation-specific footer buttons
    const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
    const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
    const testBtn = doc.getElementById("leadero-provider-test-btn");
    if (confirmBtn) (confirmBtn as HTMLElement).style.display = "none";
    if (cancelBtn) cancelBtn.style.display = "none";
    if (testBtn) (testBtn as HTMLElement).style.display = "none";

    // Sync current embedding values
    try {
      const { syncEmbeddingConfigUI } = require("./prefEmbedding");
      syncEmbeddingConfigUI(doc);
      const { refreshEmbeddingStatus } = require("./prefEmbedding");
      refreshEmbeddingStatus(doc);
    } catch { /* best-effort */ }
  } else if (tab === "mineru") {
    // Open modal for MinerU config
    detail.style.display = "";
    const modalTitle = doc.getElementById("leadero-modal-title") as HTMLElement | null;
    if (modalTitle) modalTitle.textContent = getString("pref-model-tab-mineru");

    // Hide text-generation-specific footer buttons
    const confirmBtn = doc.getElementById("leadero-model-confirm-btn");
    const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
    const testBtn = doc.getElementById("leadero-provider-test-btn");
    if (confirmBtn) (confirmBtn as HTMLElement).style.display = "none";
    if (cancelBtn) cancelBtn.style.display = "none";
    if (testBtn) (testBtn as HTMLElement).style.display = "none";

    // MinerU values are bound by prefPdfParser.ts, already loaded on prefs init
  }
}

// ==================== CRUD Operations ====================

export function handleModelCancel(doc: Document) {
  providerModelState.modelFormIsNew = false;
  providerModelState.providerFormIsNew = false;
  providerModelState.currentSelectedModelId = null;
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  if (cancelBtn) cancelBtn.style.display = "none";

  // Restore footer buttons that may have been hidden for embedding/mineru tabs
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn") as HTMLElement | null;
  const testBtn = doc.getElementById("leadero-provider-test-btn") as HTMLElement | null;
  if (confirmBtn) confirmBtn.style.display = "";
  if (testBtn) testBtn.style.display = "";

  // Reset tab to text generation for next open
  switchModalTab(doc, 0);
}

export async function handleModelConfirm(doc: Document) {
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn") as HTMLElement | null;
  if (confirmBtn) { confirmBtn.setAttribute("disabled", "true"); }
  try {
    if (providerModelState.modelFormIsNew) {
      await handleAddModel(doc);
    } else {
      await handleEditModelSave(doc);
    }
  } finally {
    if (confirmBtn) { confirmBtn.removeAttribute("disabled"); }
  }
}

async function handleEditModelSave(doc: Document) {
  if (!providerModelState.currentSelectedModelId) return;
  const model = ConfigManager.getModel(providerModelState.currentSelectedModelId);
  if (!model) return;

  const provider = ConfigManager.getProvider(model.providerId);
  if (!provider) return;

  // Always test connection — local LLMs may not need an API key
  try {
    await testModelConnection(
      doc, provider.adapter, provider.baseUrl, provider.apiKey || "", model.modelId,
      "leadero-model-test-status", "leadero-model-test-message"
    );
  } catch (e: any) {
    Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    return;
  }

  try {
    // Explicitly save all form fields to ensure persistence
    // (real-time save via input events may miss browser autofill or paste-same-value)
    const modelIdInput = doc.getElementById("leadero-model-modelid") as HTMLInputElement;
    const tempInput = doc.getElementById("leadero-model-temperature") as HTMLInputElement;
    const ctxInput = doc.getElementById("leadero-model-contextwindow") as HTMLInputElement;
    const maxOutInput = doc.getElementById("leadero-model-maxoutput") as HTMLInputElement;
    const thinkingCb = doc.getElementById("leadero-model-thinking") as any;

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
    model.supportsVision = (doc.getElementById("leadero-feature-vision") as any)?.checked || false;

    ConfigManager.updateModel(model);
    const feedbackEl = doc.getElementById("leadero-model-feedback");
    if (feedbackEl) {
      feedbackEl.textContent = getString("pref-model-saved");
      feedbackEl.className = "connection-message success";
    }
    // Clear vision feature assignment if this model no longer supports it
    if (!model.supportsVision) {
      const assigned = ConfigManager.getModelForFeature("vision" as any);
      if (assigned === model.modelId) {
        ConfigManager.setModelForFeature("vision" as any, "");
      }
    }
  } catch (saveErr: any) {
    Services.prompt.alert(null as unknown as mozIDOMWindowProxy, "Leadero", `${getString("pref-model-save-failed")} ${saveErr?.message || String(saveErr)}`);
  }

  // Close detail panel after successful test and save
  populateFeatureConfigGrid(doc);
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
  const feedbackEl = doc.getElementById("leadero-model-feedback");
  const confirmBtn = doc.getElementById("leadero-model-confirm-btn");

  let providerId = providerSelect?.value;
  const modelId = modelIdInput?.value?.trim();

  if (!providerId || !modelId) {
    if (feedbackEl) {
      feedbackEl.textContent = getString("pref-model-fields-required");
      feedbackEl.className = "connection-message error";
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
      if (feedbackEl) {
        feedbackEl.textContent = getString("pref-provider-fields-required");
        feedbackEl.className = "connection-message error";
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

    try {
      await testModelConnection(
        doc, provider.adapter, provider.baseUrl, provider.apiKey, modelId,
        "leadero-model-test-status", "leadero-model-test-message"
      );
    } catch (e: any) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
      if (confirmBtn) confirmBtn.textContent = getString("pref-model-add-confirm");
      return;
    }

    if (confirmBtn) confirmBtn.textContent = getString("pref-model-add-confirm");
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
    capabilities: ALL_FEATURES.filter(f => (doc.getElementById(`leadero-feature-${f}`) as any)?.checked),
    supportsVision: (doc.getElementById("leadero-feature-vision") as any)?.checked || false,
  };

  ConfigManager.addModel(newModel);
  providerModelState.modelFormIsNew = false;
  providerModelState.currentSelectedModelId = newModel.id;

  // Re-render list and select the new model.
  // Note: populateFeatureConfigGrid is intentionally omitted here —
  // showModelDetail() below unconditionally calls it, avoiding a duplicate refresh.
  renderUnifiedModelList(doc);

  // Switch to edit mode for the new model
  showModelDetail(doc, newModel.id);

  if (feedbackEl) {
    feedbackEl.textContent = getString("pref-model-added-success");
    feedbackEl.className = "connection-message success";
  }
}

// ==================== Provider Edit Save ====================

export async function handleProviderEditSave(doc: Document) {
  if (providerModelState.providerFormIsNew) {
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

  try {
    await testProviderConnectivity(
      doc, adapter, baseUrl, apiKey,
      "leadero-provider-test-status", "leadero-provider-test-message"
    );
  } catch (e: any) {
    Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    return;
  }

  // Update testedAt on success
  provider.testedAt = Date.now();
  ConfigManager.updateProvider(provider);

  const feedbackEl = doc.getElementById("leadero-model-feedback");
  if (feedbackEl) {
    feedbackEl.textContent = getString("pref-provider-saved");
    feedbackEl.className = "connection-message success";
  }
}

async function handleAddProviderPersist(doc: Document) {
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
  const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
  const feedbackEl = doc.getElementById("leadero-model-feedback");

  const baseUrl = baseUrlInput?.value?.trim();
  if (!baseUrl) {
    Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-provider-fields-required"));
    return;
  }

  const apiKey = apiKeyInput?.value?.trim();
  const adapter = (adapterSelect?.value || "openai") as AdapterType;

  showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", true, getString("pref-test-connection-testing"));

  try {
    await testProviderConnectivity(
      doc, adapter, baseUrl, apiKey || "",
      "leadero-provider-test-status", "leadero-provider-test-message"
    );
  } catch (e: any) {
    Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    return;
  }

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
  providerModelState.providerFormIsNew = false;

  // Refresh UI
  renderUnifiedModelList(doc);
  populatePresetProviderSelect(doc);
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) populateProviderDropdown(doc, modelProviderSelect, newProvider.id);

  // Load the new provider's fields
  loadProviderFields(doc, newProvider.id);

  if (feedbackEl) {
    feedbackEl.textContent = getString("pref-provider-added-success");
    feedbackEl.className = "connection-message success";
  }
}

// ==================== Exports for external consumers ====================

/** Re-exported for prefProviderFieldSave.ts which needs to refresh after field save */
export { loadProviderFields };
