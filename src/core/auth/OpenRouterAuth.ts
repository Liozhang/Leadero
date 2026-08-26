/**
 * OpenRouter OAuth (PKCE) — key acquisition, not a session.
 *
 * OpenRouter has no app registration and no client_id: the callback_url
 * itself identifies the app. The flow ends with a PERMANENT user-controlled
 * API key (sk-or-...) which the host writes into provider.apiKey via the
 * hubPrefWriter pipeline — request paths stay plain api_key. This module
 * only builds URLs, exchanges the code, and tracks the "key came from
 * OAuth" marker used by status display and logout.
 *
 * Two modes:
 *  - loopback: callback_url = http://localhost:<port>/callback (caught by
 *    LoopbackServer) — fully automatic.
 *  - headless: no callback_url; the authorization page shows the code for
 *    manual copy (officially supported; codes are single-use, 10 minutes).
 *  OpenRouter does not support the OAuth `state` parameter — PKCE covers
 *  code injection, and the exchanged key is validated by real use.
 */

import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

const AUTH_URL = "https://openrouter.ai/auth";
const KEYS_URL = "https://openrouter.ai/api/v1/auth/keys";
const KEY_LABEL = "LeadeRo for Zotero";

const PREF_OAUTH_KEY = "extensions.zotero.leadero.ai.openrouter.oauthKey";

/** True when the stored API key was acquired via OAuth sign-in. */
export function isOAuthKeyActive(): boolean {
  return Zotero.Prefs.get(PREF_OAUTH_KEY, true) === true;
}

export function markOAuthKey(): void {
  Zotero.Prefs.set(PREF_OAUTH_KEY, true, true);
}

export function clearOAuthKey(): void {
  Zotero.Prefs.clear(PREF_OAUTH_KEY, true);
}

/**
 * Compose the /auth URL. Omit callbackUrl for the headless flow (the
 * authorization page then displays the code for manual copy).
 */
export function buildAuthUrl(params: {
  callbackUrl?: string;
  codeChallenge: string;
}): string {
  const query = [
    ...(params.callbackUrl
      ? [`callback_url=${encodeURIComponent(params.callbackUrl)}`]
      : []),
    `code_challenge=${encodeURIComponent(params.codeChallenge)}`,
    "code_challenge_method=S256",
    `key_label=${encodeURIComponent(KEY_LABEL)}`,
  ].join("&");
  return `${AUTH_URL}?${query}`;
}

/**
 * Exchange the authorization code for the permanent API key.
 * 400 = parameter mismatch; 403 = code invalid/expired (restart the flow).
 */
export async function exchangeCodeForKey(params: {
  code: string;
  codeVerifier: string;
}): Promise<{ key: string }> {
  const response = await Zotero.HTTP.request(
    "POST" as any,
    KEYS_URL,
    {
      headers: {
        "Content-Type": "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      body: JSON.stringify({
        code: params.code,
        code_verifier: params.codeVerifier,
        code_challenge_method: "S256",
      }),
      responseType: "text",
      timeout: 30000,
    },
  );

  const payload = JSON.parse(response.response as string);
  const key = typeof payload.key === "string" ? payload.key.trim() : "";
  if (!key) {
    throw new Error("OpenRouter key exchange returned no key.");
  }
  return { key };
}
