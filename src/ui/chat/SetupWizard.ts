/**
 * SetupWizard — shows a first-time configuration card in the chat area
 * Extracted from ChatWindow.showSetupWizard() and maybeShowSetupWizard().
 */

import ConfigManager from "../../utils/config/ConfigManager";
import AIProviderRegistry from "../../core/ai/AIProviderRegistry";
import toastManager from "../../ui/notification/ToastManager";
import { getString } from "../../utils/locale";

export class SetupWizard {
  constructor(private cw: any) {}

  maybeShow(): void {
    const modelForChat = ConfigManager.getModelForFeature("chat");
    if (!modelForChat) {
      this.show();
    }
  }

  show(): void {
    const cw = this.cw;
    const doc = cw.iframeDoc;
    if (!doc || !cw.messagesContainer) return;

    const existing = doc.getElementById("setup-wizard-card");
    if (existing) existing.remove();

    const card = doc.createElement("div");
    card.className = "setup-wizard";
    card.id = "setup-wizard-card";

    // Header
    const header = doc.createElement("div");
    header.className = "setup-wizard-header";
    header.textContent = getString("setup-wizard-header");
    card.appendChild(header);

    // Description
    const desc = doc.createElement("div");
    desc.className = "setup-wizard-desc";
    desc.textContent = getString("setup-wizard-desc");
    card.appendChild(desc);

    // Provider list
    const providers = ConfigManager.getAllProviders()
      .filter((p: any) => !p.authMode || p.authMode === "api_key")
      .slice(0, 8);

    const providerList = doc.createElement("div");
    providerList.className = "setup-wizard-providers";

    let selectedProviderId = providers[0]?.id || "";

    for (const provider of providers) {
      const item = doc.createElement("div");
      item.className = `setup-wizard-provider${provider.id === selectedProviderId ? " selected" : ""}`;
      item.dataset.providerId = provider.id;
      item.textContent = provider.name;
      item.addEventListener("click", () => {
        for (const el of providerList.querySelectorAll(".setup-wizard-provider")) {
          el.classList.remove("selected");
        }
        item.classList.add("selected");
        selectedProviderId = provider.id;
        if (keyInput) {
          keyInput.placeholder = getString("setup-wizard-enter-key", { args: { provider: provider.name } });
        }
      });
      providerList.appendChild(item);
    }
    card.appendChild(providerList);

    // API Key input
    const keyInput = doc.createElement("input");
    keyInput.type = "password";
    keyInput.className = "setup-wizard-input";
    keyInput.placeholder = getString("setup-wizard-enter-key", { args: { provider: providers[0]?.name || "provider" } });
    card.appendChild(keyInput);

    // Model selector
    const modelRow = doc.createElement("div");
    modelRow.className = "setup-wizard-model-row";
    const modelLabel = doc.createElement("span");
    modelLabel.className = "setup-wizard-model-label";
    modelLabel.textContent = getString("setup-wizard-model");
    const modelSelect = doc.createElement("select");
    modelSelect.className = "setup-wizard-select";
    const populateModels = (providerId: string) => {
      const models = ConfigManager.getModelsByProvider(providerId);
      modelSelect.textContent = "";
      for (const model of models) {
        const opt = doc.createElement("option");
        opt.value = model.id;
        opt.textContent = model.name;
        modelSelect.appendChild(opt);
      }
    };
    populateModels(selectedProviderId);
    modelRow.appendChild(modelLabel);
    modelRow.appendChild(modelSelect);
    card.appendChild(modelRow);

    // Status message
    const statusEl = doc.createElement("div");
    statusEl.className = "setup-wizard-status";
    card.appendChild(statusEl);

    // Action buttons
    const actions = doc.createElement("div");
    actions.className = "setup-wizard-actions";

    const testBtn = doc.createElement("div");
    testBtn.setAttribute("role", "button");
    testBtn.setAttribute("tabindex", "0");
    testBtn.className = "setup-wizard-btn setup-wizard-btn-test";
    testBtn.textContent = getString("setup-wizard-test");

    const saveBtn = doc.createElement("div");
    saveBtn.setAttribute("role", "button");
    saveBtn.setAttribute("tabindex", "0");
    saveBtn.className = "setup-wizard-btn setup-wizard-btn-save";
    saveBtn.textContent = getString("setup-wizard-save");

    const dismissBtn = doc.createElement("div");
    dismissBtn.setAttribute("role", "button");
    dismissBtn.setAttribute("tabindex", "0");
    dismissBtn.className = "setup-wizard-btn setup-wizard-btn-dismiss";
    dismissBtn.textContent = getString("setup-wizard-skip");

    const origProviderClick = (el: HTMLElement) => {
      el.addEventListener("click", () => {
        populateModels(el.dataset.providerId || "");
      });
    };
    for (const el of providerList.querySelectorAll(".setup-wizard-provider")) {
      origProviderClick(el as HTMLElement);
    }

    let isTesting = false;
    testBtn.addEventListener("click", async () => {
      if (isTesting) return;
      const apiKey = keyInput.value.trim();
      if (!apiKey) {
        statusEl.textContent = getString("setup-wizard-no-key");
        statusEl.className = "setup-wizard-status status-error";
        return;
      }
      isTesting = true;
      testBtn.style.opacity = "0.5";
      testBtn.style.pointerEvents = "none";
      statusEl.textContent = getString("setup-wizard-testing");
      statusEl.className = "setup-wizard-status status-loading";
      try {
        const provider = ConfigManager.getProvider(selectedProviderId);
        if (!provider) {
          statusEl.textContent = getString("setup-wizard-provider-not-found");
          statusEl.className = "setup-wizard-status status-error";
          return;
        }
        const origKey = provider.apiKey;
        provider.apiKey = apiKey;
        AIProviderRegistry.invalidateAll();
        try {
          const testProvider = AIProviderRegistry.getProviderForFeature("chat");
          if (testProvider) {
            await testProvider.execute({ messages: [{ role: "user", content: "Hi" }] });
            statusEl.textContent = getString("setup-wizard-test-success");
            statusEl.className = "setup-wizard-status status-success";
          } else {
            statusEl.textContent = getString("setup-wizard-no-model");
            statusEl.className = "setup-wizard-status status-error";
          }
        } finally {
          provider.apiKey = origKey;
          AIProviderRegistry.invalidateAll();
        }
      } catch (e: any) {
        statusEl.textContent = getString("setup-wizard-test-failed", { args: { error: (e?.message || String(e)).slice(0, 80) } });
        statusEl.className = "setup-wizard-status status-error";
      } finally {
        isTesting = false;
        testBtn.style.opacity = "";
        testBtn.style.pointerEvents = "";
      }
    });

    saveBtn.addEventListener("click", () => {
      const apiKey = keyInput.value.trim();
      if (!apiKey) {
        statusEl.textContent = getString("setup-wizard-no-key");
        statusEl.className = "setup-wizard-status status-error";
        return;
      }
      const provider = ConfigManager.getProvider(selectedProviderId);
      if (provider) {
        provider.apiKey = apiKey;
        ConfigManager.updateProvider(provider);
      }
      const modelId = modelSelect.value;
      if (modelId) {
        ConfigManager.setModelForFeature("chat", modelId);
        ConfigManager.setModelForFeature("agent", modelId);
      }
      AIProviderRegistry.invalidateAll();
      card.remove();
      cw.updateStatusBar();
      toastManager.success(getString("setup-wizard-configured"));
    });

    dismissBtn.addEventListener("click", () => {
      card.remove();
    });

    actions.appendChild(testBtn);
    actions.appendChild(saveBtn);
    actions.appendChild(dismissBtn);
    card.appendChild(actions);

    cw.messagesContainer.appendChild(card);
    cw.scrollToBottom();
  }
}
