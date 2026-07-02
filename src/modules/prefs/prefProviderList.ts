// require() breaks circular dep between pref modules
/* eslint-disable @typescript-eslint/no-require-imports */
import { getString } from "../../utils/locale";
import ConfigManager from "../../utils/config/ConfigManager";
import { createXUL, NULL_WIN } from "./prefUtils";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";

// ==================== Unified Model List ====================

/** Build a map of model.configId -> capability names declared on that model */
function buildFeatureMap(): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const model of ConfigManager.getAllModels()) {
    const caps = model.capabilities || [];
    if (caps.length > 0) {
      map.set(model.id, [...caps]);
    }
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
    emptyDiv.textContent = getString("pref-no-models");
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
    const assignedFeatures = featureMap.get(model.id) || [];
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
  if (providerModelState.currentSelectedModelId) {
    const items = list.querySelectorAll("richlistitem");
    for (const item of items) {
      if (item.getAttribute("value") === providerModelState.currentSelectedModelId) {
        (list as any).selectedItem = item;
        break;
      }
    }
  }
}

// ==================== Delete Model (placed here to avoid Crud <-> List circular dep) ====================

function handleDeleteModel(doc: Document, modelId: string) {
  const model = ConfigManager.getModel(modelId);
  if (!model) return;

  const confirmed = Services.prompt.confirm(
    NULL_WIN,
    "Leadero",
    getString("pref-model-delete-confirm", { args: { name: model.name || model.modelId } }),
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
  if (providerModelState.currentSelectedModelId === modelId) {
    providerModelState.currentSelectedModelId = null;
  }

  renderUnifiedModelList(doc);

  const feedbackEl = doc.getElementById("leadero-model-feedback");
  if (feedbackEl) {
    feedbackEl.textContent = getString("pref-model-deleted-success");
    feedbackEl.className = "connection-message success";
  }

  // Refresh feature config grid (removeModel may have cleared assignments)
  try { const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig"); populateFeatureConfigGrid(doc); } catch { /* best-effort */ }

  // Hide detail panel
  const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
  if (detail) detail.style.display = "none";
}
