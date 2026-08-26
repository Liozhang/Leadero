/**
 * Unit tests for HuggingFaceAuth — storage, refresh cycle, cache, dedupe.
 * HTTP and prefs are stubbed; the client id is intentionally unregistered
 * (empty constant) until the OAuth app exists, so URL composition paths
 * assert their descriptive guard errors.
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
});

import * as HuggingFaceAuth from "../../../src/core/auth/HuggingFaceAuth";

const PREF_ACCESS = "extensions.zotero.leadero.ai.huggingface.accessToken";
const PREF_REFRESH = "extensions.zotero.leadero.ai.huggingface.refreshToken";

function setLoggedIn(accessToken = "hf_old", refreshToken = "hf_refresh") {
  (globalThis as any).__prefs.set(PREF_ACCESS, accessToken);
  (globalThis as any).__prefs.set(PREF_REFRESH, refreshToken);
}

beforeEach(() => {
  const g = globalThis as any;
  g.__prefs.clear();
  g.__httpCalls = [];
  g.__httpResponse = { status: 200, response: "{}" };
  HuggingFaceAuth.clearTokenCache();
});

describe("HuggingFaceAuth storage", () => {
  it("isLoggedIn follows the stored refresh token", () => {
    expect(HuggingFaceAuth.isLoggedIn()).toBe(false);
    setLoggedIn();
    expect(HuggingFaceAuth.isLoggedIn()).toBe(true);
  });

  it("clearStoredTokens wipes both prefs", () => {
    setLoggedIn();
    HuggingFaceAuth.clearStoredTokens();
    expect(HuggingFaceAuth.isLoggedIn()).toBe(false);
    expect((globalThis as any).__prefs.get(PREF_ACCESS)).toBeUndefined();
  });
});

describe("HuggingFaceAuth client-id guard", () => {
  it("reports the unregistered state", () => {
    expect(HuggingFaceAuth.hasRegisteredClient()).toBe(false);
  });

  it("buildLoginUrl throws a registration pointer", () => {
    expect(() =>
      HuggingFaceAuth.buildLoginUrl({
        redirectUri: "http://localhost:1234/callback",
        state: "st",
        codeChallenge: "ch",
      }),
    ).toThrow(/register the LeadeRo app/i);
  });

  it("exchangeCodeForTokens refuses before registration", async () => {
    await expect(
      HuggingFaceAuth.exchangeCodeForTokens({
        code: "c",
        codeVerifier: "v",
        redirectUri: "http://localhost:1234/callback",
      }),
    ).rejects.toThrow(/not configured/i);
  });
});

describe("getValidAccessToken", () => {
  it("throws when not logged in", async () => {
    await expect(HuggingFaceAuth.getValidAccessToken()).rejects.toThrow(
      /not logged in/i,
    );
  });

  it("refreshes via /oauth/refresh and persists rotated tokens", async () => {
    setLoggedIn("stale", "r1");
    const g = globalThis as any;
    g.__httpResponse = {
      status: 200,
      response: JSON.stringify({
        access_token: "hf_new",
        refresh_token: "r2",
        expires_in: 28800,
      }),
    };

    const token = await HuggingFaceAuth.getValidAccessToken();
    expect(token).toBe("hf_new");
    expect(g.__httpCalls).toHaveLength(1);
    expect(g.__httpCalls[0].url).toBe("https://huggingface.co/oauth/refresh");
    expect(g.__httpCalls[0].opts.body).toContain("refresh_token=r1");
    expect(g.__prefs.get(PREF_ACCESS)).toBe("hf_new");
    expect(g.__prefs.get(PREF_REFRESH)).toBe("r2");
  });

  it("uses the cache within the expiry window (no second request)", async () => {
    setLoggedIn();
    const g = globalThis as any;
    g.__httpResponse = {
      status: 200,
      response: JSON.stringify({ access_token: "cached", refresh_token: "r" }),
    };
    await HuggingFaceAuth.getValidAccessToken();
    await HuggingFaceAuth.getValidAccessToken();
    expect(g.__httpCalls).toHaveLength(1);
  });

  it("rejects expired refresh tokens and clears storage", async () => {
    setLoggedIn();
    const g = globalThis as any;
    g.__httpResponse = { status: 401, response: "{}" };
    await expect(HuggingFaceAuth.getValidAccessToken()).rejects.toThrow(
      /re-login/i,
    );
    expect(HuggingFaceAuth.isLoggedIn()).toBe(false);
  });

  it("deduplicates concurrent refreshes into one HTTP call", async () => {
    setLoggedIn();
    const g = globalThis as any;
    let calls = 0;
    g.Zotero.HTTP.request = async () => {
      calls++;
      return {
        status: 200,
        response: JSON.stringify({ access_token: "one", refresh_token: "r" }),
      };
    };
    const [a, b] = await Promise.all([
      HuggingFaceAuth.getValidAccessToken(),
      HuggingFaceAuth.getValidAccessToken(),
    ]);
    expect(a).toBe("one");
    expect(b).toBe("one");
    expect(calls).toBe(1);
  });
});
