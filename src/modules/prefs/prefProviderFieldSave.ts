import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import type { ProviderConfig, ModelConfig, AdapterType } from "../../types/provider";
import { showProviderInfo } from "./prefProviderDetail";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";
import { renderUnifiedModelList } from "./prefProviderList";

// ==================== Provider Field Save Helpers ====================

/** Save provider field on input -- only when editing existing provider */
export function bindProviderFieldSave(doc: Document, elementId: string, field: keyof ProviderConfig) {
  const input = doc.getElementById(elementId) as HTMLInputElement;
  if (!input) return;

  input.addEventListener("input", () => {
    if (providerModelState.providerFormIsNew) return;
    // Don't save if field is read-only (locked preset)
    if (input.readOnly) return;

    // API key must be ASCII-only — HTTP headers reject non-ASCII bytes
    if (field === "apiKey" && input.value && /[^\x20-\x7E]/.test(input.value)) {
      input.style.borderColor = "var(--color-danger, red)";
      input.title = getString("pref-apikey-non-ascii-error");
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
export function bindProviderAdapterSave(doc: Document) {
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (!adapterSelect) return;

  adapterSelect.addEventListener("command", () => {
    if (providerModelState.providerFormIsNew) return;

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
export function bindModelFieldSave(doc: Document) {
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
      if (providerModelState.modelFormIsNew) return;
      if (!providerModelState.currentSelectedModelId) return;

      const model = ConfigManager.getModel(providerModelState.currentSelectedModelId);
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
      if (providerModelState.renderTimer) clearTimeout(providerModelState.renderTimer);
      const savedId = providerModelState.currentSelectedModelId;
      providerModelState.renderTimer = setTimeout(() => {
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
      if (providerModelState.modelFormIsNew) return;
      if (!providerModelState.currentSelectedModelId) return;

      const model = ConfigManager.getModel(providerModelState.currentSelectedModelId);
      if (!model) return;

      model.thinkingEnabled = thinkingCheckbox.checked;
      ConfigManager.updateModel(model);
    });
  }

  // Vision checkbox — sync with capabilities
  const visionCheckbox = doc.getElementById("leadero-model-vision") as any;
  if (visionCheckbox) {
    visionCheckbox.addEventListener("change", () => {
      if (!providerModelState.modelFormIsNew && providerModelState.currentSelectedModelId) {
        const model = ConfigManager.getModel(providerModelState.currentSelectedModelId);
        if (model) {
          model.supportsVision = visionCheckbox.checked;
          // Sync capabilities array
          if (!model.capabilities) model.capabilities = [];
          const idx = model.capabilities.indexOf("vision");
          if (visionCheckbox.checked && idx < 0) model.capabilities.push("vision");
          else if (!visionCheckbox.checked && idx >= 0) model.capabilities.splice(idx, 1);
          ConfigManager.updateModel(model);
          renderUnifiedModelList(doc);
        }
      }
    });
  }
}
