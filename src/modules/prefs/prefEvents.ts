import { getString } from "../../utils/locale";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import SkillManager from "../../core/skill/SkillManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import shortcutManager from "../../ui/shortcuts/ShortcutManager";
import { PREFIX, safeJsonParse, showConnectionResultGeneric, clearTestStatus, reapplyListFilter, showFeedback, NULL_WIN } from "./prefUtils";
import { updateSkillsList } from "./prefSkills";
import { updatePromptsList, showPromptDetail, switchToPromptEdit, handlePromptAdd, handlePromptSave, handlePromptCancel, hidePromptModal, isPromptModalOpen } from "./prefPrompts";
import { updateShortcutsUI } from "./prefShortcuts";

// ==================== Event Binding ====================

/** Bind a password/text input to a dynamic pref, setting value on load and syncing on input. */
function bindApiKeyField(doc: Document, elementId: string, prefKey: string) {
  const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
  if (!input) return;
  input.value = (getPrefDynamic(prefKey) as string) || "";
  input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
}

/** Bind a XUL menulist to a pref, setting value on load and syncing on command event. */
function bindMenulist(doc: Document, elementId: string, prefKey: string, defaultValue: string) {
  const el = doc.getElementById(`${PREFIX}-${elementId}`) as any;
  if (!el) return;
  el.value = (getPref(prefKey as any) as string) || defaultValue;
  el.addEventListener("command", () => setPref(prefKey as any, el.value));
}

export function bindPrefEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // ESC key to close prompt modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      if (isPromptModalOpen(doc)) {
        hidePromptModal(doc);
        e.preventDefault();
      }
    }
  });
}

export function bindButtonEvents() {
  const doc = addon.data.prefs?.window.document;
  if (!doc) return;

  // Skills: Browse directory button
  const browseDirBtn = doc.getElementById(`${PREFIX}-skills-browse-dir`);

  // ── UI: Globe animation toggle ──
  {
    const globeCheckbox = doc.getElementById('leadero-ui-globe-animated') as HTMLInputElement | null;
    if (globeCheckbox) {
      globeCheckbox.checked = getPref('ui.globeAnimated') ?? true;
      globeCheckbox.addEventListener('change', () => setPref('ui.globeAnimated', globeCheckbox.checked));
    }
  }
  browseDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-skills-dir"));
      if (!dirPath) return;

      const dirInput = doc.getElementById(`${PREFIX}-skills-custom-dir`) as HTMLInputElement | null;
      if (dirInput) {
        dirInput.value = dirPath as string;
        setPref("skills.customDir", dirPath as string);
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-browse-dir-failed"));
    }
  });

  // API Keys
  bindApiKeyField(doc, "search-web-serpapi", "search.web.serpapi.apiKey");
  bindApiKeyField(doc, "search-web-serper", "search.web.serper.apiKey");
  bindApiKeyField(doc, "search-web-brave", "search.web.brave.apiKey");
  bindApiKeyField(doc, "search-web-tavily", "search.web.tavily.apiKey");
  bindApiKeyField(doc, "search-web-google", "search.web.google.apiKey");
  bindApiKeyField(doc, "search-web-google-cx", "search.web.google.cx");
  bindApiKeyField(doc, "search-web-perplexity", "search.web.perplexity.apiKey");
  bindApiKeyField(doc, "search-web-exa", "search.web.exa.apiKey");
  bindApiKeyField(doc, "search-web-bing", "search.web.bing.apiKey");
  bindApiKeyField(doc, "search-web-searxng", "search.web.searxng.instanceUrl");
  bindApiKeyField(doc, "apis-core-apiKey", "apis.core.apiKey");
  bindApiKeyField(doc, "apis-semanticscholar-apiKey", "apis.semanticScholar.apiKey");
  bindApiKeyField(doc, "apis-openalex-apiKey", "apis.openalex.apiKey");
  bindApiKeyField(doc, "apis-dimensions-apiKey", "apis.dimensions.apiKey");
  bindApiKeyField(doc, "apis-pubmed-apiKey", "apis.pubmed.apiKey");
  bindApiKeyField(doc, "apis-github-token", "apis.github.token");

  // ── TDM API Keys (clear PDF cache on change — cached headers may contain old key) ──
  {
    const clearPdfCache = () => { import("../../core/metadata/PDFCache").then(m => m.default?.clear?.()); };
    const bindTdmKey = (doc: Document, elementId: string, prefKey: string) => {
      const input = doc.getElementById(`${PREFIX}-${elementId}`) as HTMLInputElement | null;
      if (!input) return;
      input.value = (getPrefDynamic(prefKey) as string) || "";
      input.addEventListener("input", () => setPrefDynamic(prefKey, input.value));
      input.addEventListener("change", clearPdfCache);
    };
    bindTdmKey(doc, "apis-elsevier-apiKey", "apis.elsevier.apiKey");
    bindTdmKey(doc, "apis-wiley-tdmToken", "apis.wiley.tdmToken");
  }

  // ── PDF Finder Custom Sources ──
  {
    const customSources = doc.getElementById(`${PREFIX}-pdffinder-custom-sources`) as HTMLTextAreaElement | null;
    if (customSources) {
      customSources.value = (getPrefDynamic("pdfFinder.customSources") as string) || "";
      customSources.addEventListener("input", () => setPrefDynamic("pdfFinder.customSources", customSources.value));
    }
  }

  // ── Discovery Blacklist (domains + journals) ──
  {
    const domainsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-domains`) as HTMLTextAreaElement | null;
    const journalsEl = doc.getElementById(`${PREFIX}-discovery-blacklist-journals`) as HTMLTextAreaElement | null;

    function loadBlacklist() {
      const raw = getPref("discovery.blacklist") as string;
      let domains: string[] = [];
      let journals: string[] = [];
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          domains = parsed.domains || [];
          journals = parsed.journals || [];
        } catch { /* ignore corrupt data */ }
      }
      if (domainsEl) domainsEl.value = domains.join("\n");
      if (journalsEl) journalsEl.value = journals.join("\n");
    }

    function saveBlacklist() {
      const domains = (domainsEl?.value || "").split("\n").map(s => s.trim()).filter(Boolean);
      const journals = (journalsEl?.value || "").split("\n").map(s => s.trim()).filter(Boolean);
      setPref("discovery.blacklist", JSON.stringify({ domains, journals }));
    }

    loadBlacklist();
    domainsEl?.addEventListener("input", saveBlacklist);
    journalsEl?.addEventListener("input", saveBlacklist);
  }

  // ── MinerU PDF Parser ──
  {
    const mineruEnabled = doc.getElementById(`${PREFIX}-mineru-enabled`) as HTMLInputElement | null;
    if (mineruEnabled) {
      mineruEnabled.checked = (getPref("pdfParser.mineru.enabled") as boolean) ?? false;
      mineruEnabled.addEventListener("change", () => setPref("pdfParser.mineru.enabled", mineruEnabled.checked));
    }

    const mineruUrl = doc.getElementById(`${PREFIX}-mineru-server-url`) as HTMLInputElement | null;
    if (mineruUrl) {
      mineruUrl.value = (getPref("pdfParser.mineru.serverUrl") as string) || "http://127.0.0.1:8000";
      mineruUrl.addEventListener("input", () => setPref("pdfParser.mineru.serverUrl", mineruUrl.value));
    }

    bindApiKeyField(doc, "mineru-api-key", "pdfParser.mineru.apiKey");

    bindMenulist(doc, "mineru-backend", "pdfParser.mineru.backend", "hybrid-auto-engine");
    bindMenulist(doc, "mineru-parse-method", "pdfParser.mineru.parseMethod", "auto");

    const mineruFormula = doc.getElementById(`${PREFIX}-mineru-formula`) as HTMLInputElement | null;
    if (mineruFormula) {
      mineruFormula.checked = (getPref("pdfParser.mineru.formulaEnable") as boolean) ?? false;
      mineruFormula.addEventListener("change", () => setPref("pdfParser.mineru.formulaEnable", mineruFormula.checked));
    }

    const mineruTable = doc.getElementById(`${PREFIX}-mineru-table`) as HTMLInputElement | null;
    if (mineruTable) {
      mineruTable.checked = (getPref("pdfParser.mineru.tableEnable") as boolean) ?? false;
      mineruTable.addEventListener("change", () => setPref("pdfParser.mineru.tableEnable", mineruTable.checked));
    }

    const mineruImages = doc.getElementById(`${PREFIX}-mineru-images`) as HTMLInputElement | null;
    if (mineruImages) {
      mineruImages.checked = (getPref("pdfParser.mineru.returnImages") as boolean) ?? false;
      mineruImages.addEventListener("change", () => setPref("pdfParser.mineru.returnImages", mineruImages.checked));
    }

    const mineruTimeout = doc.getElementById(`${PREFIX}-mineru-timeout`) as HTMLInputElement | null;
    if (mineruTimeout) {
      mineruTimeout.value = String((getPref("pdfParser.mineru.timeout") as number) || 300);
      mineruTimeout.addEventListener("input", () => setPref("pdfParser.mineru.timeout", Number(mineruTimeout.value) || 300));
    }

    // MinerU: Test connection
    const testBtn = doc.getElementById(`${PREFIX}-mineru-test-btn`);
    testBtn?.addEventListener("click", async () => {
      const url = mineruUrl?.value?.trim() || "";
      if (!url) {
        showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, getString("pref-mineru-url-required"));
        return;
      }

      clearTestStatus(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`);
      try {
        const { checkHealth } = await import("../../core/pdf/MinerUClient");
        const result = await checkHealth(url);
        if (result.healthy) {
          const ver = result.version ? ` (v${result.version})` : "";
          showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, true, getString("pref-mineru-connected", { args: { version: ver } }));
        } else {
          showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, result.error || getString("pref-mineru-unhealthy"));
        }
      } catch (e: any) {
        showConnectionResultGeneric(doc, `${PREFIX}-mineru-test-status`, `${PREFIX}-mineru-test-message`, false, (e as Error).message || getString("pref-mineru-connect-failed"));
      }
    });
  }

  // ── Embedding: mode + local model dropdowns ──
  const isServerMode = (mode: string) =>
    mode === "ollama" || mode === "vllm" || mode === "llamacpp";

  const updateEmbeddingServerConfigVisibility = (doc: Document, mode: string) => {
    const configDiv = doc.getElementById(`${PREFIX}-embedding-server-config`);
    if (configDiv) {
      (configDiv as any).style.display = isServerMode(mode) ? "" : "none";
    }
    // Server modes don't need the download/delete buttons (no model files)
    if (isServerMode(mode)) {
      const dlBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
      const delBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
      if (dlBtn) (dlBtn as any).hidden = true;
      if (delBtn) (delBtn as any).hidden = true;
    }
  };

  {
    const modeEl = doc.getElementById(`${PREFIX}-embedding-mode`) as any;
    if (modeEl) {
      modeEl.value = (getPrefDynamic("embedding.mode") as string) || "api";
      updateEmbeddingServerConfigVisibility(doc, modeEl.value);
      let prevMode = modeEl.value;
      modeEl.addEventListener("command", () => {
        void (async () => {
          const newMode = modeEl.value;
          if (newMode === prevMode) return;

          // Snapshot the OLD model name BEFORE any pref change. If this
          // fails we CANNOT proceed — switching without knowing the old
          // model would orphan stale chunks (the very bug P0-3 fixes).
          let oldModel: string;
          try {
            const { default: EmbeddingsManager } = await import("../../core/ai/EmbeddingsManager");
            oldModel = EmbeddingsManager.getModelInfo().name;
          } catch (e) {
            // Revert UI to match the (unchanged) pref and tell the user.
            modeEl.value = prevMode;
            Zotero.debug(`[Leadero] mode-switch: getModelInfo failed: ${e}`);
            Services.prompt.alert(
              NULL_WIN,
              getString("pref-embedding-local-reindex-title"),
              `Failed to read current embedding model. Mode not changed. (${e})`,
            );
            return;
          }

          // Clean up PDF chunks for the OLD model BEFORE flipping the pref.
          // Failure here MUST block the switch — otherwise dimension-mismatched
          // chunks silently break searchFullText on the next query.
          try {
            const { default: PdfChunkStore } = await import("../../core/search/PdfChunkStore");
            // Defensive: initialize() is idempotent. hooks.ts should have
            // run it at startup, but if that failed we must not operate on
            // a possibly-missing schema.
            await PdfChunkStore.initialize();
            await PdfChunkStore.deleteChunksByModel(oldModel);
          } catch (e) {
            modeEl.value = prevMode; // revert UI
            Zotero.debug(`[Leadero] mode-switch chunk cleanup failed: ${e}`);
            Services.prompt.alert(
              NULL_WIN,
              getString("pref-embedding-local-reindex-title"),
              `Failed to clean up chunks for the previous model. Mode not changed — restart Zotero and try again. (${e})`,
            );
            return;
          }

          // Cleanup succeeded — now safe to commit the pref change.
          setPrefDynamic("embedding.mode", newMode);

          // Release the local ONNX pipeline when switching AWAY from local
          // mode (frees hundreds of MB of model + ONNX runtime memory).
          // Covers local → api and local → any server mode (ollama/vllm/llamacpp).
          if (prevMode === "local" && newMode !== "local") {
            try {
              const m = await import("../../core/embedding/LocalEmbeddingProvider");
              m.default.dispose?.();
            } catch { /* best-effort; mode was already committed */ }
          }

          updateEmbeddingServerConfigVisibility(doc, newMode);
          // Refresh Feature Assignment embedding row state (disable when not api)
          try {
            const { populateFeatureConfigGrid } = require("./prefProviderFeatureConfig");
            populateFeatureConfigGrid(doc);
          } catch { /* non-critical */ }
          prevMode = newMode;

          // Inform user about re-index requirement. Old chunks for the
          // previous model have been removed; user must rebuild for the new model.
          Services.prompt.alert(
            NULL_WIN,
            getString("pref-embedding-local-reindex-title"),
            getString("pref-embedding-local-reindex-msg"),
          );
        })().catch((e) => {
          Zotero.debug(`[Leadero] embedding mode switch error: ${e}`);
        });
      });
    }

    const modelEl = doc.getElementById(`${PREFIX}-embedding-local-model`) as any;
    if (modelEl) {
      modelEl.value = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
      modelEl.addEventListener("command", () => {
        setPrefDynamic("embedding.local.model", modelEl.value);
      });
    }

    // Server config inputs (URL / model / apiKey) - reused bindApiKeyField helper
    bindApiKeyField(doc, "embedding-server-url", "embedding.server.baseUrl");
    bindApiKeyField(doc, "embedding-server-model", "embedding.server.model");
    bindApiKeyField(doc, "embedding-server-apikey", "embedding.server.apiKey");
  }

  // ── Embedding: download status refresh helper ──
  const refreshEmbeddingStatus = async () => {
    const model = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
    const downloadBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
    const deleteBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
    const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);

    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const downloaded = await downloadMgr.isModelDownloaded(model);
      if (downloaded) {
        if (statusEl) statusEl.textContent = getString("pref-embedding-local-status-ready");
        if (downloadBtn) (downloadBtn as any).hidden = true;
        if (deleteBtn) (deleteBtn as any).hidden = false;
      } else {
        if (statusEl) statusEl.textContent = getString("pref-embedding-local-status-missing");
        if (downloadBtn) (downloadBtn as any).hidden = false;
        if (deleteBtn) (deleteBtn as any).hidden = true;
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = (e as Error).message || "status check failed";
    }
  };

  // ── Embedding: download button ──
  const downloadEmbeddingBtn = doc.getElementById(`${PREFIX}-embedding-download-btn`);
  downloadEmbeddingBtn?.addEventListener("click", async () => {
    const model = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
    const statusEl = doc.getElementById(`${PREFIX}-embedding-status`);

    if (statusEl) statusEl.textContent = getString("pref-embedding-local-status-downloading");

    // Zotero.HTTP.request does not expose streaming progress, so the
    // onProgress callback only fires at start (0%) and end (100%). For a
    // ~22MB model on slow connections that means 30s+ of a static "0%"
    // label which looks like a hang. Tick a wall-clock elapsed counter
    // every second so the user sees the download is alive.
    const startTime = Date.now();
    let lastFile = "";
    let lastMirror = "";
    const elapsedTimer = setInterval(() => {
      if (!statusEl) return;
      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      const filePart = lastFile ? ` ${lastFile}` : "";
      const mirrorPart = lastMirror ? `${lastMirror}` : "";
      statusEl.textContent = `${mirrorPart}${filePart} — ${elapsed}s`.trim();
    }, 1000);

    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      const result = await downloadMgr.downloadModel(model, (progress) => {
        if (!progress.completed) {
          lastFile = progress.file;
          lastMirror = progress.mirror ?? "";
        }
      });

      if (result.success) {
        showConnectionResultGeneric(doc, `${PREFIX}-embedding-status`, `${PREFIX}-embedding-message`, true, getString("pref-embedding-local-success"));
        await refreshEmbeddingStatus();
      } else {
        showConnectionResultGeneric(doc, `${PREFIX}-embedding-status`, `${PREFIX}-embedding-message`, false, result.error || getString("pref-embedding-local-failed"));
      }
    } catch (e: any) {
      showConnectionResultGeneric(doc, `${PREFIX}-embedding-status`, `${PREFIX}-embedding-message`, false, (e as Error).message || getString("pref-embedding-local-failed"));
    } finally {
      clearInterval(elapsedTimer);
    }
  });

  // ── Embedding: delete button ──
  const deleteEmbeddingBtn = doc.getElementById(`${PREFIX}-embedding-delete-btn`);
  deleteEmbeddingBtn?.addEventListener("click", async () => {
    const confirmed = Services.prompt.confirm(NULL_WIN, "Leadero", getString("pref-embedding-local-delete-confirm"));
    if (!confirmed) return;

    const model = (getPrefDynamic("embedding.local.model") as string) || "Xenova/all-MiniLM-L6-v2";
    try {
      const { default: downloadMgr } = await import("../../core/embedding/ModelDownloadManager");
      await downloadMgr.deleteModel(model);
      await refreshEmbeddingStatus();
      showConnectionResultGeneric(doc, `${PREFIX}-embedding-status`, `${PREFIX}-embedding-message`, true,
        getString("pref-embedding-local-delete-success"));
    } catch (e: any) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || "delete failed");
    }
  });

  // Initial status check (fire-and-forget; refreshEmbeddingStatus catches its own errors)
  refreshEmbeddingStatus();

  // Skills: Enable all
  const enableAllBtn = doc.getElementById(`${PREFIX}-skills-enable-all`);
  enableAllBtn?.addEventListener("click", () => {
    setPref("skills.disabled", "[]");
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-enabled-all"), false);
  });

  // Skills: Disable all
  const disableAllBtn = doc.getElementById(`${PREFIX}-skills-disable-all`);
  disableAllBtn?.addEventListener("click", () => {
    const allSkills = SkillManager.listSkills();
    setPref("skills.disabled", JSON.stringify(allSkills.map(s => s.id)));
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-disabled-all"), false);
  });

  // Skills: Import
  const importSkillBtn = doc.getElementById(`${PREFIX}-skills-import`);
  importSkillBtn?.addEventListener("click", async () => {
    try {
      const { openFile } = await import("../../utils/filePicker");
      const filePath = await openFile({
        title: getString("prefs-select-skill-file"),
        filters: [{ name: "Markdown", extensions: ["md"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string);

      const customDir = getPref("skills.customDir") as string;
      if (!customDir) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-skills-dir-required"));
        return;
      }

      try {
        const destDir = Zotero.File.pathToFile(customDir);
        if (!destDir || !destDir.isDirectory()) {
          destDir.create(Components.interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
        }
        const destFile = destDir.clone();
        const fileName = (filePath as string).split(/[/\\]/).pop() || "skill.md";
        destFile.append(fileName);
        await Zotero.File.putContentsAsync(destFile, content as string);
        await SkillManager.reload();
        updateSkillsList(doc);
        showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-imported"), false);
      } catch (e) {
        Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-skills-import-failed", { args: { error: (e as Error).message } }));
      }
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-file-picker-failed"));
    }
  });

  // Skills: Refresh
  const refreshBtn = doc.getElementById(`${PREFIX}-skills-refresh`);
  refreshBtn?.addEventListener("click", async () => {
    await SkillManager.reload();
    updateSkillsList(doc);
    reapplyListFilter(doc, `${PREFIX}-skills-list`);
    showFeedback(doc, `${PREFIX}-feedback-skills`, getString("pref-skills-refreshed"), false);
  });

  // ==================== Prompt Templates ====================

  // Prompts: Browse directory
  const browsePromptsDirBtn = doc.getElementById(`${PREFIX}-prompts-browse-dir`);
  browsePromptsDirBtn?.addEventListener("click", async () => {
    try {
      const { selectFolder } = await import("../../utils/filePicker");
      const dirPath = await selectFolder(getString("prefs-select-prompt-dir"));
      if (!dirPath) return;
      setPrefDynamic("prompts.customDir", dirPath as string);
      await promptTemplateManager.reload();
      updatePromptsList(doc);
      showFeedback(doc, `${PREFIX}-feedback-prompts`, getString("pref-prompts-dir-set"), false);
    } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || getString("pref-browse-dir-failed"));
    }
  });

  // Prompts: Refresh
  const refreshPromptsBtn = doc.getElementById(`${PREFIX}-prompts-refresh`);
  refreshPromptsBtn?.addEventListener("click", async () => {
    await promptTemplateManager.reload();
    updatePromptsList(doc);
    reapplyListFilter(doc, `${PREFIX}-prompts-list`);
    showFeedback(doc, `${PREFIX}-feedback-prompts`, getString("pref-prompts-refreshed"), false);
  });

  // Prompts: Add new template
  const addPromptBtn = doc.getElementById(`${PREFIX}-prompts-add`);
  addPromptBtn?.addEventListener("click", () => handlePromptAdd(doc));

  // Prompts: Modal close (X button)
  const promptModalClose = doc.getElementById(`${PREFIX}-prompts-modal-close`);
  promptModalClose?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Modal backdrop click
  const promptBackdrop = doc.getElementById(`${PREFIX}-prompts-backdrop`);
  promptBackdrop?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Modal save button
  const promptSaveBtn = doc.getElementById(`${PREFIX}-prompts-save-btn`);
  promptSaveBtn?.addEventListener("click", () => handlePromptSave(doc));

  // Prompts: Modal cancel button
  const promptCancelBtn = doc.getElementById(`${PREFIX}-prompts-cancel-btn`);
  promptCancelBtn?.addEventListener("click", () => handlePromptCancel(doc));

  // Prompts: Modal close button (view mode)
  const promptCloseBtn = doc.getElementById(`${PREFIX}-prompts-close-btn`);
  promptCloseBtn?.addEventListener("click", () => hidePromptModal(doc));

  // Prompts: Edit button (view mode → edit mode)
  const promptEditBtn = doc.getElementById(`${PREFIX}-prompts-edit-btn`);
  promptEditBtn?.addEventListener("click", () => switchToPromptEdit(doc));

  // Shortcuts: Reset (needs JS handler for confirm dialog)
  const resetShortcutsBtn = doc.getElementById(`${PREFIX}-shortcuts-reset`);
  resetShortcutsBtn?.addEventListener("click", () => {
    const confirmed = Services.prompt.confirm(
      NULL_WIN,
      "Leadero",
      getString("prefs-shortcuts-reset-confirm"),
    );
    if (confirmed) {
      shortcutManager.resetAllToDefaults();
      updateShortcutsUI(doc);
      showFeedback(doc, `${PREFIX}-feedback-shortcuts`, getString("pref-shortcuts-reset-done"), false);
    }
  });

  // Shortcuts: Edit (needs JS handler for prompt dialog)
  const editShortcutBtn = doc.getElementById(`${PREFIX}-shortcuts-edit`);
  editShortcutBtn?.addEventListener("click", () => {
    const shortcutsList = doc.getElementById(`${PREFIX}-shortcuts-list`) as any;
    if (shortcutsList?.selectedItem) {
      const shortcutId = shortcutsList.selectedItem.value;
      const input = { value: "" };
      const ok = Services.prompt.prompt(
        NULL_WIN,
        "Leadero",
        getString("prefs-shortcut-enter"),
        input,
        "",
        { value: false },
      );
      if (ok && input.value) {
        const success = shortcutManager.updateKey(shortcutId, input.value);
        if (success) {
          updateShortcutsUI(doc);
          showFeedback(doc, `${PREFIX}-feedback-shortcuts`, getString("pref-shortcut-updated"), false);
        } else {
          Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-shortcut-update-failed"));
        }
      }
    } else {
      Services.prompt.alert(NULL_WIN, "Leadero", getString("prefs-shortcut-select-required"));
    }
  });
}

export function bindListFilters(doc: Document) {
  doc.querySelectorAll(".pref-list-filter").forEach((input: Element) => {
    (input as HTMLInputElement).addEventListener("input", () => {
      const targetId = (input as HTMLInputElement).dataset.filterTarget;
      if (!targetId) return;
      const list = doc.getElementById(targetId);
      if (!list) return;
      const query = (input as HTMLInputElement).value.toLowerCase();
      Array.from(list.children).forEach((item) => {
        const text = item.textContent?.toLowerCase() || "";
        (item as HTMLElement).style.display = text.includes(query) ? "" : "none";
      });
    });
  });
}

// ========== Collapsible Panels ==========

function updateApiGroupCounts(doc: Document) {
  const counts: Record<string, { total: number; configured: number }> = {
    "web-search": { total: 10, configured: 0 },
    "academic": { total: 6, configured: 0 },
    "tdm": { total: 2, configured: 0 },
    "patent": { total: 7, configured: 0 },
  };

  const webSearchFields = ["search-web-serpapi", "search-web-serper", "search-web-brave", "search-web-tavily", "search-web-google", "search-web-google-cx", "search-web-perplexity", "search-web-exa", "search-web-bing", "search-web-searxng"];
  const academicFields = ["apis-core-apiKey", "apis-semanticscholar-apiKey", "apis-openalex-apiKey", "apis-dimensions-apiKey", "apis-pubmed-apiKey", "apis-github-token"];
  const tdmFields = ["apis-elsevier-apiKey", "apis-wiley-tdmToken"];
  const patentFields = ["apis-uspto-apiKey", "apis-epo-consumerKey", "apis-epo-consumerSecret", "apis-lens-token", "apis-pqai-token", "apis-jpo-apiKey", "apis-kipris-apiKey"];

  const fieldMap: Record<string, string[]> = {
    "web-search": webSearchFields,
    "academic": academicFields,
    "tdm": tdmFields,
    "patent": patentFields,
  };

  for (const [groupId, fields] of Object.entries(fieldMap)) {
    let configured = 0;
    for (const fieldId of fields) {
      const input = doc.getElementById(`${PREFIX}-${fieldId}`) as HTMLInputElement | null;
      if (input && input.value?.trim()) configured++;
    }
    counts[groupId].configured = configured;
  }

  for (const [groupId, { configured, total }] of Object.entries(counts)) {
    const badge = doc.querySelector(`[data-api-group-count="${groupId}"]`);
    if (badge) {
      badge.textContent = configured > 0
        ? getString("pref-api-group-count-configured", { args: { configured, total } })
        : getString("pref-api-group-count-total", { args: { total } });
    }
  }
}

export function initCollapsiblePanels(doc: Document) {
  const defaultCollapsed = ["search", "automation", "system"];
  const saved = getPrefDynamic("ui.collapsedCategories") as string;
  const collapsed = saved ? safeJsonParse<string[]>(saved, defaultCollapsed) : defaultCollapsed;

  // Restore collapsed state
  collapsed.forEach((name) => {
    const content = doc.querySelector(`[data-category-content="${name}"]`);
    if (content) content.classList.add("collapsed");
    const chevron = doc.querySelector(`[data-category="${name}"] .pref-category-chevron`);
    if (chevron) chevron.textContent = "\u25B6";
  });

  // Restore API key subgroup collapsed states
  try {
    const collapsedGroups = JSON.parse(getPrefDynamic("ui.collapsedApiGroups") as string || "{}");
    for (const [groupId, collapsed] of Object.entries(collapsedGroups)) {
      if (collapsed) {
        const header = doc.querySelector(`[data-api-group="${groupId}"]`);
        const content = doc.querySelector(`[data-api-group-content="${groupId}"]`);
        if (header && content) {
          content.classList.add("collapsed");
          header.classList.add("open");
        }
      }
    }
  } catch { /* ignore */ }

  // Restore section collapsed states (e.g. feature-assignment)
  try {
    const collapsedSections = JSON.parse(getPrefDynamic("ui.collapsedSections") as string || "{}");
    const sectionsNeedingDefault = doc.querySelectorAll("[data-section]");
    for (const sectionEl of sectionsNeedingDefault) {
      const sectionName = sectionEl.getAttribute("data-section")!;
      const collapsed = collapsedSections[sectionName] ?? false;
      if (collapsed) {
        const header = sectionEl.querySelector(".pref-section-toggle");
        const content = sectionEl.querySelector(".pref-section-content");
        if (header && content) {
          content.classList.add("collapsed");
          const chevron = header.querySelector(".pref-section-chevron");
          if (chevron) chevron.textContent = "\u25B6";
        }
      }
    }
  } catch { /* ignore */ }

  // Unified toggle handler: category, api-group, section
  doc.querySelectorAll("[data-action='toggle-category'], [data-action='toggle-api-group'], [data-action='toggle-section']").forEach((header: Element) => {
    const action = (header as HTMLElement).dataset.action!;

    const toggle = () => {
      if (action === "toggle-category") {
        const name = (header as HTMLElement).dataset.category!;
        const content = doc.querySelector(`[data-category-content="${name}"]`);
        const chevron = header.querySelector(".pref-category-chevron");
        if (!content) return;

        const isCollapsed = content.classList.contains("collapsed");
        if (isCollapsed) {
          content.classList.remove("collapsed");
          if (chevron) chevron.textContent = "\u25BC";
          // Re-sync menulist labels (value setter can't update label while display:none)
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        } else {
          content.classList.add("collapsed");
          if (chevron) chevron.textContent = "\u25B6";
        }

        // Persist category collapsed state
        const names: string[] = [];
        doc.querySelectorAll("[data-category-content].collapsed").forEach((el: Element) => {
          names.push((el as HTMLElement).dataset.categoryContent!);
        });
        setPrefDynamic("ui.collapsedCategories", JSON.stringify(names));
      } else if (action === "toggle-api-group") {
        const groupId = header.getAttribute("data-api-group");
        const content = doc.querySelector(`[data-api-group-content="${groupId}"]`);
        if (!content) return;
        const collapsed = content.classList.toggle("collapsed");
        header.classList.toggle("open");
        // Re-sync menulist labels when expanding (value setter can't update label while display:none)
        if (!collapsed) {
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        }
        try {
          const prefs = JSON.parse(getPrefDynamic("ui.collapsedApiGroups") as string || "{}");
          prefs[groupId!] = collapsed;
          setPrefDynamic("ui.collapsedApiGroups", JSON.stringify(prefs));
        } catch { /* ignore */ }
      } else if (action === "toggle-section") {
        const content = header.nextElementSibling;
        const chevron = header.querySelector(".pref-section-chevron");
        if (!content) return;
        const isCollapsed = content.classList.toggle("collapsed");
        if (chevron) chevron.textContent = isCollapsed ? "\u25B6" : "\u25BC";
        // Re-sync menulist labels when expanding (value setter can't update label while display:none)
        if (!isCollapsed) {
          content.querySelectorAll("menulist").forEach((ml: Element) => {
            const el = ml as any;
            const v = el.value;
            if (v !== undefined) { el.value = ""; el.value = v; }
          });
        }
        // Persist section collapsed state
        const sectionEl = header.closest("[data-section]");
        const sectionName = sectionEl?.getAttribute("data-section");
        if (sectionName) {
          try {
            const prefs = JSON.parse(getPrefDynamic("ui.collapsedSections") as string || "{}");
            prefs[sectionName] = isCollapsed;
            setPrefDynamic("ui.collapsedSections", JSON.stringify(prefs));
          } catch { /* ignore */ }
        }
      }
    };

    header.addEventListener("click", toggle);
    header.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
    });
  });

  // Patent enabled toggle
  const patentToggle = doc.getElementById(`${PREFIX}-patent-enabled`) as HTMLInputElement | null;
  if (patentToggle) {
    patentToggle.checked = (getPref("patent.enabled") as boolean) ?? false;
    patentToggle.addEventListener("change", () => {
      setPref("patent.enabled", patentToggle.checked);
      updateApiGroupCounts(doc);
    });
  }

  // Update API key group counts
  updateApiGroupCounts(doc);
}
