/**
 * Provider Health Checker
 *
 * Tests connectivity of API-key-required search providers when the chat window opens.
 * Results are stored in-memory (not persisted) and read synchronously by SkillManager
 * when building the tool list for the AI.
 *
 * Constraints:
 * - Uses Zotero.HTTP.request (not fetch) — SpiderMonkey sandbox
 * - Uses timeout parameter (not AbortController) — not available in SpiderMonkey
 * - Synchronous reads from in-memory Map — toAITools() must remain sync
 */

import { getPrefDynamic } from "../../utils/prefs";

type HealthStatus = "ok" | "unreachable" | "untested";

interface ProviderTestConfig {
  id: string;
  category: "web" | "academic";
  prefKeys: string[];
  test: (keys: Record<string, string>) => Promise<boolean>;
}

const PROVIDER_TESTS: ProviderTestConfig[] = [
  // ── Web Search (API key required) ──
  {
    id: "serpapi",
    category: "web",
    prefKeys: ["search.web.serpapi.apiKey"],
    test: async (keys) => {
      const url = `https://serpapi.com/search.json?engine=google&q=test&api_key=${encodeURIComponent(keys["search.web.serpapi.apiKey"])}&num=1`;
      const resp = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "serper",
    category: "web",
    prefKeys: ["search.web.serper.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("POST", "https://google.serper.dev/search", {
        headers: {
          "Content-Type": "application/json",
          "X-API-KEY": keys["search.web.serper.apiKey"],
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        body: JSON.stringify({ q: "test", num: 1 }),
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "brave",
    category: "web",
    prefKeys: ["search.web.brave.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("GET", "https://api.search.brave.com/res/v1/web/search?q=test&count=1", {
        headers: {
          Accept: "application/json",
          "X-Subscription-Token": keys["search.web.brave.apiKey"],
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "tavily",
    category: "web",
    prefKeys: ["search.web.tavily.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("POST", "https://api.tavily.com/search", {
        headers: {
          "Content-Type": "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        body: JSON.stringify({ api_key: keys["search.web.tavily.apiKey"], query: "test", max_results: 1 }),
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "google",
    category: "web",
    prefKeys: ["search.web.google.apiKey", "search.web.google.cx"],
    test: async (keys) => {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(keys["search.web.google.apiKey"])}&cx=${encodeURIComponent(keys["search.web.google.cx"])}&q=test&num=1`;
      const resp = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "perplexity",
    category: "web",
    prefKeys: ["search.web.perplexity.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("POST", "https://api.perplexity.ai/chat/completions", {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${keys["search.web.perplexity.apiKey"]}`,
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        body: JSON.stringify({ model: "sonar", messages: [{ role: "user", content: "hi" }], max_tokens: 1 }),
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "exa",
    category: "web",
    prefKeys: ["search.web.exa.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("POST", "https://api.exa.ai/search", {
        headers: {
          "Content-Type": "application/json",
          "x-api-key": keys["search.web.exa.apiKey"],
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        body: JSON.stringify({ query: "test", numResults: 1, type: "auto" }),
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "bing",
    category: "web",
    prefKeys: ["search.web.bing.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("GET", "https://api.bing.microsoft.com/v7.0/search?q=test&count=1", {
        headers: {
          Accept: "application/json",
          "Ocp-Apim-Subscription-Key": keys["search.web.bing.apiKey"],
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  {
    id: "searxng",
    category: "web",
    prefKeys: ["search.web.searxng.instanceUrl"],
    test: async (keys) => {
      let instanceUrl = (keys["search.web.searxng.instanceUrl"] || "").trim().replace(/\/+$/, "");
      if (!instanceUrl.endsWith("/search")) instanceUrl += "/search";
      if (!/^https?:\/\//.test(instanceUrl)) return false;
      const resp = await Zotero.HTTP.request("GET", `${instanceUrl}?q=test&format=json`, {
        headers: {
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
  // ── Academic (API key required) ──
  {
    id: "dimensions",
    category: "academic",
    prefKeys: ["apis.dimensions.apiKey"],
    test: async (keys) => {
      const resp = await Zotero.HTTP.request("POST", "https://api.dimensions.ai/dsl/v2", {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${keys["apis.dimensions.apiKey"]}`,
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
        body: JSON.stringify({ type: "documents", limit: 1, search_documents: "test" }),
        timeout: 8000,
        responseType: "text",
      } as any);
      return resp.status < 400;
    },
  },
];

const providerHealthChecker = {
  status: new Map<string, HealthStatus>(),

  async runAllTests(): Promise<void> {
    // Reset all statuses to untested before re-testing
    for (const config of PROVIDER_TESTS) {
      this.status.set(config.id, "untested");
    }

    const tests = PROVIDER_TESTS.map(async (config) => {
      // Skip if any required pref key is empty
      const keys: Record<string, string> = {};
      for (const prefKey of config.prefKeys) {
        const val = (getPrefDynamic(prefKey) as string)?.trim();
        if (!val) return; // skip — no key configured
        keys[prefKey] = val;
      }

      try {
        const ok = await config.test(keys);
        this.status.set(config.id, ok ? "ok" : "unreachable");
      } catch {
        this.status.set(config.id, "unreachable");
      }
    });

    await Promise.allSettled(tests);
  },

  getStatus(id: string): HealthStatus {
    return this.status.get(id) || "untested";
  },

  getUnavailableWebProviders(): string[] {
    const result: string[] = [];
    for (const config of PROVIDER_TESTS) {
      if (config.category === "web" && this.status.get(config.id) === "unreachable") {
        result.push(config.id);
      }
    }
    return result;
  },

  getUnavailableProviders(): string[] {
    const result: string[] = [];
    for (const config of PROVIDER_TESTS) {
      if (this.status.get(config.id) === "unreachable") {
        result.push(config.id);
      }
    }
    return result;
  },

  getAvailableWebProviders(): string[] {
    const result: string[] = [];
    for (const config of PROVIDER_TESTS) {
      if (config.category === "web" && this.status.get(config.id) === "ok") {
        result.push(config.id);
      }
    }
    return result;
  },
};

export default providerHealthChecker;
