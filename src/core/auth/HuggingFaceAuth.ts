/**
 * HuggingFace Authentication
 *
 * OAuth 2.0 authorization-code flow with PKCE (S256) over a loopback
 * redirect (RFC 8252 §7.3): the OAuth app registers http://localhost/callback
 * without a port; any runtime port is legal. The browser callback is caught
 * by LoopbackServer — orchestration (prompt + browser) lives in
 * LeaderoAPI.loginOAuth. This module owns the authorize URL, token
 * exchange/storage/refresh, mirroring CodexAuth.
 *
 * The resulting access token (8h, auto-refreshed) is a Bearer credential for
 * router.huggingface.co/v1 (OpenAI-compatible) — header injection happens in
 * UnifiedAIProvider.createAuthFetch / executeStreaming.
 */

import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";

// Filled when the "LeadeRo for Zotero" OAuth app (public / PKCE, redirect
// http://localhost/callback) is registered at huggingface.co/settings/oauth.
// Until then buildLoginUrl() throws a descriptive error instead of sending
// an empty client_id to the provider.
const HF_CLIENT_ID = "";

const AUTHORIZE_URL = "https://huggingface.co/oauth/authorize";
const TOKEN_URL = "https://huggingface.co/oauth/token";
const REFRESH_URL = "https://huggingface.co/oauth/refresh";
const HF_SCOPES = "openid profile inference-api";

// HF issues 8h access tokens (expires_in 28800).
const DEFAULT_EXPIRES_IN_S = 8 * 3600;

const PREF_ACCESS_TOKEN = "extensions.zotero.leadero.ai.huggingface.accessToken";
const PREF_REFRESH_TOKEN = "extensions.zotero.leadero.ai.huggingface.refreshToken";


function getStoredAccessToken(): string {
  return (Zotero.Prefs.get(PREF_ACCESS_TOKEN, true) as string) || "";
}

function getStoredRefreshToken(): string {
  return (Zotero.Prefs.get(PREF_REFRESH_TOKEN, true) as string) || "";
}

function setStoredTokens(accessToken: string, refreshToken: string): void {
  Zotero.Prefs.set(PREF_ACCESS_TOKEN, accessToken, true);
  Zotero.Prefs.set(PREF_REFRESH_TOKEN, refreshToken, true);
}

export function clearStoredTokens(): void {
  Zotero.Prefs.clear(PREF_ACCESS_TOKEN, true);
  Zotero.Prefs.clear(PREF_REFRESH_TOKEN, true);
}

export function isLoggedIn(): boolean {
  return !!getStoredRefreshToken();
}

/** True once HF_CLIENT_ID has been filled in after app registration. */
export function hasRegisteredClient(): boolean {
  return HF_CLIENT_ID.length > 0;
}


let cachedAccessToken: { token: string; expiresAt: number } | null = null;
let pendingTokenRefresh: Promise<string> | null = null;

export function clearTokenCache(): void {
  cachedAccessToken = null;
  pendingTokenRefresh = null;
}


/**
 * Compose the /oauth/authorize URL. Caller supplies the PKCE challenge and
 * anti-CSRF state; the loopback redirect_uri comes from LoopbackServer.
 */
export function buildLoginUrl(params: {
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  if (!HF_CLIENT_ID) {
    throw new Error(
      "HuggingFace OAuth client id is not configured — register the LeadeRo app (huggingface.co/settings/oauth) and fill HF_CLIENT_ID in HuggingFaceAuth.ts.",
    );
  }
  const query = [
    `client_id=${encodeURIComponent(HF_CLIENT_ID)}`,
    `redirect_uri=${encodeURIComponent(params.redirectUri)}`,
    `scope=${encodeURIComponent(HF_SCOPES)}`,
    "response_type=code",
    `state=${encodeURIComponent(params.state)}`,
    `code_challenge=${encodeURIComponent(params.codeChallenge)}`,
    "code_challenge_method=S256",
  ].join("&");
  return `${AUTHORIZE_URL}?${query}`;
}


export interface HfTokenSet {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/**
 * Exchange the authorization code for access + refresh tokens.
 * Public PKCE app: client_id in the body, no client_secret.
 */
export async function exchangeCodeForTokens(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<HfTokenSet> {
  if (!HF_CLIENT_ID) {
    throw new Error("HuggingFace OAuth client id is not configured.");
  }
  const response = await Zotero.HTTP.request(
    "POST" as any,
    TOKEN_URL,
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...LEADERO_HTTP_HEADERS,
      },
      body: [
        "grant_type=authorization_code",
        `code=${encodeURIComponent(params.code)}`,
        `redirect_uri=${encodeURIComponent(params.redirectUri)}`,
        `client_id=${encodeURIComponent(HF_CLIENT_ID)}`,
        `code_verifier=${encodeURIComponent(params.codeVerifier)}`,
      ].join("&"),
      responseType: "text",
      timeout: 30000,
    },
  );

  const payload = JSON.parse(response.response as string);
  const accessToken =
    typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  const refreshToken =
    typeof payload.refresh_token === "string" ? payload.refresh_token.trim() : "";
  if (!accessToken || !refreshToken) {
    throw new Error("HuggingFace token exchange returned incomplete tokens.");
  }
  const expiresIn =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? payload.expires_in
      : DEFAULT_EXPIRES_IN_S;

  setStoredTokens(accessToken, refreshToken);
  cachedAccessToken = { token: accessToken, expiresAt: Date.now() + expiresIn * 1000 };
  return { accessToken, refreshToken, expiresIn };
}


/**
 * Refresh the access token via /oauth/refresh.
 * An invalid refresh token clears storage — the honest signal is
 * "please re-login", not a stuck retry loop.
 */
async function refreshAccessToken(): Promise<HfTokenSet> {
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) {
    throw new Error("HuggingFace not logged in. Please sign in again.");
  }

  // Without successCodes, HTTP.request rejects on ANY non-2xx; we need to
  // read 400/401 bodies ourselves (RepoBackend convention).
  const response = await Zotero.HTTP.request(
    "POST" as any,
    REFRESH_URL,
    {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...LEADERO_HTTP_HEADERS,
      },
      body: [
        `refresh_token=${encodeURIComponent(refreshToken)}`,
        `client_id=${encodeURIComponent(HF_CLIENT_ID)}`,
      ].join("&"),
      responseType: "text",
      timeout: 30000,
      successCodes: [200, 400, 401],
    } as any,
  );

  const status = response.status as number;
  if (status !== 200) {
    clearStoredTokens();
    throw new Error("HuggingFace refresh token expired. Please re-login.");
  }

  const payload = JSON.parse(response.response as string);
  const accessToken =
    typeof payload.access_token === "string" ? payload.access_token.trim() : "";
  if (!accessToken) {
    throw new Error("HuggingFace token refresh returned empty access token.");
  }
  const newRefresh =
    typeof payload.refresh_token === "string" && payload.refresh_token.trim()
      ? payload.refresh_token.trim()
      : refreshToken;
  const expiresIn =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? payload.expires_in
      : DEFAULT_EXPIRES_IN_S;

  setStoredTokens(accessToken, newRefresh);
  return { accessToken, refreshToken: newRefresh, expiresIn };
}


/**
 * Get a valid access token, refreshing when the cached one is within 60s of
 * expiry. Concurrent callers share one refresh (pending dedupe).
 */
export async function getValidAccessToken(): Promise<string> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  if (!getStoredRefreshToken()) {
    throw new Error("HuggingFace not logged in. Please sign in again.");
  }

  if (pendingTokenRefresh) {
    return pendingTokenRefresh;
  }

  pendingTokenRefresh = (async () => {
    try {
      const { accessToken, expiresIn } = await refreshAccessToken();
      cachedAccessToken = {
        token: accessToken,
        expiresAt: Date.now() + expiresIn * 1000,
      };
      return accessToken;
    } finally {
      pendingTokenRefresh = null;
    }
  })();

  return pendingTokenRefresh;
}
