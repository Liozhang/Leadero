// ==================== Embedding Configuration (AI category sub-section) ====================

import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { PREFIX, NULL_WIN } from "./prefUtils";
import { EMBEDDING_SERVER_MODES } from "./prefProviderConstants";

export async function refreshEmbeddingStatus(doc: Document) {
  const modeMenulist = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
  const localModelMenulist = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
  const serverConfig = doc.getElementById(`${PREFIX}-embedding-server-config`) as HTMLElement | null;
  const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);

  const mode = modeMenulist?.value || "api";

  if (serverConfig) {
    serverConfig.style.display = (EMBEDDING_SERVER_MODES as readonly string[]).includes(mode) ? "" : "none";
  }

  if (mode === "local") {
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
    } catch { /* ignore */ }
  } else {
    if (downloadBtn) (downloadBtn as HTMLElement).style.display = "none";
    if (deleteBtn) (deleteBtn as HTMLElement).style.display = "none";
    if (statusEl) { statusEl.textContent = ""; statusEl.className = "connection-status"; }
  }
}

/** Sync Embedding Configuration sub-section to current embedding.mode pref. */
export function syncEmbeddingConfigUI(doc: Document) {
  const modeMenulist = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
  if (!modeMenulist) return;

  const mode = (getPrefDynamic("embedding.mode") as string) || "api";
  modeMenulist.value = mode;

  void refreshEmbeddingStatus(doc);
}

/** Initialize Embedding Configuration sub-section in AI category. */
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

  // Set initial values from prefs
  modeMenulist.value = (getPrefDynamic("embedding.mode") as string) || "api";
  localModelMenulist.value = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
  if (serverUrl) serverUrl.value = (getPrefDynamic("embedding.server.url") as string) || "";
  if (serverModel) serverModel.value = (getPrefDynamic("embedding.server.model") as string) || "";
  if (serverApiKey) serverApiKey.value = (getPrefDynamic("embedding.server.apiKey") as string) || "";

  // Mode change → persist pref, refresh visibility, sync Feature Assignment, prompt reindex
  modeMenulist.addEventListener("command", () => {
    const prevMode = (getPrefDynamic("embedding.mode") as string) || "api";
    const newMode = modeMenulist.value;
    setPrefDynamic("embedding.mode", newMode);

    void refreshEmbeddingStatus(doc);

    // Sync Feature Assignment embedding menulist
    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch { /* best-effort */ }

    // Refresh feature badges in model list
    try {
      const { renderUnifiedModelList } = require("./prefProviderList");
      renderUnifiedModelList(doc);
    } catch { /* best-effort */ }

    // Reindex prompt if mode changed
    if (newMode !== prevMode) {
      void (async () => {
        try {
          const { default: EmbeddingsManager } = await import("../../core/ai/EmbeddingsManager");
          const oldModel = EmbeddingsManager.getModelInfo().name;
          try {
            const { default: PdfChunkStore } = await import("../../core/search/PdfChunkStore");
            await PdfChunkStore.initialize();
            await PdfChunkStore.deleteChunksByModel(oldModel);
          } catch { /* chunk cleanup best-effort */ }
          Services.prompt.alert(
            null,
            getString("pref-embedding-local-reindex-title"),
            getString("pref-embedding-local-reindex-msg"),
          );
        } catch { /* best-effort */ }
      })();
    }
  });

  // Local model selection
  localModelMenulist?.addEventListener("command", () => {
    setPrefDynamic("embedding.local.model", localModelMenulist.value);
    void refreshEmbeddingStatus(doc);
  });

  // Server config bindings
  serverUrl?.addEventListener("input", () => setPrefDynamic("embedding.server.url", serverUrl.value));
  serverModel?.addEventListener("input", () => setPrefDynamic("embedding.server.model", serverModel.value));
  serverApiKey?.addEventListener("input", () => setPrefDynamic("embedding.server.apiKey", serverApiKey.value));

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
    // Refresh Feature Assignment list so download status reflects
    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch { /* best-effort */ }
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
    // Refresh Feature Assignment list so download status reflects
    try {
      const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
      populateFeatureConfigGrid(doc);
    } catch { /* best-effort */ }
  });

  // Initial status refresh
  void refreshEmbeddingStatus(doc);
}
