import { logError, showConnectionResultGeneric, NULL_WIN } from "./prefUtils";
import { ALL_FEATURES } from "./prefProviderConstants";
import { providerModelState } from "./prefProviderState";
import { getProviderAuthMode, handleCopilotLogin, handleCopilotLogout, handleCodexLogin, handleCodexLogout, updateAuthSectionVisibility } from "./prefProviderAuth";
import { testProviderConnection } from "./prefProviderConnection";
import { populateProviderDropdown, populatePresetProviderSelect } from "./prefProviderDropdown";
import { openFeatureConfigModal, closeFeatureConfigModal, handleFeatureConfigSave, handleFeatureCheckboxChange } from "./prefProviderFeatureConfig";
import { renderUnifiedModelList } from "./prefProviderList";
import { showModelDetail, handleProviderEditToggle, handlePresetProviderQuickAdd, loadProviderFields, populateRecommendedModels } from "./prefProviderDetail";
import { handleModelConfirm, handleModelCancel, handleProviderEditSave } from "./prefProviderCrud";
import { bindProviderFieldSave, bindProviderAdapterSave, bindModelFieldSave } from "./prefProviderFieldSave";

// ==================== Init ====================

export function initProviderModelUI(doc: Document) {
  try { renderUnifiedModelList(doc); } catch (e) { logError("renderUnifiedModelList", e); }
  try { populatePresetProviderSelect(doc); } catch (e) { logError("populatePresetProviderSelect", e); }
  bindUnifiedEvents(doc);
}

// ==================== Unified Event Binding ====================

function bindUnifiedEvents(doc: Document) {
  // Model list selection (bind once)
  const modelList = doc.getElementById("leadero-model-list") as any;
  if (modelList) {
    modelList.addEventListener("select", () => {
      if (providerModelState.modelFormIsNew) {
        providerModelState.modelFormIsNew = false;
        providerModelState.providerFormIsNew = false;
        const cancelBtn = doc.getElementById("leadero-model-cancel-btn") as HTMLElement | null;
        if (cancelBtn) cancelBtn.style.display = "none";
      }
      const selected = modelList.selectedItem;
      if (selected) {
        providerModelState.currentSelectedModelId = selected.getAttribute("value");
        showModelDetail(doc, providerModelState.currentSelectedModelId!);
      }
    });
  }

  // Model add button
  doc.getElementById("leadero-model-add-btn")?.addEventListener("click", () => {
    // Deselect any selected model
    if (modelList) modelList.clearSelection();
    showModelDetail(doc);
  });

  // Model confirm button
  doc.getElementById("leadero-model-confirm-btn")?.addEventListener("click", async () => {
    try { await handleModelConfirm(doc); } catch (e) {
      Services.prompt.alert(NULL_WIN, "Leadero", (e as Error).message || String(e));
    }
  });

  // Model cancel button
  doc.getElementById("leadero-model-cancel-btn")?.addEventListener("click", () => {
    handleModelCancel(doc);
  });

  // Provider add button (now opens preset quick add + model form)
  doc.getElementById("leadero-provider-add-btn")?.addEventListener("click", () => {
    // Deselect model, open new model form
    if (modelList) modelList.clearSelection();
    showModelDetail(doc);
  });

  // Preset provider quick add
  const presetSelect = doc.getElementById("leadero-preset-provider-select") as any;
  if (presetSelect) {
    presetSelect.addEventListener("command", () => {
      handlePresetProviderQuickAdd(doc);
    });
  }

  // Modal close button
  doc.getElementById("leadero-modal-close")?.addEventListener("click", () => {
    handleModelCancel(doc);
  });

  // Modal backdrop click (close on click outside dialog)
  const backdrop = doc.getElementById("leadero-modal-backdrop");
  if (backdrop) {
    backdrop.addEventListener("click", () => {
      handleModelCancel(doc);
    });
  }

  // ESC key to close modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const detail = doc.getElementById("leadero-model-detail") as HTMLElement | null;
      if (detail && detail.style.display !== "none") {
        handleModelCancel(doc);
        e.preventDefault();
      }
    }
  });

  // Provider edit toggle
  doc.getElementById("leadero-provider-edit-btn")?.addEventListener("click", () => {
    handleProviderEditToggle(doc);
  });

  // Provider test button
  doc.getElementById("leadero-provider-test-btn")?.addEventListener("click", async () => {
    try {
      await testProviderConnection(doc);
    } catch (error: any) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
        `Error: ${error?.message || String(error)}`);
    }
  });

  // Provider save button (inside edit panel)
  doc.getElementById("leadero-provider-confirm-btn")?.addEventListener("click", async () => {
    await handleProviderEditSave(doc);
  });

  // Provider cancel button (inside edit panel)
  doc.getElementById("leadero-provider-cancel-btn")?.addEventListener("click", () => {
    const editPanel = doc.getElementById("leadero-provider-edit-form") as HTMLElement | null;
    if (editPanel) editPanel.style.display = "none";
    providerModelState.providerFormIsNew = false;
  });

  // Auth buttons
  doc.getElementById("leadero-auth-login-btn")?.addEventListener("click", async () => {
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    const authMode = getProviderAuthMode(providerId);
    if (authMode === "codex_auth") {
      await handleCodexLogin(doc);
    } else {
      await handleCopilotLogin(doc);
    }
  });
  doc.getElementById("leadero-auth-logout-btn")?.addEventListener("click", () => {
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    const authMode = getProviderAuthMode(providerId);
    if (authMode === "codex_auth") {
      handleCodexLogout(doc);
    } else {
      handleCopilotLogout(doc);
    }
  });

  // Feature checkboxes
  for (const feature of ALL_FEATURES) {
    const checkbox = doc.getElementById(`leadero-feature-${feature}`) as any;
    if (checkbox) {
      checkbox.addEventListener("change", () => {
        handleFeatureCheckboxChange(doc, feature, checkbox.checked, providerModelState.currentSelectedModelId, renderUnifiedModelList);
      });
    }
  }

  // Provider field real-time save (inside edit panel)
  bindProviderFieldSave(doc, "leadero-provider-name", "name");
  bindProviderFieldSave(doc, "leadero-provider-baseurl", "baseUrl");
  bindProviderFieldSave(doc, "leadero-provider-apikey", "apiKey");
  bindProviderAdapterSave(doc);

  // Edit model: real-time save on input events
  bindModelFieldSave(doc);

  // Adapter change: re-populate provider dropdown (only in new-model mode)
  const adapterSelect = doc.getElementById("leadero-provider-adapter") as any;
  if (adapterSelect) {
    adapterSelect.addEventListener("command", () => {
      if (!providerModelState.modelFormIsNew) return; // In edit mode, adapter save is handled by bindProviderAdapterSave

      const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
      if (modelProviderSelect) {
        populateProviderDropdown(doc, modelProviderSelect);
        modelProviderSelect.value = "";
      }
      // Clear base URL + API key
      const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
      const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
      const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;
      if (baseUrlInput) { baseUrlInput.value = ""; baseUrlInput.readOnly = false; baseUrlInput.style.opacity = ""; baseUrlInput.style.cursor = ""; }
      if (apiKeyInput) apiKeyInput.value = "";
      if (lockEl) { lockEl.textContent = ""; lockEl.style.display = "none"; }
    });
  }

  // Provider change in model form: auto-fill base URL, lock/unlock, update auth
  const modelProviderSelect = doc.getElementById("leadero-model-provider") as any;
  if (modelProviderSelect) {
    modelProviderSelect.addEventListener("command", () => {
      const providerId = modelProviderSelect.value;
      if (!providerId) return;

      if (providerId === "__custom__") {
        // Custom mode: unlock base URL, clear fields
        const baseUrlInput = doc.getElementById("leadero-provider-baseurl") as HTMLInputElement;
        const apiKeyInput = doc.getElementById("leadero-provider-apikey") as HTMLInputElement;
        const lockEl = doc.getElementById("leadero-baseurl-lock") as HTMLElement | null;
        if (baseUrlInput) { baseUrlInput.value = ""; baseUrlInput.readOnly = false; baseUrlInput.style.opacity = ""; baseUrlInput.style.cursor = ""; }
        if (apiKeyInput) apiKeyInput.value = "";
        if (lockEl) { lockEl.textContent = ""; lockEl.style.display = "none"; }
        updateAuthSectionVisibility(doc, "api_key");
        // Clear recommended models for custom
        populateRecommendedModels(doc, "");
      } else {
        loadProviderFields(doc, providerId);
      }
    });
  }

  // Feature config modal
  doc.getElementById("leadero-feature-config-btn")?.addEventListener("click", () => {
    openFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-close")?.addEventListener("click", () => {
    closeFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-backdrop")?.addEventListener("click", () => {
    closeFeatureConfigModal(doc);
  });
  doc.getElementById("leadero-feature-config-save")?.addEventListener("click", () => {
    handleFeatureConfigSave(doc, renderUnifiedModelList);
  });

  // ESC key to close feature config modal
  doc.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      const modal = doc.getElementById("leadero-feature-config-modal") as HTMLElement | null;
      if (modal && modal.style.display !== "none") {
        closeFeatureConfigModal(doc);
        e.preventDefault();
      }
    }
  });
}
