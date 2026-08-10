// ==================== Embedding Configuration ====================

// require() breaks circular deps between pref modules
/* eslint-disable @typescript-eslint/no-require-imports */
import { getString } from "../../utils/locale";
import { getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { PREFIX, NULL_WIN } from "./prefUtils";
import type { DownloadProgress } from "../../core/embedding/ModelDownloadManager";

// ---------- Visibility & Status ----------

/** Refresh embedding tab visibility and download status. */
export async function refreshEmbeddingStatus(doc: Document) {
  const localModelMenulist = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
  const localConfig = doc.getElementById(`${PREFIX}-embedding-local-config`) as HTMLElement | null;
  const downloadSection = doc.getElementById(`${PREFIX}-embedding-download-section`) as HTMLElement | null;
  const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);
  const descEl = doc.getElementById("leadero-embedding-desc") as HTMLElement | null;

  // Local config and download section are always visible now (local-only)
  if (localConfig) localConfig.style.display = "";
  if (downloadSection) downloadSection.style.display = "";

  if (descEl) {
    descEl.setAttribute("data-l10n-id", "pref-embedding-local-desc");
  }

  // Download status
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
   
}

/** Sync Embedding Configuration UI to current prefs (for modal open). */
export function syncEmbeddingConfigUI(doc: Document) {
  void refreshEmbeddingStatus(doc);
}

/** Initialize Embedding Configuration in the modal tab. */
export function initEmbeddingConfigUI(doc: Document) {
  const localModelMenulist = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
  const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);
  const messageEl = doc.getElementById(`${PREFIX}-embedding-message`);

  if (!localModelMenulist) return;

  // Migration: reset embedding.mode to "local" if it's a legacy value
  const currentMode = getPrefDynamic("embedding.mode") as string;
  if (currentMode && currentMode !== "local") {
    setPrefDynamic("embedding.mode", "local");
  }

  // Set initial value from prefs
  localModelMenulist.value = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";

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

  // Download button
  downloadBtn?.addEventListener("click", async () => {
    if (statusEl) {
      statusEl.textContent = getString("pref-embedding-local-status-downloading");
      statusEl.className = "connection-status";
    }
    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const modelName = localModelMenulist?.value || "Xenova/all-MiniLM-L6-v2";
      const result = await downloadMgr.downloadModel(modelName, (progress: DownloadProgress) => {
        if (!statusEl || !progress.file) return;
        if (progress.message === "mirror-failed") {
          statusEl.textContent = getString("pref-embedding-local-mirror-failed", {
            args: { mirror: progress.mirror || "" },
          });
        } else {
          const mirror = progress.mirror ? ` [${progress.mirror}]` : "";
          if (progress.totalBytes > 0 && progress.percent > 0) {
            statusEl.textContent = `${progress.file}${mirror} ${progress.percent}%`;
          } else if (progress.downloadedBytes > 0) {
            const mb = (progress.downloadedBytes / 1_000_000).toFixed(1);
            statusEl.textContent = `${progress.file}${mirror} ${mb}MB`;
          } else {
            statusEl.textContent = `${progress.file}${mirror} ${getString("pref-embedding-local-connecting")}`;
          }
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
