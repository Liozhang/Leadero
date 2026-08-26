/**
 * Unit tests for OpenRouterAuth — URL composition (loopback + headless),
 * code→key exchange, OAuth marker. HTTP and prefs are stubbed.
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

import * as OpenRouterAuth from "../../../src/core/auth/OpenRouterAuth";

beforeEach(() => {
  const g = globalThis as any;
  g.__prefs.clear();
  g.__httpCalls = [];
  g.__httpResponse = { status: 200, response: "{}" };
});

describe("buildAuthUrl", () => {
  it("includes the loopback callback and PKCE parameters", () => {
    const url = OpenRouterAuth.buildAuthUrl({
      callbackUrl: "http://localhost:53123/callback",
      codeChallenge: "the-challenge",
    });
    expect(url.startsWith("https://openrouter.ai/auth?")).toBe(true);
    expect(url).toContain(
      "callback_url=" + encodeURIComponent("http://localhost:53123/callback"),
    );
    expect(url).toContain("code_challenge=the-challenge");
    expect(url).toContain("code_challenge_method=S256");
    expect(url).toContain("key_label=LeadeRo%20for%20Zotero");
  });

  it("omits callback_url in headless mode", () => {
    const url = OpenRouterAuth.buildAuthUrl({ codeChallenge: "c" });
    expect(url).not.toContain("callback_url");
  });
});

describe("exchangeCodeForKey", () => {
  it("POSTs the PKCE exchange and returns the key", async () => {
    const g = globalThis as any;
    g.__httpResponse = { status: 200, response: JSON.stringify({ key: "sk-or-v1-test" }) };
    const { key } = await OpenRouterAuth.exchangeCodeForKey({
      code: "the-code",
      codeVerifier: "the-verifier",
    });
    expect(key).toBe("sk-or-v1-test");
    expect(g.__httpCalls).toHaveLength(1);
    expect(g.__httpCalls[0].url).toBe("https://openrouter.ai/api/v1/auth/keys");
    const body = JSON.parse(g.__httpCalls[0].opts.body);
    expect(body).toEqual({
      code: "the-code",
      code_verifier: "the-verifier",
      code_challenge_method: "S256",
    });
  });

  it("propagates a missing key as a real error", async () => {
    const g = globalThis as any;
    g.__httpResponse = { status: 200, response: JSON.stringify({}) };
    await expect(
      OpenRouterAuth.exchangeCodeForKey({ code: "c", codeVerifier: "v" }),
    ).rejects.toThrow(/no key/i);
  });
});

describe("OAuth marker", () => {
  it("toggles with the OAuth lifecycle", () => {
    expect(OpenRouterAuth.isOAuthKeyActive()).toBe(false);
    OpenRouterAuth.markOAuthKey();
    expect(OpenRouterAuth.isOAuthKeyActive()).toBe(true);
    OpenRouterAuth.clearOAuthKey();
    expect(OpenRouterAuth.isOAuthKeyActive()).toBe(false);
  });
});
