import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType } from "../../types/provider";
import { generateProviderId, generateModelId, PRESET_PROVIDERS } from "../../types/provider";
import { showConnectionResultGeneric, NULL_WIN } from "./prefUtils";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";
import { testProviderConnectivity, testModelConnection } from "./prefProviderConnection";
import { showModelDetail, loadProviderFields } from "./prefProviderDetail";
import { renderUnifiedModelList } from "./prefProviderList";
import { populateProviderDropdown, populatePresetProviderSelect } from "./prefProviderDropdown";
import { populateFeatureConfigGrid } from "./prefProviderFeatureConfig";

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

// ==================== Model CRUD ====================

export function handleModelCancel(doc: Document) {
  providerModelState.modelFormIsNew = false;
  providerModelState.providerFormIsNew = false;
  providerModelState.currentSelectedModelId = null;
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
  const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
  if (cancelBtn) cancelBtn.style.display = "none";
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
    Services.prompt.alert(null, "Leadero", `${getString("pref-model-save-failed")} ${saveErr?.message || String(saveErr)}`);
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
