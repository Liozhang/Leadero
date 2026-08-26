/**
 * Unit tests for GoogleAuth — client-id storage, consent URL composition,
 * token exchange/refresh cycle, cache + dedupe. HTTP and prefs are stubbed.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.hoisted(() => {
  const g = globalThis as any;
  g.__prefs = new Map<string, any>();
  g.__httpCalls = [] as any[];
  g.__httpResponse = { status: 200, response: "{}" };
  g.Zotero = {
    debug: () => {},
    Prefs: {
      get: (k: string) => g.__prefs.get(k),
      set: (k: string, v: any) => g.__prefs.set(k, v),
      clear: (k: string) => g.__prefs.delete(k),
    },
    HTTP: {
      request: async (_method: string, url: string, opts: any) => {
        g.__httpCalls.push({ url, opts });
        return g.__httpResponse;
      },
    },
  };
  // utils/prefs reads through config.prefsPrefix — the Zotero.Prefs stub
  // above serves both full-name and prefixed reads.
});

import * as GoogleAuth from "../../../src/core/auth/GoogleAuth";
import { setPrefDynamic } from "../../../src/utils/prefs";

const PREF_ACCESS = "extensions.zotero.leadero.ai.google.accessToken";
const PREF_REFRESH = "extensions.zotero.leadero.ai.google.refreshToken";

function setLoggedIn(refreshToken = "g-refresh") {
  (globalThis as any).__prefs.set(PREF_REFRESH, refreshToken);
}

beforeEach(() => {
  const g = globalThis as any;
  g.__prefs.clear();
  g.__httpCalls = [];
  g.__httpResponse = { status: 200, response: "{}" };
  GoogleAuth.clearTokenCache();
});

describe("GoogleAuth client id", () => {
  it("round-trips through the LeadeRo pref branch", () => {
    expect(GoogleAuth.getStoredClientId()).toBe("");
    setPrefDynamic("ai.google.oauthClientId", "abc.apps.googleusercontent.com");
    expect(GoogleAuth.getStoredClientId()).toBe(
      "abc.apps.googleusercontent.com",
    );
  });
});

describe("buildLoginUrl", () => {
  it("includes offline access, consent, PKCE and the loopback redirect", () => {
    const url = GoogleAuth.buildLoginUrl({
      clientId: "cid.apps.googleusercontent.com",
      redirectUri: "http://localhost:53123/callback",
      state: "st",
      codeChallenge: "ch",
    });
    expect(url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")).toBe(true);
    expect(url).toContain("client_id=cid.apps.googleusercontent.com");
    expect(url).toContain(
      "redirect_uri=" + encodeURIComponent("http://localhost:53123/callback"),
    );
    expect(url).toContain("access_type=offline");
    expect(url).toContain("prompt=consent");
    expect(url).toContain("code_challenge_method=S256");
    expect(url).toContain(
      "scope=" + encodeURIComponent("https://www.googleapis.com/auth/generative-language"),
    );
  });
});

describe("exchangeCodeForTokens", () => {
  it("exchanges via the token endpoint and persists both tokens", async () => {
    const g = globalThis as any;
    g.__httpResponse = {
      status: 200,
      response: JSON.stringify({
        access_token: "ya29.a0",
        refresh_token: "1//g-refresh",
        expires_in: 3600,
      }),
    };
    const set = await GoogleAuth.exchangeCodeForTokens({
      code: "c",
      codeVerifier: "v",
      redirectUri: "http://localhost:1/callback",
      clientId: "cid",
    });
    expect(set.accessToken).toBe("ya29.a0");
    expect(g.__httpCalls[0].url).toBe("https://oauth2.googleapis.com/token");
    expect(g.__httpCalls[0].opts.body).toContain("grant_type=authorization_code");
    expect(g.__prefs.get(PREF_REFRESH)).toBe("1//g-refresh");
    expect(GoogleAuth.isLoggedIn()).toBe(true);
  });

  it("rejects a response without refresh token with a setup hint", async () => {
    const g = globalThis as any;
    g.__httpResponse = {
      status: 200,
      response: JSON.stringify({ access_token: "ya29" }),
    };
    await expect(
      GoogleAuth.exchangeCodeForTokens({
        code: "c",
        codeVerifier: "v",
        redirectUri: "http://localhost:1/callback",
        clientId: "cid",
      }),
    ).rejects.toThrow(/Desktop app/);
  });
});

describe("getValidAccessToken", () => {
  it("throws when not logged in", async () => {
    await expect(GoogleAuth.getValidAccessToken()).rejects.toThrow(
      /not logged in/i,
    );
  });

  it("refreshes with the stored client id and caches the result", async () => {
    setLoggedIn();
    setPrefDynamic("ai.google.oauthClientId", "cid");
    const g = globalThis as any;
    g.__httpResponse = {
      status: 200,
      response: JSON.stringify({ access_token: "ya29.new", expires_in: 3600 }),
    };
    const token = await GoogleAuth.getValidAccessToken();
    expect(token).toBe("ya29.new");
    expect(g.__httpCalls[0].opts.body).toContain("grant_type=refresh_token");
    expect(g.__httpCalls[0].opts.body).toContain("client_id=cid");
    await GoogleAuth.getValidAccessToken();
    expect(g.__httpCalls).toHaveLength(1);
  });

  it("clears storage on a rejected refresh (Testing-mode expiry)", async () => {
    setLoggedIn();
    setPrefDynamic("ai.google.oauthClientId", "cid");
    const g = globalThis as any;
    g.__httpResponse = { status: 400, response: "{}" };
    await expect(GoogleAuth.getValidAccessToken()).rejects.toThrow(/re-login/i);
    expect(GoogleAuth.isLoggedIn()).toBe(false);
  });
});
