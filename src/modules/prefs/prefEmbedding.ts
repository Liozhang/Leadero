// ==================== Embedding Configuration ====================

import { getString } from "../../utils/locale";
import { getPrefDynamic, setPrefDynamic, clearPref } from "../../utils/prefs";
import { PREFIX, NULL_WIN, showConnectionResultGeneric, clearTestStatus } from "./prefUtils";
import { EMBEDDING_SERVER_MODES } from "./prefProviderConstants";

// ---------- Embedding Provider Presets ----------

interface EmbeddingProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  recommendedModels: string[];
}

const EMBEDDING_PROVIDER_PRESETS: EmbeddingProviderPreset[] = [
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", recommendedModels: ["text-embedding-3-small", "text-embedding-3-large"] },
  { id: "siliconflow", name: "Silicon Flow", baseUrl: "https://api.siliconflow.cn/v1", recommendedModels: ["BAAI/bge-m3", "Pro/BAAI/bge-large-en-v1.5"] },
  { id: "jina", name: "Jina AI", baseUrl: "https://api.jina.ai/v1", recommendedModels: ["jina-embeddings-v3", "jina-embeddings-v2-base-en"] },
  { id: "cohere", name: "Cohere", baseUrl: "https://api.cohere.ai/v1", recommendedModels: ["embed-english-v3.0", "embed-multilingual-v3.0"] },
  { id: "voyage", name: "Voyage AI", baseUrl: "https://api.voyageai.com/v1", recommendedModels: ["voyage-3", "voyage-3-lite"] },
  { id: "zhipu", name: "Zhipu (GLM)", baseUrl: "https://open.bigmodel.cn/api/paas/v4", recommendedModels: ["embedding-3"] },
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", recommendedModels: ["deepseek-chat"] },
  { id: "qwen", name: "Qwen (Alibaba)", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", recommendedModels: ["text-embedding-v3"] },
  { id: "modelscope", name: "ModelScope", baseUrl: "https://api-inference.modelscope.cn/v1", recommendedModels: ["BAAI/bge-m3"] },
  { id: "minimax", name: "MiniMax", baseUrl: "https://api.minimax.chat/v1", recommendedModels: ["text-embedding"] },
  { id: "stepfun", name: "StepFun", baseUrl: "https://api.stepfun.com/v1", recommendedModels: ["step-embedding"] },
];

// ---------- Visibility & Status ----------

/** Refresh embedding tab visibility and download status based on current mode. */
export async function refreshEmbeddingStatus(doc: Document) {
  const modeMenulist = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
  const localModelMenulist = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
  const serverConfig = doc.getElementById(`${PREFIX}-embedding-server-config`) as HTMLElement | null;
  const localConfig = doc.getElementById(`${PREFIX}-embedding-local-config`) as HTMLElement | null;
  const downloadSection = doc.getElementById(`${PREFIX}-embedding-download-section`) as HTMLElement | null;
  const providerLabel = doc.getElementById("leadero-embedding-provider-label") as HTMLElement | null;
  const providerSelect = doc.getElementById("leadero-embedding-provider-select") as any;
  const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);
  const descEl = doc.getElementById("leadero-embedding-desc") as HTMLElement | null;

  const mode = modeMenulist?.value || "api";
  const isServer = (EMBEDDING_SERVER_MODES as readonly string[]).includes(mode);
  const isLocal = mode === "local";

  // Server config: show for api/ollama/vllm/llamacpp
  if (serverConfig) serverConfig.style.display = isServer ? "" : "none";

  // Local config: show for local mode only
  if (localConfig) localConfig.style.display = isLocal ? "" : "none";

  // Download section: show for local mode only
  if (downloadSection) downloadSection.style.display = isLocal ? "" : "none";

  // Provider preset: show only for api mode (local servers have their own URL)
  if (providerLabel) providerLabel.style.display = mode === "api" ? "" : "none";
  if (providerSelect) providerSelect.style.display = mode === "api" ? "" : "none";

  // Description text
  if (descEl) {
    if (isLocal) {
      descEl.setAttribute("data-l10n-id", "pref-embedding-local-desc");
    } else if (mode === "api") {
      descEl.setAttribute("data-l10n-id", "pref-embedding-api-desc");
    } else {
      descEl.setAttribute("data-l10n-id", "pref-embedding-server-desc");
    }
  }

  // Download status (local mode only)
  if (isLocal) {
    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const modelName = localModelMenulist?.value || "Xenova/all-MiniLM-L6-v2";
      const downloaded = await downloadMgr.isModelDownloaded(modelName);
      if (downloadBtn) (downloadBtn as HTMLElement).style.display = downloaded ? "none" : "";
      if (deleteBtn) (deleteBtn as HTMLElement).style.display = downloaded ? "" : "none";
      if (statusEl) {
        statusEl.textContent = downloaded
          ? getString("pref-embedding-local-status-ready")
          : getString("pref-embedding-local-status-missing");
        statusEl.className = downloaded ? "connection-status success" : "connection-status";
      }
    } catch (e) { Zotero.debug("leadero: [embedding] check local model download status failed: " + (e ?? "")); }
  } else {
    if (downloadBtn) (downloadBtn as HTMLElement).style.display = "none";
    if (deleteBtn) (deleteBtn as HTMLElement).style.display = "none";
    if (statusEl) { statusEl.textContent = ""; statusEl.className = "connection-status"; }
  }
}

/** Populate the embedding provider preset dropdown and recommended models datalist. */
function populateEmbeddingProviderPresets(doc: Document) {
  const select = doc.getElementById("leadero-embedding-provider-select") as any;
  const datalist = doc.getElementById("leadero-embedding-recommended-list") as HTMLDataListElement | null;
  if (!select) return;

  // Populate provider dropdown
  const popup = select.querySelector("menupopup");
  if (popup) {
    // Keep first item (custom placeholder)
    while (popup.children.length > 1) popup.removeChild(popup.lastChild!);
    for (const preset of EMBEDDING_PROVIDER_PRESETS) {
      const item = (doc.ownerDocument || doc).createElementNS(
        "http://www.mozilla.org/keymaster/gatekeeper/there.is.only.xul", "menuitem"
      );
      item.setAttribute("value", preset.id);
      item.setAttribute("label", preset.name);
      popup.appendChild(item);
    }
  }

  // Populate recommended models datalist
  if (datalist) {
    datalist.innerHTML = "";
    for (const preset of EMBEDDING_PROVIDER_PRESETS) {
      for (const model of preset.recommendedModels) {
        const option = doc.createElementNS("http://www.w3.org/1999/xhtml", "option") as HTMLOptionElement;
        option.value = model;
        datalist.appendChild(option);
      }
    }
  }
}

/** Fill server URL and model when an embedding provider preset is selected. */
function handleEmbeddingProviderSelect(doc: Document) {
  const select = doc.getElementById("leadero-embedding-provider-select") as any;
  if (!select) return;

  select.addEventListener("command", () => {
    const presetId = select.value;
    const preset = EMBEDDING_PROVIDER_PRESETS.find(p => p.id === presetId);
    const serverUrl = doc.getElementById(`${PREFIX}-embedding-server-url`) as HTMLInputElement | null;
    const serverModel = doc.getElementById(`${PREFIX}-embedding-server-model`) as HTMLInputElement | null;

    setPrefDynamic("embedding.server.presetId", presetId);
    if (preset && serverUrl) {
      serverUrl.value = preset.baseUrl;
      setPrefDynamic("embedding.server.baseUrl", preset.baseUrl);
    }
    if (serverModel && preset) {
      serverModel.value = preset.recommendedModels[0] || "";
      setPrefDynamic("embedding.server.model", serverModel.value);
    }
  });
}

/** Sync Embedding Configuration UI to current prefs (for modal open). */
export function syncEmbeddingConfigUI(doc: Document) {
  const modeMenulist = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
  if (!modeMenulist) return;

  const mode = (getPrefDynamic("embedding.mode") as string) || "api";
  modeMenulist.value = mode;

  // Sync provider preset selection
  const presetId = (getPrefDynamic("embedding.server.presetId") as string) || "";
  const providerSelect = doc.getElementById("leadero-embedding-provider-select") as any;
  if (providerSelect) providerSelect.value = presetId;

  void refreshEmbeddingStatus(doc);
}

/** Initialize Embedding Configuration in the modal tab. */
export function initEmbeddingConfigUI(doc: Document) {
  const modeMenulist = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
  const localModelMenulist = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
  const serverUrl = doc.getElementById(`${PREFIX}-embedding-server-url`) as HTMLInputElement | null;
  const serverModel = doc.getElementById(`${PREFIX}-embedding-server-model`) as HTMLInputElement | null;
  const serverApiKey = doc.getElementById(`${PREFIX}-embedding-server-apikey`) as HTMLInputElement | null;
  const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);
  const messageEl = doc.getElementById(`${PREFIX}-embedding-message`);

  if (!modeMenulist) return;

  // Populate provider presets
  populateEmbeddingProviderPresets(doc);
  handleEmbeddingProviderSelect(doc);

  // Set initial values from prefs
  modeMenulist.value = (getPrefDynamic("embedding.mode") as string) || "api";
  localModelMenulist.value = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
  if (serverUrl) serverUrl.value = (getPrefDynamic("embedding.server.baseUrl") as string) || "";
  if (serverModel) serverModel.value = (getPrefDynamic("embedding.server.model") as string) || "";
  if (serverApiKey) serverApiKey.value = (getPrefDynamic("embedding.server.apiKey") as string) || "";

  // Sync provider preset selection
  const providerSelect = doc.getElementById("leadero-embedding-provider-select") as any;
  const savedPresetId = (getPrefDynamic("embedding.server.presetId") as string) || "";
  if (providerSelect) providerSelect.value = savedPresetId;

  // Mode change
  modeMenulist.addEventListener("command", () => {
    const prevMode = (getPrefDynamic("embedding.mode") as string) || "api";
    const newMode = modeMenulist.value;
    setPrefDynamic("embedding.mode", newMode);

    void refreshEmbeddingStatus(doc);

    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch (e) { Zotero.debug("leadero: [embedding] refresh feature config grid on mode change failed: " + (e ?? "")); }
    try {
      const { renderUnifiedModelList } = require("./prefProviderList");
      renderUnifiedModelList(doc);
    } catch (e) { Zotero.debug("leadero: [embedding] refresh unified model list on mode change failed: " + (e ?? "")); }

    if (newMode !== prevMode) {
      if (messageEl) {
        messageEl.textContent = getString("pref-embedding-local-reindex-msg");
        messageEl.className = "connection-message";
      }
      void (async () => {
        try {
          const { default: EmbeddingsManager } = await import("../../core/ai/EmbeddingsManager");
          const oldModel = EmbeddingsManager.getModelInfo().name;
          try {
            const { default: PdfChunkStore } = await import("../../core/search/PdfChunkStore");
            await PdfChunkStore.initialize();
            await PdfChunkStore.deleteChunksByModel(oldModel);
          } catch (e) { Zotero.debug("leadero: [embedding] delete chunks by old model failed: " + (e ?? "")); }
          if (messageEl) {
            messageEl.textContent = getString("pref-embedding-local-reindex-done");
            messageEl.className = "connection-message success";
          }
        } catch (e) { Zotero.debug("leadero: [embedding] reindex on mode change failed: " + (e ?? "")); }
      })();
    }
  });

  // Local model selection
  localModelMenulist?.addEventListener("command", () => {
    const prevModel = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
    const newModel = localModelMenulist.value;
    setPrefDynamic("embedding.local.model", newModel);

    void refreshEmbeddingStatus(doc);

    if (newModel !== prevModel) {
      if (messageEl) {
        messageEl.textContent = getString("pref-embedding-local-reindex-msg");
        messageEl.className = "connection-message";
      }
      void (async () => {
        try {
          const { default: PdfChunkStore } = await import("../../core/search/PdfChunkStore");
          await PdfChunkStore.initialize();
          await PdfChunkStore.deleteChunksByModel(prevModel);
        } catch (e) { Zotero.debug("leadero: [embedding] delete chunks by old local model failed: " + (e ?? "")); }
        if (messageEl) {
          messageEl.textContent = getString("pref-embedding-local-reindex-done");
          messageEl.className = "connection-message success";
        }
      })();
    }
  });

  // Server config bindings
  serverUrl?.addEventListener("input", () => {
    setPrefDynamic("embedding.server.baseUrl", serverUrl.value);
    // User manually changed URL → clear preset selection
    // Note: programmatic serverUrl.value = ... (preset select) does NOT fire input event, no race
    clearPref("embedding.server.presetId");
  });
  serverModel?.addEventListener("input", () => setPrefDynamic("embedding.server.model", serverModel.value));
  serverApiKey?.addEventListener("input", () => setPrefDynamic("embedding.server.apiKey", serverApiKey.value));

  // Server connection test
  const testBtn = doc.getElementById(`${PREFIX}-embedding-test-btn`);
  testBtn?.addEventListener("click", async () => {
    const url = serverUrl?.value?.trim() || "";
    const model = serverModel?.value?.trim() || "";
    if (!url) {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-embedding-test-url-required" as any));
      return;
    }
    if (!model) {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("pref-embedding-test-model-required" as any));
      return;
    }

    clearTestStatus(doc, `${PREFIX}-embedding-test-status`, `${PREFIX}-embedding-test-message`);
    if (testBtn) (testBtn as HTMLButtonElement).disabled = true;
    try {
      const { createOpenAI } = await import("@ai-sdk/openai");
      const { embed } = await import("ai");
      const { createZoteroFetch } = await import("../../core/ai/EmbeddingsManager");

      const apiKey = serverApiKey?.value?.trim() || "not-required";
      const provider = createOpenAI({
        apiKey,
        baseURL: url,
        fetch: createZoteroFetch() as any,
      });
      const embeddingModel = provider.embedding(model);
      const { embedding } = await embed({ model: embeddingModel, value: "leadero connection test" });

      if (Array.isArray(embedding) && embedding.length > 0) {
        showConnectionResultGeneric(
          doc,
          `${PREFIX}-embedding-test-status`,
          `${PREFIX}-embedding-test-message`,
          true,
          getString("pref-embedding-test-success" as any, { args: { dim: String(embedding.length) } }),
        );
      } else {
        showConnectionResultGeneric(
          doc,
          `${PREFIX}-embedding-test-status`,
          `${PREFIX}-embedding-test-message`,
          false,
          getString("pref-embedding-test-empty" as any),
        );
      }
    } catch (e: any) {
      showConnectionResultGeneric(
        doc,
        `${PREFIX}-embedding-test-status`,
        `${PREFIX}-embedding-test-message`,
        false,
        (e as Error)?.message || String(e) || getString("pref-embedding-test-failed" as any),
      );
    } finally {
      if (testBtn) (testBtn as HTMLButtonElement).disabled = false;
    }
  });

  // Download button
  downloadBtn?.addEventListener("click", async () => {
    if (statusEl) {
      statusEl.textContent = getString("pref-embedding-local-status-downloading");
      statusEl.className = "connection-status";
    }
    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const modelName = localModelMenulist?.value || "Xenova/all-MiniLM-L6-v2";
      const result = await downloadMgr.downloadModel(modelName, (progress: any) => {
        if (statusEl && progress.file) {
          statusEl.textContent = `${progress.file} ${progress.percent}%`;
        }
      });
      if (result.success) {
        if (messageEl) {
          messageEl.textContent = getString("pref-embedding-local-success");
          messageEl.className = "connection-message success";
        }
      } else {
        Services.prompt.alert(NULL_WIN, "Leadero", result.error || getString("pref-embedding-local-failed"));
      }
    } catch (e: any) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-embedding-local-failed"));
    }
    void refreshEmbeddingStatus(doc);
    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch (e) { Zotero.debug("leadero: [embedding] refresh feature config grid after download failed: " + (e ?? "")); }
  });

  // Delete button
  deleteBtn?.addEventListener("click", async () => {
    const confirmed = Services.prompt.confirm(
      NULL_WIN,
      "Leadero",
      getString("pref-embedding-local-delete-confirm"),
    );
    if (!confirmed) return;
    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const modelName = localModelMenulist?.value || "Xenova/all-MiniLM-L6-v2";
      await downloadMgr.deleteModel(modelName);
      if (messageEl) {
        messageEl.textContent = getString("pref-embedding-local-delete-success");
        messageEl.className = "connection-message success";
      }
    } catch (e: any) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-embedding-local-failed"));
    }
    void refreshEmbeddingStatus(doc);
    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch (e) { Zotero.debug("leadero: [embedding] refresh feature config grid after delete failed: " + (e ?? "")); }
  });

  // Initial status refresh
  void refreshEmbeddingStatus(doc);
}
