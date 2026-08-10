// require() below breaks circular deps between pref modules (no static import cycle possible)
/* eslint-disable @typescript-eslint/no-require-imports */
import { getString } from "../../utils/locale";
import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import ConfigManager from "../../utils/config/ConfigManager";
import { createXUL, NULL_WIN } from "./prefUtils";
import { ALL_FEATURES, FEATURE_LABEL_KEYS, FEATURE_DESC_KEYS, FEATURE_MENULIST_IDS, EMBEDDING_LOCAL_PREFIX } from "./prefProviderConstants";
import type { FeatureKey } from "./prefProviderConstants";

// ==================== Feature Config (Inline Grid with Descriptions) ====================

export function populateFeatureConfigGrid(doc: Document) {
  const container = doc.getElementById("leadero-feature-config-grid");
  if (!container) return;

  // Clear previous content
  while (container.firstChild) container.removeChild(container.firstChild);

  const allProviders = ConfigManager.getAllProviders();

  // Wrap in a feature-list for consistent styling with model detail panel
  container.classList.remove("form-grid");
  container.classList.add("feature-list");

  for (const feature of ALL_FEATURES) {
    const fk = feature as FeatureKey;

    const row = doc.createElementNS("http://www.w3.org/1999/xhtml", "div") as HTMLElement;
    row.classList.add("feature-row");

    // Feature name label
    const label = doc.createElementNS("http://www.w3.org/1999/xhtml", "label") as HTMLElement;
    label.classList.add("feature-name");
    label.textContent = getString(FEATURE_LABEL_KEYS[fk] as any) || feature;

    // Menulist for model selection
    const menulist = createXUL(doc, "menulist") as any;
    menulist.id = FEATURE_MENULIST_IDS[fk];
    menulist.setAttribute("native", "true");
    menulist.setAttribute("style", "width: 220px; margin-left: auto;");

    const popup = createXUL(doc, "menupopup");

    // Empty option
    const emptyItem = createXUL(doc, "menuitem");
    emptyItem.setAttribute("label", getString("pref-feature-select"));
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

    // Inline save: persist immediately on selection change
    // Embedding has its own handler (below) that dispatches based on value prefix
    if (feature !== "embedding") {
      menulist.addEventListener("command", () => {
        const selectedModelId = menulist.value || "";
        ConfigManager.setModelForFeature(feature as any, selectedModelId);
        // Refresh feature badges in model list
        const { renderUnifiedModelList } = require("./prefProviderList");
        renderUnifiedModelList(doc);
        // Show inline feedback
        const feedbackEl = doc.getElementById("leadero-model-feedback");
        if (feedbackEl) {
          feedbackEl.textContent = getString(selectedModelId ? "pref-feature-switched-success" : "pref-feature-cleared");
          feedbackEl.className = "connection-message success";
        }
      });
    }

    // Feature description
    const desc = doc.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLElement;
    desc.classList.add("feature-desc");
    desc.textContent = getString(FEATURE_DESC_KEYS[fk] as any) || "";

    row.appendChild(label);
    row.appendChild(menulist as unknown as Node);
    row.appendChild(desc);
    container.appendChild(row);

    // Embedding row: local models only
    if (feature === "embedding") {
      (async () => {
        try {
          // Re-populate popup with local model options
          while (popup.firstChild) popup.removeChild(popup.firstChild);

          // Empty option
          const emptyItem2 = createXUL(doc, "menuitem");
          emptyItem2.setAttribute("label", getString("pref-feature-select"));
          emptyItem2.setAttribute("value", "");
          popup.appendChild(emptyItem2);

          // Local models (from ModelDownloadManager)
          let downloadedModels: string[] = [];
          try {
            const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
            downloadedModels = await downloadMgr.listDownloadedModels();
          } catch { /* keep empty */ }

          const allLocalModels = [
            "Xenova/all-MiniLM-L6-v2",
            "Xenova/paraphrase-multilingual-mpnet-base-v2",
            "Xenova/multilingual-e5-large",
          ]; // sync with ModelDownloadManager.AVAILABLE_MODELS
          for (const modelName of allLocalModels) {
            if (!downloadedModels.includes(modelName)) continue;
            const item = createXUL(doc, "menuitem");
            item.setAttribute("label", getString("pref-embedding-option-local-downloaded", { args: { name: modelName } }));
            item.setAttribute("value", `${EMBEDDING_LOCAL_PREFIX}${modelName}`);
            popup.appendChild(item);
          }

          // Set current value
          const localModel = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
          menulist.value = `${EMBEDDING_LOCAL_PREFIX}${localModel}`;

          // Change handler: only local models
          menulist.addEventListener("command", () => {
            const val = (menulist.value || "") as string;
            const prevModel = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";

            if (val.startsWith(EMBEDDING_LOCAL_PREFIX)) {
              const modelName = val.slice(EMBEDDING_LOCAL_PREFIX.length);
              setPrefDynamic("embedding.mode", "local");
              setPrefDynamic("embedding.local.model", modelName);
              ConfigManager.setModelForFeature("embedding", "");
            }

            // Sync embedding config sub-section
            try {
              const { syncEmbeddingConfigUI } = require("./prefEmbedding");
              syncEmbeddingConfigUI(doc);
            } catch { /* best-effort */ }

            // Refresh feature badges in model list
            try {
              const { renderUnifiedModelList } = require("./prefProviderList");
              renderUnifiedModelList(doc);
            } catch { /* best-effort */ }

            // Show feedback
            const feedbackEl = doc.getElementById("leadero-model-feedback");
            if (feedbackEl) {
              feedbackEl.textContent = getString(val ? "pref-feature-switched-success" : "pref-feature-cleared");
              feedbackEl.className = "connection-message success";
            }

            // Reindex prompt if model changed
            if (val !== `${EMBEDDING_LOCAL_PREFIX}${prevModel}`) {
              void (async () => {
                try {
                  const { default: PdfChunkStore } = await import("../../core/search/PdfChunkStore");
                  await PdfChunkStore.initialize();
                  await PdfChunkStore.deleteChunksByModel(prevModel);
                } catch { /* chunk cleanup best-effort */ }
                Services.prompt.alert(
                  NULL_WIN,
                  getString("pref-embedding-local-reindex-title"),
                  getString("pref-embedding-local-reindex-msg"),
                );
              })();
            }
          });
        } catch { /* keep empty list on error */ }
      })();
    }
  }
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
