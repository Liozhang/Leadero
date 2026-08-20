/**
 * ProviderConnectivity — DOM-free provider/model connection testing core.
 *
 * Extracted from modules/prefs/prefProviderConnection.ts so both UIs share
 * one implementation:
 *  - native prefs pane (via prefProviderConnection, which adds DOM feedback)
 *  - Hub React settings (via the provider.testConnection RPC in
 *    ui/hub/settingsActions.ts — used by the model editor and the Phase-3
 *    quick-start wizard)
 *
 * Returns structured results instead of touching the DOM; callers decide how
 * to surface success/error (honest propagation — real errors travel up).
 */

import type { AdapterType } from "../../types/provider";

export interface ConnectivityResult {
  success: boolean;
  /** Raw error message on failure (HTTP status / provider error body). */
  error?: string;
  /** Epoch ms of the successful test (for ProviderConfig.testedAt). */
  testedAt?: number;
}

/** Parse an error payload out of a Zotero.HTTP json response body. */
function extractHttpError(status: number, data: unknown): string {
  const errorData = data as any;
  if (errorData?.error?.message) return errorData.error.message;
  if (errorData?.error?.type) {
    return `${errorData.error.type}: ${errorData.error.message || ""}`;
  }
  if (typeof errorData === "string") {
    try {
      const parsed = JSON.parse(errorData);
      if (parsed?.error?.message) return parsed.error.message;
    } catch (e) {
      Zotero.debug("[Leadero] ProviderConnectivity: error body parse failed: " + e);
      /* raw string body */
    }
    return errorData || `HTTP ${status}`;
  }
  return `HTTP ${status}`;
}

/**
 * Provider-level connectivity test: list models (OpenAI/Google) or fire a
 * minimal completion (Anthropic). Does NOT spend meaningful tokens.
 */
export async function testProviderConnectivityCore(
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
): Promise<ConnectivityResult> {
  let url: string;
  const headers: Record<string, string> = {};
  let method: "GET" | "POST" = "GET";
  let body: string | undefined;

  if (adapter === "anthropic") {
    // Anthropic has no /v1/models endpoint — use minimal /v1/messages request
    url = `${baseUrl}/v1/messages`;
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    headers["Content-Type"] = "application/json";
    body = JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1,
      messages: [{ role: "user", content: "hi" }],
    });
    method = "POST";
  } else if (adapter === "google") {
    url = `${baseUrl}/v1beta/models?key=${apiKey}`;
  } else {
    // OpenAI compatible — list models endpoint
    url = `${baseUrl}/models`;
    headers["Authorization"] = `Bearer ${apiKey}`;
  }

  try {
    const response = await Zotero.HTTP.request(method, url, {
      headers,
      ...(body ? { body } : {}),
      responseType: "json",
      timeout: 15000,
    });
    if (response.status >= 400) {
      return { success: false, error: extractHttpError(response.status, response.response) };
    }
    return { success: true, testedAt: Date.now() };
  } catch (error: any) {
    return { success: false, error: error?.message || String(error) };
  }
}

/**
 * Model-level test: minimal chat completion against the exact model the user
 * selected. Verifies the model id exists and is authorized, not just the key.
 */
export async function testModelConnectionCore(
  adapter: AdapterType,
  baseUrl: string,
  apiKey: string,
  modelId: string,
): Promise<ConnectivityResult> {
  let url: string;
  let headers: Record<string, string> = { "Content-Type": "application/json" };
  let body: any;

  if (adapter === "anthropic") {
    url = `${baseUrl}/v1/messages`;
    headers["x-api-key"] = apiKey;
    headers["anthropic-version"] = "2023-06-01";
    body = { model: modelId, max_tokens: 10, messages: [{ role: "user", content: "Hi" }] };
  } else if (adapter === "google") {
    url = `${baseUrl}/v1beta/models/${modelId}:generateContent?key=${apiKey}`;
    headers = {};
    body = { contents: [{ parts: [{ text: "Hi" }] }] };
  } else {
    // OpenAI compatible — always test /chat/completions for connectivity
    url = `${baseUrl}/chat/completions`;
    headers["Authorization"] = `Bearer ${apiKey}`;
    body = { model: modelId, messages: [{ role: "user", content: "Hi" }], max_tokens: 10 };
  }

  try {
    const response = await Zotero.HTTP.request("POST", url, {
      headers,
      body: JSON.stringify(body),
      responseType: "json",
      timeout: 30000,
    });
    if (response.status >= 400) {
      return { success: false, error: extractHttpError(response.status, response.response) };
    }
    return { success: true, testedAt: Date.now() };
  } catch (error: any) {
    return { success: false, error: error?.message || String(error) };
  }
}
