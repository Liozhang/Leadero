import { getString } from "../../utils/locale";
import type { AdapterType } from "../../types/provider";
import * as CopilotAuth from "../../core/auth/CopilotAuth";
import * as CodexAuth from "../../core/auth/CodexAuth";
import ConfigManager from "../../utils/config/ConfigManager";
import { showConnectionResultGeneric } from "./prefUtils";
import { providerModelState } from "./prefProviderState";
import { getProviderAuthMode } from "./prefProviderAuth";
import { renderUnifiedModelList } from "./prefProviderList";

// ==================== Connection Testing ====================

export async function testProviderConnection(doc: Document) {
  try {
    const adapter = (doc.getElementById("leadero-provider-adapter") as any)?.value || "openai";
    const baseUrl = (doc.getElementById("leadero-provider-baseurl") as HTMLInputElement)?.value?.trim();
    const apiKey = (doc.getElementById("leadero-provider-apikey") as HTMLInputElement)?.value?.trim();

    // Determine provider ID from model form dropdown
    const providerSelect = doc.getElementById("leadero-model-provider") as any;
    const providerId = providerSelect?.value;
    const authMode = getProviderAuthMode(providerId);

    if (!baseUrl) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-fields-required"));
      return;
    }

    if (authMode === "api_key" && !apiKey) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("prefs-apikey-required"));
      return;
    }

    if (apiKey && /[^\x20-\x7E]/.test(apiKey)) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
        getString("pref-apikey-non-ascii-error"));
      return;
    }

    if (authMode === "copilot_auth") {
      await testCopilotConnection(doc);
      return;
    }
    if (authMode === "codex_auth") {
      await testCodexConnection(doc);
      return;
    }

    // New provider mode: test with form values directly
    if (providerModelState.providerFormIsNew) {
      await testProviderConnectivity(doc, adapter as AdapterType, baseUrl, apiKey,
        "leadero-provider-test-status", "leadero-provider-test-message");
      return;
    }

    // Edit mode: use selected provider
    if (!providerId) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-select-required"));
      return;
    }

    const provider = ConfigManager.getProvider(providerId);
    if (!provider) {
      showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false, getString("pref-provider-select-required"));
      return;
    }

    const models = ConfigManager.getModelsByProvider(providerId);
    let testSuccess = false;
    if (models.length > 0) {
      testSuccess = await testModelConnection(
        doc, provider.adapter, provider.baseUrl, provider.apiKey, models[0].modelId,
        "leadero-provider-test-status", "leadero-provider-test-message"
      );
    } else {
      testSuccess = await testProviderConnectivity(doc, provider.adapter, provider.baseUrl, provider.apiKey,
        "leadero-provider-test-status", "leadero-provider-test-message");
    }

    if (testSuccess) {
      provider.testedAt = Date.now();
      ConfigManager.updateProvider(provider);
      renderUnifiedModelList(doc);
    }
  } catch (error: any) {
    showConnectionResultGeneric(doc, "leadero-provider-test-status", "leadero-provider-test-message", false,
      `${getString("pref-test-connection-error")} ${error?.message || String(error)}`);
  }
}

/**
 * Test basic connectivity (API key + base URL) without a specific model.
 * Lists available models or verifies auth.
 */
export async function testProviderConnectivity(
  doc: Document,
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
  statusElId: string,
  messageElId: string,
): Promise<boolean> {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    let url: string;
    let headers: Record<string, string> = {};
    let method: "GET" | "POST" = "GET";
    let body: string | undefined;

    if (adapter === "anthropic") {
      // Anthropic has no /v1/models endpoint — use minimal /v1/messages request
      url = `${baseUrl}/v1/messages`;
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      headers["Content-Type"] = "application/json";
      body = JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1, messages: [{ role: "user", content: "hi" }] });
      method = "POST";
    } else if (adapter === "google") {
      url = `${baseUrl}/v1beta/models?key=${apiKey}`;
    } else {
      // OpenAI compatible -- list models endpoint
      url = `${baseUrl}/models`;
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const response = await Zotero.HTTP.request(
      method,
      url,
      {
        headers,
        ...(body ? { body } : {}),
        responseType: "json",
        timeout: 15000,
      }
    );

    if (response.status >= 400) {
      const errorData = response.response as any;
      let errorMsg = `HTTP ${response.status}`;
      if (errorData?.error?.message) {
        errorMsg = errorData.error.message;
      } else if (errorData?.error?.type) {
        errorMsg = `${errorData.error.type}: ${errorData.error.message || ""}`;
      }
      throw new Error(errorMsg);
    }

    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;

  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    showConnectionResultGeneric(doc, statusElId, messageElId, false, `${getString("pref-test-connection-error")} ${errorMsg}`);
    return false;
  }
}

/**
 * Test Copilot connection by fetching JWT.
 */
export async function testCopilotConnection(doc: Document) {
  const statusElId = "leadero-provider-test-status";
  const messageElId = "leadero-provider-test-message";
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    await CopilotAuth.getValidJwt();
    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;
  } catch (e: any) {
    showConnectionResultGeneric(doc, statusElId, messageElId, false,
      `${getString("pref-test-connection-error")} ${e.message || String(e)}`);
    return false;
  }
}

/**
 * Test Codex connection by reading auth.json.
 */
export async function testCodexConnection(doc: Document) {
  const statusElId = "leadero-provider-test-status";
  const messageElId = "leadero-provider-test-message";
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    await CodexAuth.getValidAccessToken();
    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;
  } catch (e: any) {
    showConnectionResultGeneric(doc, statusElId, messageElId, false,
      `${getString("pref-test-connection-error")} ${e.message || String(e)}`);
    return false;
  }
}

/**
 * Test model connection by adapter type.
 * Returns true on success, false on failure.
 */
export async function testModelConnection(
  doc: Document,
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
  modelId: string,
  statusElId: string,
  messageElId: string,
): Promise<boolean> {
  const statusEl = doc.getElementById(statusElId) as HTMLElement;
  const messageEl = doc.getElementById(messageElId) as HTMLElement;

  if (statusEl) { statusEl.textContent = "\u23f3"; statusEl.className = "connection-status testing"; }
  if (messageEl) { messageEl.textContent = getString("pref-test-connection-testing"); messageEl.className = "connection-message"; }

  try {
    let url: string;
    let headers: Record<string, string> = { "Content-Type": "application/json" };
    let body: any;

    if (adapter === "anthropic") {
      url = `${baseUrl}/v1/messages`;
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = "2023-06-01";
      body = {
        model: modelId,
        max_tokens: 10,
        messages: [{ role: "user", content: "Hi" }],
      };
    } else if (adapter === "google") {
      url = `${baseUrl}/v1beta/models/${modelId}:generateContent?key=${apiKey}`;
      headers = {};
      body = {
        contents: [{ parts: [{ text: "Hi" }] }],
      };
    } else {
      // OpenAI compatible — always test /chat/completions for connectivity
      url = `${baseUrl}/chat/completions`;
      headers["Authorization"] = `Bearer ${apiKey}`;
      body = {
        model: modelId,
        messages: [{ role: "user", content: "Hi" }],
        max_tokens: 10,
      };
    }

    const response = await Zotero.HTTP.request(
      "POST",
      url,
      {
        headers,
        body: JSON.stringify(body),
        responseType: "json",
        timeout: 30000,
      }
    );

    if (response.status >= 400) {
      const errorData = response.response as any;
      let errorMsg = `HTTP ${response.status}`;
      if (errorData?.error?.message) {
        errorMsg = errorData.error.message;
      } else if (typeof errorData === "string") {
        try {
          const parsed = JSON.parse(errorData);
          errorMsg = parsed.error?.message || errorData;
        } catch {
          errorMsg = errorData;
        }
      }
      throw new Error(errorMsg);
    }

    showConnectionResultGeneric(doc, statusElId, messageElId, true, getString("pref-test-connection-success"));
    return true;

  } catch (error: any) {
    const errorMsg = error?.message || String(error);
    showConnectionResultGeneric(doc, statusElId, messageElId, false, `${getString("pref-test-connection-error")} ${errorMsg}`);
    return false;
  }
}
