import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import { PRESET_PROVIDERS } from "../../types/provider";
import { createXUL } from "./prefUtils";
import { ALL_FEATURES, FEATURE_LABEL_KEYS, FEATURE_MENULIST_IDS } from "./prefProviderConstants";
import type { FeatureKey } from "./prefProviderConstants";

// ==================== Feature Config Modal ====================

export function populateFeatureConfigModal(doc: Document) {
  const grid = doc.getElementById("leadero-feature-config-grid");
  if (!grid) return;

  // Clear previous content
  while (grid.firstChild) grid.removeChild(grid.firstChild);

  const allProviders = ConfigManager.getAllProviders();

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

    // Only models with matching capability (fallback to all)
    const candidates = ConfigManager.getModelsByCapability(feature as any);
    for (const model of candidates) {
      const provider = allProviders.find(p => p.id === model.providerId);
      const displayName = provider ? `${model.modelId} (${provider.name})` : model.modelId;
      const item = createXUL(doc, "menuitem");
      item.setAttribute("label", displayName);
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

export function openFeatureConfigModal(doc: Document) {
  populateFeatureConfigModal(doc);
  const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
  if (modal) modal.style.display = "";
}

export function closeFeatureConfigModal(doc: Document) {
  const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
  if (modal) modal.style.display = "none";
}

export function handleFeatureConfigSave(doc: Document, renderList: (doc: Document) => void) {
  for (const feature of ALL_FEATURES) {
    const fk = feature as FeatureKey;
    const menulist = doc.getElementById(FEATURE_MENULIST_IDS[fk]) as any;
    if (!menulist) continue;
    const modelId = menulist.value || "";
    ConfigManager.setModelForFeature(feature as any, modelId);
  }
  closeFeatureConfigModal(doc);
  renderList(doc);
}

// ==================== Feature Checkboxes ====================

export function updateFeatureCheckboxes(doc: Document, modelConfigId: string) {
  const model = ConfigManager.getModel(modelConfigId);
  const caps = new Set(model?.capabilities || []);
  for (const feature of ALL_FEATURES) {
    const checkbox = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (!checkbox) continue;
    checkbox.checked = caps.has(feature);
  }
}

export function handleFeatureCheckboxChange(
  doc: Document, feature: string, checked: boolean, currentSelectedModelId: string | null, renderList: (doc: Document) => void,
) {
  const modelConfigId = currentSelectedModelId;
  if (!modelConfigId) return;

  const model = ConfigManager.getModel(modelConfigId);
  if (!model) return;

  if (!model.capabilities) model.capabilities = [];
  const idx = model.capabilities.indexOf(feature);
  if (checked && idx < 0) {
    model.capabilities.push(feature);
  } else if (!checked && idx >= 0) {
    model.capabilities.splice(idx, 1);
  }
  // Sync supportsVision when vision capability changes
  if (feature === "vision") {
    model.supportsVision = checked;
  }
  ConfigManager.updateModel(model);

  // Refresh feature badges in list
  renderList(doc);
}
