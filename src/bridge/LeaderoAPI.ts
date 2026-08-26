/**
 * LeaderoAPI — Exposes backend modules to React UI via window.leaderoAPI.
 *
 * This module is part of the esbuild main bundle. It wraps Leadero's core modules
 * and makes them callable from the React UI bundle through a typed API surface.
 */

import chatHistoryStore from "../core/memory/ChatHistoryStore";
import SoulManager from "../core/soul/SoulManager";
import costTracker from "../core/ai/CostTracker";
import progressTracker from "../core/progress/ProgressTracker";
import { getPrefDynamic, setPrefDynamic } from "../utils/prefs";
import { formatRelativeTime } from "../utils/locale";
import ConfigManager from "../utils/config/ConfigManager";
import * as hubPrefWriter from "./hubPrefWriter";
import { fetchItemInfo } from "./itemInfo";
import agentEngineFactory from "../core/agent/AgentEngineFactory";
import PipelineEngine from "../core/pipeline/PipelineEngine";
import {
  listSessions,
  deleteSession,
} from "../core/pipeline/PipelinePersistence";
import { toErrorMessage } from "../utils/error";
import { CrossDomainEngine } from "../core/crossdomain/CrossDomainEngine";
import * as CopilotAuth from "../core/auth/CopilotAuth";
import * as CodexAuth from "../core/auth/CodexAuth";
import * as HuggingFaceAuth from "../core/auth/HuggingFaceAuth";
import * as OpenRouterAuth from "../core/auth/OpenRouterAuth";
import * as GoogleAuth from "../core/auth/GoogleAuth";
import { createPkcePair, randomState } from "../core/auth/pkce";
import { startLoopbackServer } from "../core/auth/LoopbackServer";
import { setProviderApiKey } from "./hubPrefWriter";
import {
  getProviderAuthMode,
  isProviderOAuthActive,
} from "../core/auth/providerAuthMode";
import type { AuthMode } from "../types/provider";
import { MathRenderer } from "../core/utils/MathRenderer";
import { DiagramRenderer } from "../core/utils/DiagramRenderer";
import { markdownToHtml, noteMarkdownToHtml } from "../utils/markdown";
import type { LeaderoAPI } from "./types";
import type { FluentMessageId } from "../../typings/i10n";
import { getString } from "../utils/locale";
import { exportToFile, FileFilters, openFile } from "../utils/filePicker";
import { truncate } from "../utils/truncate";
import { createTranslator } from "../core/translation/translationEngines";
import { checkMinerUHealth } from "../core/pdf/MinerUApiClient";
import noteVersionStore from "../core/notes/NoteVersionStore";
import taskRegistry from "../core/agent/TaskRegistry";
import ProtocolStore from "../core/protocol/ProtocolStore";
import PipelineStore from "../core/protocol/PipelineStore";
import {
  parseMarkdown,
  validateMarkdown,
} from "../core/protocol/MarkdownPipelineParser";

/**
 * Module-level sync guard for research.start / research.resume.
 *
 * buildLeaderoAPI() returns a fresh object per call (called from sidebar.ts,
 * localeHelpers.ts, servicesInit.ts), so an instance field cannot prevent
 * concurrent starts across different API instances. A module-level boolean
 * closes the TOCTOU window between the async `engine.isRunning()` check and
 * `startPipeline` actually claiming the engine — two rapid start clicks could
 * both pass isRunning() before either registers. Mirrors the same pattern used
 * by HubWindowBridge._researchInProgress.
 *
 * Entry sets true synchronously; every exit (success/error/rejected) clears.
 */
let _researchInProgress = false;

/**
 * OpenRouter OAuth sign-in (PKCE). Preferred path: loopback callback —
 * fully automatic. When no local port can be bound, fall back to
 * OpenRouter's officially supported headless flow (the authorization page
 * shows the code for manual copy). The exchanged key is a permanent API
 * key written into provider.apiKey via the standard pipeline, so request
 * paths remain plain api_key; only the OAuth marker distinguishes it.
 */
async function loginWithOpenRouter(): Promise<void> {
  const pkce = await createPkcePair();
  let code: string | null = null;

  let loopback: Awaited<ReturnType<typeof startLoopbackServer>> | null = null;
  try {
    loopback = await startLoopbackServer();
  } catch (e) {
    Zotero.debug(
      "[Leadero] OpenRouter loopback bind failed, going headless: " + e,
    );
  }

  if (loopback) {
    Zotero.launchURL(
      OpenRouterAuth.buildAuthUrl({
        callbackUrl: loopback.redirectUri,
        codeChallenge: pkce.challenge,
      }),
    );
    const ok = Services.prompt.confirm(
      (Zotero as any).NULL_WIN,
      "OpenRouter",
      getString("pref-oauth-loopback-wait"),
    );
    if (!ok) {
      loopback.close();
      return;
    }
    const params = await loopback.waitForCallback(180_000);
    const error = params.get("error");
    if (error) {
      throw new Error(`OpenRouter authorization failed: ${error}`);
    }
    code = params.get("code");
  } else {
    Zotero.launchURL(
      OpenRouterAuth.buildAuthUrl({ codeChallenge: pkce.challenge }),
    );
    const input = { value: "" };
    const ok = (Services.prompt as any).prompt(
      (Zotero as any).NULL_WIN,
      "OpenRouter",
      getString("pref-openrouter-paste-code"),
      input,
      null,
      {},
    );
    if (!ok) return;
    code = (input.value || "").trim();
  }

  if (!code) {
    throw new Error("OpenRouter authorization code missing.");
  }
  const { key } = await OpenRouterAuth.exchangeCodeForKey({
    code,
    codeVerifier: pkce.verifier,
  });
  await setProviderApiKey({ providerId: "openrouter", apiKey: key });
  OpenRouterAuth.markOAuthKey();
}

/**
 * Google OAuth sign-in (advanced, official route): requires the user's own
 * GCP Desktop client id (Settings → AI Models → Google). Loopback + PKCE
 * against accounts.google.com; on success the provider flips to
 * "google_auth" so request paths use the OAuth bearer token instead of an
 * API key. Logout flips it back and ConfigManager persists both states.
 */
async function loginWithGoogle(): Promise<void> {
  const clientId = GoogleAuth.getStoredClientId();
  if (!clientId) {
    throw new Error(
      "Google OAuth client id is not set — fill it in Settings → AI Models → Google first (a GCP Desktop app client with the Generative Language API enabled).",
    );
  }
  const pkce = await createPkcePair();
  const state = randomState();
  const loopback = await startLoopbackServer();
  const loginUrl = GoogleAuth.buildLoginUrl({
    clientId,
    redirectUri: loopback.redirectUri,
    state,
    codeChallenge: pkce.challenge,
  });
  Zotero.launchURL(loginUrl);
  const ok = Services.prompt.confirm(
    (Zotero as any).NULL_WIN,
    "Google",
    getString("pref-oauth-loopback-wait"),
  );
  if (!ok) {
    loopback.close();
    return;
  }
  const params = await loopback.waitForCallback(180_000);
  const error = params.get("error");
  if (error) {
    throw new Error(`Google authorization failed: ${error}`);
  }
  if (params.get("state") !== state) {
    throw new Error("OAuth state mismatch — aborting to prevent CSRF.");
  }
  const code = params.get("code");
  if (!code) {
    throw new Error("Google callback missing authorization code.");
  }
  await GoogleAuth.exchangeCodeForTokens({
    code,
    codeVerifier: pkce.verifier,
    redirectUri: loopback.redirectUri,
    clientId,
  });
  const prov = ConfigManager.getProvider("google");
  if (prov) {
    prov.authMode = "google_auth";
    ConfigManager.updateProvider(prov);
  }
}

export function buildLeaderoAPI(): LeaderoAPI {
  return {
    chat: {
      listSessions: async (soulId?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.listSessions(soulId);
      },
      listSessionsPaged: async (
        soulId?: string,
        opts?: { limit?: number; offset?: number },
      ) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.listSessionsPaged(soulId, opts);
      },
      createSession: async (
        soulId: string,
        context?: Record<string, any>,
        id?: string,
      ) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.createSession(soulId, undefined, context, id);
      },
      deleteSession: async (id: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.deleteSession(id);
      },
      getMessages: async (sessionId: string) => {
        await chatHistoryStore.initialize();
        // 200 (not default 50) so long conversations retain recent context.
        // The conversation-level token budget is enforced downstream by
        // auto-compact; this just widens the candidate pool.
        return chatHistoryStore.getMessages(sessionId, 200);
      },
      searchSessions: async (query: string, soulId?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.searchSessionsWithSnippets(query, soulId);
      },
      updateSessionTitle: async (id: string, title: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.updateSessionTitle(id, title);
      },
      addMessage: async (
        sessionId: string,
        soulId: string,
        role: "user" | "assistant" | "system" | "error",
        content: string,
        metadata?: any,
      ) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.addMessage(
          sessionId,
          soulId,
          role,
          content,
          metadata,
        );
      },
      clearSessionMessages: async (sessionId: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.clearSessionMessages(sessionId);
      },
      updateMessage: async (id: string, newContent: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.updateMessage(id, newContent);
      },
      searchMessages: async (sessionId: string, query: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.searchMessagesAdvanced({ query, sessionId });
      },
      findLatestSessionByItemId: async (itemId: number, soulId?: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.findLatestSessionByItemId(itemId, soulId);
      },
      clearAllHistory: async () => {
        await chatHistoryStore.initialize();
        await chatHistoryStore.clearAllHistory();
        return { success: true };
      },
      exportAllHistory: async () => {
        await chatHistoryStore.initialize();
        // 返回 JSON 字符串让 React 端走 FileSaver 或复用 host saveFile bridge。
        // 注：原生实现（prefsEventHandler.ts:97-107）直接在 host 侧调 saveFile + putContentsAsync，
        // 这里也保留 host 侧写盘逻辑，直接返回成功/失败。
        const { saveFile } = await import("../utils/filePicker");
        const exported = await chatHistoryStore.exportAllSessions("", "json");
        const filePath = await saveFile({
          title: getString("pref-chat-export-history" as FluentMessageId),
          defaultName: `leadero-chat-export-${new Date().toISOString().slice(0, 10)}.json`,
          filters: [{ name: "JSON", extensions: ["json"] }],
        });
        if (filePath) {
          const output = (Zotero as any).File.pathToFile(filePath as string);
          await (Zotero as any).File.putContentsAsync(output, exported);
          return { success: true, path: filePath as string };
        }
        return { success: false, cancelled: true };
      },
    },
    agent: {
      execute: async (input: any) => {
        // TODO: external API callers have no sessionId context; route to main engine.
        // Chat execution goes through sendMessage handler → factory.create(sid).
        return agentEngineFactory.getMain().execute(input);
      },
      cancelExecution: () => {
        // External cancel has no sid context — stop all per-session engines.
        agentEngineFactory.cancelAll();
      },
      listAgents: async () => {
        const { default: AgentRouter } =
          await import("../core/routing/AgentRouter");
        await AgentRouter.initialize();
        return AgentRouter.listUserAgents();
      },
      addAgent: async (config: any) => {
        const { default: AgentRouter } =
          await import("../core/routing/AgentRouter");
        await AgentRouter.initialize();
        await AgentRouter.addAgent(config);
      },
      removeAgent: async (id: string) => {
        const { default: AgentRouter } =
          await import("../core/routing/AgentRouter");
        await AgentRouter.initialize();
        await AgentRouter.removeAgent(id);
      },
      updateAgent: async (id: string, patch: any) => {
        const { default: AgentRouter } =
          await import("../core/routing/AgentRouter");
        await AgentRouter.initialize();
        const result = await AgentRouter.updateAgent(id, patch);
        return !!result;
      },
    },
    auth: {
      getOAuthStatus: (providerId: string) => {
        const provider = ConfigManager.getProvider(providerId);
        return Promise.resolve({
          loggedIn: isProviderOAuthActive(provider || {}),
        });
      },
      loginOAuth: async (providerId: string) => {
        const provider = ConfigManager.getProvider(providerId);
        if (!provider) return;
        const authMode = (provider.authMode ||
          getProviderAuthMode(providerId)) as AuthMode;
        if (providerId === "openrouter" && authMode === "api_key") {
          await loginWithOpenRouter();
        } else if (providerId === "google") {
          await loginWithGoogle();
        } else if (authMode === "copilot_auth") {
          const device = await CopilotAuth.startDeviceFlow();
          Zotero.launchURL(device.verification_uri);
          const ok = Services.prompt.confirm(
            (Zotero as any).NULL_WIN,
            "GitHub Copilot",
            getString("pref-copilot-device-code", {
              args: { code: device.user_code },
            }),
          );
          if (!ok) return;
          const cancelled = { value: false };
          const result = await CopilotAuth.pollDeviceAuth({
            deviceCode: device.device_code,
            interval: device.interval,
            expiresIn: device.expires_in,
            cancelled,
          });
          CopilotAuth.setStoredGithubToken(result);
          await CopilotAuth.getValidJwt();
        } else if (authMode === "codex_auth") {
          const device = await CodexAuth.startDeviceFlow();
          Zotero.launchURL(device.verification_uri);
          const ok = Services.prompt.confirm(
            (Zotero as any).NULL_WIN,
            "Codex (ChatGPT)",
            getString("pref-codex-device-code", {
              args: { code: device.user_code },
            }),
          );
          if (!ok) return;
          const cancelled = { value: false };
          const _result = await CodexAuth.pollDeviceAuth({
            deviceAuthId: device.device_auth_id,
            userCode: device.user_code,
            interval: device.interval,
            expiresIn: device.expires_in,
            cancelled,
          });
          await CodexAuth.getValidAccessToken();
        } else if (authMode === "huggingface_auth") {
          if (!HuggingFaceAuth.hasRegisteredClient()) {
            throw new Error(
              "HuggingFace OAuth client id is not configured — register the LeadeRo app (huggingface.co/settings/oauth) and fill HF_CLIENT_ID in HuggingFaceAuth.ts.",
            );
          }
          const pkce = await createPkcePair();
          const state = randomState();
          const loopback = await startLoopbackServer();
          const loginUrl = HuggingFaceAuth.buildLoginUrl({
            redirectUri: loopback.redirectUri,
            state,
            codeChallenge: pkce.challenge,
          });
          Zotero.launchURL(loginUrl);
          const ok = Services.prompt.confirm(
            (Zotero as any).NULL_WIN,
            "HuggingFace",
            getString("pref-oauth-loopback-wait"),
          );
          if (!ok) {
            loopback.close();
            return;
          }
          const params = await loopback.waitForCallback(180_000);
          const error = params.get("error");
          if (error) {
            throw new Error(`HuggingFace authorization failed: ${error}`);
          }
          if (params.get("state") !== state) {
            throw new Error("OAuth state mismatch — aborting to prevent CSRF.");
          }
          const code = params.get("code");
          if (!code) {
            throw new Error("HuggingFace callback missing authorization code.");
          }
          await HuggingFaceAuth.exchangeCodeForTokens({
            code,
            codeVerifier: pkce.verifier,
            redirectUri: loopback.redirectUri,
          });
        }
      },
      logoutOAuth: async (providerId: string) => {
        const provider = ConfigManager.getProvider(providerId);
        if (!provider) return;
        const authMode = (provider.authMode ||
          getProviderAuthMode(providerId)) as AuthMode;
        if (authMode === "copilot_auth") {
          CopilotAuth.clearStoredGithubToken();
          CopilotAuth.clearJwtCache();
        } else if (authMode === "codex_auth") {
          CodexAuth.clearStoredTokens();
          CodexAuth.clearTokenCache();
        } else if (authMode === "huggingface_auth") {
          HuggingFaceAuth.clearStoredTokens();
          HuggingFaceAuth.clearTokenCache();
        } else if (providerId === "openrouter" && authMode === "api_key") {
          OpenRouterAuth.clearOAuthKey();
          await setProviderApiKey({ providerId: "openrouter", apiKey: "" });
        } else if (providerId === "google") {
          GoogleAuth.clearStoredTokens();
          GoogleAuth.clearTokenCache();
          // Back to plain API-key mode; ConfigManager persists the flip.
          const prov = ConfigManager.getProvider("google");
          if (prov) {
            prov.authMode = "api_key";
            ConfigManager.updateProvider(prov);
          }
        }
      },
    },
    research: {
      start: async (config: any, onProgress?: any) => {
        const engine = PipelineEngine.getInstance();
        // Double gate: sync flag + async isRunning(). The sync flag closes the
        // TOCTOU window between two rapid calls both observing isRunning()==false
        // before either has claimed the engine. Entry sets true synchronously;
        // every exit clears. HubWindowBridge uses the same pattern.
        if (_researchInProgress || engine.isRunning()) {
          return {
            sessionId: "",
            report: null,
            critique: null,
            paused: false,
            rejected: "already_running",
          };
        }
        _researchInProgress = true;
        try {
          // Select preset by config.pipelineType (default: research-task for
          // backward compat). 'bias-audit' runs the Anchor-Probe anti-hallucination
          // audit pipeline.
          const pipelineType = config?.pipelineType || "research-task";
          const preset =
            pipelineType === "bias-audit"
              ? (await import("../core/pipeline/presets/bias-audit"))
                  .biasAuditPreset
              : (await import("../core/pipeline/presets/research-task"))
                  .researchTaskPreset;
          const result = await engine.startPipeline(preset, config, onProgress);
          return {
            sessionId: result.sessionId,
            report: result.data?.report || null,
            critique: null,
            paused: result.paused ?? false,
            rejected: result.rejected ? "rejected" : undefined,
          };
        } catch (_e) {
          return {
            sessionId: "",
            report: null,
            critique: null,
            paused: false,
            rejected: "error",
          };
        } finally {
          _researchInProgress = false;
        }
      },
      cancel: (sessionId?: string) => {
        PipelineEngine.getInstance().cancel(sessionId);
      },
      resume: async (sessionId: string, onProgress?: any) => {
        // Same double-gate as start(). resume can also be triggered twice in
        // the isRunning() async window.
        if (_researchInProgress) {
          return {
            sessionId: "",
            report: null,
            critique: null,
            paused: false,
            rejected: "already_running",
          };
        }
        _researchInProgress = true;
        try {
          const result = await PipelineEngine.getInstance().resumePipeline(
            sessionId,
            onProgress,
          );
          return {
            sessionId: result.sessionId,
            report: result.data?.report || null,
            critique: null,
            paused: result.paused ?? false,
            rejected: result.rejected ? "rejected" : undefined,
          };
        } finally {
          _researchInProgress = false;
        }
      },
      listPausedSessions: async () => {
        const sessions = await listSessions("research-task");
        return sessions.filter(
          (s: any) => s.status === "paused" || s.status === "executing",
        );
      },
      deleteSession: async (sessionId: string) => {
        return deleteSession(sessionId);
      },
      listSessionCheckpoints: async (sessionId: string) => {
        const { listSessionCheckpoints } = await import("../core/pipeline/PipelinePersistence");
        return listSessionCheckpoints(sessionId);
      },
      loadInterventions: async (sessionId: string) => {
        const { AgentInterruptManager } = await import("../core/agent/AgentInterruptManager");
        return AgentInterruptManager.getInstance().loadInterventions(sessionId);
      },
      resolveInterrupt: async (interruptId: string, decision: any) => {
        const { AgentInterruptManager } = await import("../core/agent/AgentInterruptManager");
        AgentInterruptManager.getInstance().resolve(interruptId, decision);
      },
    },
    soul: {
      list: async () => {
        await SoulManager.initialize();
        return SoulManager.listVisibleSouls();
      },
      getActive: () => {
        return SoulManager.getActiveSoulId();
      },
      switchSoul: (id: string) => {
        return SoulManager.switchSoul(id);
      },
    },
    session: {
      getSession: async (id: string) => {
        await chatHistoryStore.initialize();
        const sessions = await chatHistoryStore.listSessions();
        return sessions.find((s: any) => s.id === id) || null;
      },
      toggleSessionPin: async (id: string) => {
        await chatHistoryStore.initialize();
        return chatHistoryStore.toggleSessionPin(id);
      },
    },
    config: {
      getAllProviders: async () => {
        return ConfigManager.getAllProviders().map((p) => ({
          id: p.id,
          name: p.name,
          type: p.adapter as string,
          adapter: p.adapter as string,
        }));
      },
      getModelsByProvider: async (providerId: string) => {
        return ConfigManager.getModelsByProvider(providerId).map((m) => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
        }));
      },
      getModelForFeature: (feature: string) => {
        return ConfigManager.getModelForFeature(feature as any);
      },
      setModelForFeature: (feature: string, modelId: string) => {
        ConfigManager.setModelForFeature(feature as any, modelId);
      },
      testApiKey: async (providerId: string, apiKey: string) => {
        const provider = ConfigManager.getProvider(providerId);
        if (!provider) return { success: false, error: "Provider not found" };
        try {
          const baseUrl = provider.baseUrl.replace(/\/+$/, "");
          // OpenAI-compatible: use /models endpoint to validate key
          if (provider.adapter === "openai") {
            await Zotero.HTTP.request("GET" as any, `${baseUrl}/models`, {
              headers: { Authorization: `Bearer ${apiKey}` },
              responseType: "text",
              timeout: 15000,
            });
            return { success: true };
          }
          // Anthropic: use /messages with minimal payload to validate key
          if (provider.adapter === "anthropic") {
            await Zotero.HTTP.request("POST" as any, `${baseUrl}/v1/messages`, {
              headers: {
                "x-api-key": apiKey,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: "claude-sonnet-4-20250514",
                max_tokens: 1,
                messages: [{ role: "user", content: "hi" }],
              }),
              responseType: "text",
              timeout: 15000,
            });
            return { success: true };
          }
          // Google: use minimal request to validate key
          if (provider.adapter === "google") {
            await Zotero.HTTP.request(
              "GET" as any,
              `${baseUrl}/v1beta/models?key=${apiKey}`,
              {
                responseType: "text",
                timeout: 15000,
              },
            );
            return { success: true };
          }
          return { success: false, error: "Unsupported provider adapter" };
        } catch (err: any) {
          const msg = toErrorMessage(err);
          // Auth errors indicate the request reached the server (key is wrong)
          // Network errors mean we can't reach the server at all
          if (msg.includes("401") || msg.includes("403")) {
            return { success: false, error: "Invalid API key" };
          }
          return { success: false, error: msg.slice(0, 120) };
        }
      },
      setApiKeyForProvider: (providerId: string, apiKey: string) => {
        const provider = ConfigManager.getProvider(providerId);
        if (!provider) return;
        provider.apiKey = apiKey;
        ConfigManager.updateProvider(provider);
      },
      openPreferences: () => {
        // Native prefs pane retired — settings live in the Hub. Open the Hub
        // window and deep-link to Settings → AI Models (the chat no-model
        // banner's destination: wizard + feature assignments live there).
        import("../ui/hub/HubWindowManager").then(({ hubWindowManager }) => {
          hubWindowManager.openHub().then(() => {
            hubWindowManager.getBridge()?.setActiveTab("settings", false, "ai-models");
          });
        });
      },
      // === Hub Settings Phase 1 extensions ===
      getAllProvidersFull: async () => {
        return ConfigManager.getAllProviders().map((p) => ({
          id: p.id,
          name: p.name,
          adapter: p.adapter as string,
          baseUrl: p.baseUrl,
          apiKey: p.apiKey,
          isPreset: p.isPreset,
          authMode: p.authMode as string | undefined,
          recommendedModels: p.recommendedModels,
        }));
      },
      getAllModelsFull: async () => {
        return ConfigManager.getAllModels().map((m) => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
          providerId: m.providerId,
          temperature: m.temperature,
          contextWindow: m.contextWindow,
          thinkingEnabled: m.thinkingEnabled,
          maxOutputTokens: m.maxOutputTokens,
          capabilities: m.capabilities,
        }));
      },
      getModelsByCapability: async (feature: string) => {
        return ConfigManager.getModelsByCapability(feature as any).map((m) => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
          providerId: m.providerId,
        }));
      },
      removeModel: (modelId: string) => {
        ConfigManager.removeModel(modelId);
      },
      removeProvider: (providerId: string) => {
        ConfigManager.removeProvider(providerId);
      },
      updateProvider: (provider: {
        id: string;
        name: string;
        adapter: string;
        baseUrl: string;
        apiKey: string;
        isPreset: boolean;
        authMode?: string;
        recommendedModels?: string[];
      }) => {
        const existing = ConfigManager.getProvider(provider.id);
        if (!existing) return;
        Object.assign(existing, provider);
        ConfigManager.updateProvider(existing);
      },
    },
    model: {
      list: async () => {
        return ConfigManager.getAllModels().map((m) => ({
          id: m.id,
          name: m.name,
          modelId: m.modelId,
          providerId: m.providerId,
        }));
      },
    },
    tools: {
      list: async () => {
        const toolManager = (await import("../core/tool/ToolManager")).default;
        await toolManager.initialize();
        return toolManager.listToolbarTools().map((s: any) => ({
          id: s.id,
          name: s.name,
          description: s.description,
          category: s.category || "custom",
          enabled: toolManager.isToolEnabled(s.id),
        }));
      },
    },
    prompts: {
      list: async () => {
        const mgr = (await import("../core/prompt/PromptTemplateManager"))
          .default;
        await mgr.initialize();
        return mgr.listTemplates().map((t) => ({
          id: t.id,
          name: t.name,
          description: t.description,
          category: t.category,
          content: t.content,
        }));
      },
    },
    render: {
      markdownToHtml: (text: string) => markdownToHtml(text),
      renderLatex: (html: string) =>
        MathRenderer.getInstance().renderText(html),
      renderMermaidAsync: (content: string) =>
        DiagramRenderer.getInstance().renderTextAsync(content),
      renderDiagram: (content: string) =>
        DiagramRenderer.getInstance().renderDiagram(content),
      isMathReady: () => MathRenderer.getInstance().isReady(),
      isDiagramReady: () => DiagramRenderer.getInstance().isReady(),
      /**
       * Batch-resolve in-text citations for a set of itemIds in one CSL engine pass.
       * Used by the chat/report renderer to show real CSL in-text citations (APA / IEEE /
       * GB/T 7714 …) instead of the hardcoded `[N]`. See CiteManager.resolveCitations.
       */
      citations: async (itemIds: number[], style: string = "apa") => {
        const ids = Array.isArray(itemIds)
          ? itemIds.filter((n): n is number => typeof n === "number")
          : [];
        if (ids.length === 0) return {};
        const citeManager = (await import("../core/citation/CiteManager"))
          .default;
        return citeManager.resolveCitations(ids, style || "apa");
      },
    },
    citations: {
      /**
       * Resolve an "(Author, Year)" in-text citation click to library item(s).
       * Returns { matchType: 'single'|'multi'|'none', matches: [...] } so the
       * React layer can navigate directly or show a disambiguation picker.
       * See core/citation/AuthorYearResolver.
       */
      resolveAuthorYear: async (author: string, year: string) => {
        if (typeof author !== "string" || typeof year !== "string") {
          return { matchType: "none", matches: [] };
        }
        const { resolveAuthorYear } =
          await import("../core/citation/AuthorYearResolver");
        return resolveAuthorYear(author, year);
      },
    },
    zotero: {
      getSelectedItems: () => {
        try {
          const items = Zotero.getActiveZoteroPane()?.getSelectedItems() || [];
          return items.map((item: any) => ({
            id: item.id,
            title: item.getDisplayTitle(),
            data: item.toJSON(),
          }));
        } catch {
          // Zotero integration: return [] on failure
          return [];
        }
      },
      saveNote: async (content: string, parentId?: number) => {
        const note = new (Zotero as any).Item("note");
        note.setNote(noteMarkdownToHtml(content));
        if (parentId) {
          note.parentID = parentId;
        }
        await note.saveTx();
        return { id: note.id };
      },
      /** Fetch lightweight metadata for a single item by ID.
       *  Used by handleCopyMessage to resolve [[itemId:N]] markers.
       *  Delegates to fetchItemInfo (src/bridge/itemInfo.ts) for testability. */
      getItemInfo: (id: number) => fetchItemInfo(id, Zotero.Items),
      searchLibrary: async (query: string, maxResults = 20) => {
        const s = new Zotero.Search();
        s.addCondition("quicksearch-titleCreatorYear", "contains", query);
        s.addCondition("itemType", "isNot", "attachment");
        s.addCondition("itemType", "isNot", "note");
        const ids = await s.search();
        const results: Array<{
          id: number;
          title: string;
          firstCreator: string;
          date: string;
          itemType: string;
        }> = [];
        for (const id of ids.slice(0, maxResults)) {
          const item = Zotero.Items.get(id);
          if (!item) continue;
          results.push({
            id: item.id,
            title: item.getField("title") || "",
            firstCreator: item.getField("firstCreator") || "",
            date: item.getField("date") || "",
            itemType: item.itemType || "",
          });
        }
        return results;
      },
      getCollections: async () => {
        const cols = await (Zotero as any).Collections.getByLibrary(
          (Zotero as any).Libraries.userLibraryID,
        );
        return (cols || []).map((c: any) => ({
          id: c.id,
          name: c.name,
          itemCount: c.getChildItems?.()?.length ?? 0,
          parentId: c.parentID ?? null,
        }));
      },
      getTags: async () => {
        const tags = await (Zotero as any).Tags.getByLibrary(
          (Zotero as any).Libraries.userLibraryID,
        );
        return (tags || []).map((t: any) => ({
          name: t.name,
          count: t.attachCount ?? 0,
        }));
      },
    },
    prefs: {
      get: (key: string) => getPrefDynamic(key),
      setDynamic: (key: string, value: any) => setPrefDynamic(key, value),
      getDynamic: (key: string) => getPrefDynamic(key),
    },
    /**
     * settings — Hub Settings 专用命名空间。
     *
     * 把 Hub 里 pref 写入的副作用（health check / PDF 缓存清理 / ConfigManager
     * 内存刷新 / 跨窗口广播）收拢在 hubPrefWriter 模块，避免 HubWindowBridge
     * case 堆砌业务逻辑。读取操作走 prefs.getDynamic / config.* 即可。
     */
    settings: {
      setApiKey: (payload: {
        group: string;
        key: string;
        value: string;
        clearsPdfCache?: boolean;
      }) => hubPrefWriter.setApiKey(payload),
      setProviderApiKey: (payload: { providerId: string; apiKey: string }) =>
        hubPrefWriter.setProviderApiKey(payload),
      setGlobalParam: (key: string, value: any) =>
        hubPrefWriter.setGlobalParam(key, value),
      setGlobalParams: (entries: { key: string; value: any }[]) =>
        hubPrefWriter.setGlobalParams(entries),
      setModelParam: (payload: {
        modelId: string;
        field: string;
        value: any;
      }) => hubPrefWriter.setModelParam(payload),
      setFeatureModel: (payload: { feature: string; modelId: string }) =>
        hubPrefWriter.setFeatureModel(payload),
      setAutoAnalyzerParam: (key: string, value: any) =>
        hubPrefWriter.setAutoAnalyzerParam(key, value),
      setAutoActionsParam: (key: string, value: any) =>
        hubPrefWriter.setAutoActionsParam(key, value),
      setBrainParam: (key: string, value: any) =>
        hubPrefWriter.setBrainParam(key, value),
      setPromptDir: (path: string) => hubPrefWriter.setPromptDir(path),
      setToolsDisabled: (disabledIds: string[]) =>
        hubPrefWriter.setToolsDisabled(disabledIds),
      /** Return the CSL styles installed in this Zotero (for the citation-style dropdown). */
      getCitationStyles: async () => {
        try {
          const citeManager = (await import("../core/citation/CiteManager"))
            .default;
          const styles = await citeManager.getAvailableStyles();
          return styles.map((s) => ({
            value: s.id,
            label: s.title || s.name || s.id,
          }));
        } catch {
          // Zotero integration: return null on failure
          return null;
        }
      },
      updateShortcut: (id: string, newKey: string) =>
        hubPrefWriter.updateShortcut(id, newKey),
      resetShortcut: (id: string) => hubPrefWriter.resetShortcut(id),
      resetAllShortcuts: () => hubPrefWriter.resetAllShortcuts(),
      embedding: {
        listDownloadedModels: () =>
          hubPrefWriter.listDownloadedEmbeddingModels(),
      },
      javaRuntime: {
        status: () => hubPrefWriter.getJavaRuntimeStatus(),
        install: () => hubPrefWriter.installJavaRuntime(),
      },
      mineruHealth: {
        check: () => checkMinerUHealth(),
      },
    },
    cost: {
      getTotal: (sessionId: string) => {
        return costTracker.getTotal(sessionId);
      },
    },
    locale: {
      getString: (key: string, args?: Record<string, unknown>) => {
        if (args) return getString(key as FluentMessageId, { args });
        return getString(key as FluentMessageId);
      },
      formatRelativeTime: (ts: number) => formatRelativeTime(ts),
      /** BCP47 locale tag for Intl formatters (iframe cannot read Zotero.locale). */
      getLocale: () =>
        typeof Zotero !== "undefined" && Zotero.locale
          ? Zotero.locale
          : "en-US",
    },
    progress: {
      subscribe: (callback: (event: any) => void) => {
        return progressTracker.subscribe(callback);
      },
    },
    image: {
      saveToFile: async (content: string, filename: string) => {
        return exportToFile(content, filename, [FileFilters.Images]);
      },
      openInSystem: async (content: string, ext: string) => {
        // Remote URL: open directly without temp file
        if (content.startsWith("http://") || content.startsWith("https://")) {
          (window as any).Zotero?.launchURL?.(content);
          return;
        }

        const IOUtils = (globalThis as any).IOUtils;
        const PathUtils = (globalThis as any).PathUtils;
        if (!IOUtils || !PathUtils) return;
        const tmpPath = PathUtils.join(
          PathUtils.tempDir,
          `leadero-img-${Date.now()}.${ext}`,
        );
        const isSvg =
          ext === "svg" || content.trim().toLowerCase().startsWith("<svg");
        if (isSvg) {
          await IOUtils.writeUTF8(tmpPath, content);
        } else if (content.startsWith("data:")) {
          // Data URI: extract and decode base64
          const commaIdx = content.indexOf(",");
          const b64 = commaIdx !== -1 ? content.slice(commaIdx + 1) : "";
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++)
            bytes[i] = binary.charCodeAt(i);
          await IOUtils.write(tmpPath, bytes);
        } else {
          // Raw binary content (pre-decoded)
          try {
            const bytes = new Uint8Array(content.length);
            for (let i = 0; i < content.length; i++)
              bytes[i] = content.charCodeAt(i);
            await IOUtils.write(tmpPath, bytes);
          } catch {
            // Zotero integration: fallback to UTF-8 write
            await IOUtils.writeUTF8(tmpPath, content);
          }
        }
        (window as any).Zotero?.launchURL?.(`file://${tmpPath}`);
      },
    },
    note: {
      listVersions: async (noteId: number, limit?: number) => {
        await noteVersionStore.initialize();
        return noteVersionStore.listVersions(noteId, limit);
      },
      getVersion: async (versionId: number) => {
        await noteVersionStore.initialize();
        return noteVersionStore.getVersion(versionId);
      },
      restoreVersion: async (versionId: number) => {
        await noteVersionStore.initialize();
        return noteVersionStore.restoreVersion(versionId);
      },
    } as any,
    translate: {
      translateText: async (args: {
        text: string;
        targetLanguage: string;
        sourceLanguage?: string;
      }) => {
        const { text, sourceLanguage } = args;
        const targetLanguage = args.targetLanguage || Zotero.locale || "zh-CN";

        if (!text || text.trim().length === 0) {
          return { success: false, error: "empty-text" };
        }

        const maxChars =
          (getPrefDynamic("translate.maxChars") as number) ?? 10000;
        let truncated = false;
        let processingText = text;
        if (maxChars > 0 && text.length > maxChars) {
          processingText = truncate(text, maxChars);
          truncated = true;
        }

        try {
          const translate = createTranslator(targetLanguage, sourceLanguage);
          const result = await translate(
            processingText,
            targetLanguage,
            sourceLanguage,
          );
          return {
            success: true,
            translatedText: result,
            truncated,
          };
        } catch (error: any) {
          const msg = error?.message || String(error);
          if (
            msg.includes("quota") ||
            msg.includes("rate limit") ||
            msg.includes("billing")
          ) {
            return { success: false, error: "ai-quota-exceeded" };
          }
          if (msg.includes("not configured") || msg.includes("api key")) {
            return { success: false, error: "ai-not-configured" };
          }
          return { success: false, error: msg };
        }
      },
    },
    brain: {
      getStats: async () => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.getStats();
      },
      getCoverageMatrix: async () => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.getCoverageMatrix();
      },
      getUnifiedCoverage: async () => {
        // C18 unified coverage: Brain (domain × level) + Discovery (domain × entity_type)
        // + Citation (network density stats by edge type).
        // All fetched in parallel; each may be empty/null if that subsystem is unused.
        const { default: brainStore } =
          await import("../core/brain/AcademicBrainStore");
        const { default: domainStore } =
          await import("../core/discovery/DomainEntityStore");
        const { default: relationManager } =
          await import("../core/relations/RelationManager");
        const [brain, discovery, citation] = await Promise.all([
          brainStore.getCoverageMatrix().catch(() => {
            // best-effort: Brain 子系统未初始化时返回 null，前端显示空态
            return null;
          }),
          domainStore.getCoverageMatrix().catch(() => {
            // best-effort: Discovery 子系统未初始化时返回 null
            return null;
          }),
          relationManager.getCoverageStats().catch(() => {
            // best-effort: Citation 关系未加载时返回 null
            return null;
          }),
        ]);
        return { brain, discovery, citation };
      },
      searchKnowledge: async (
        query: string,
        filters: Record<string, any>,
        page: number,
        pageSize: number,
      ) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.searchKnowledge(query, filters, page, pageSize);
      },
      getConcept: async (id: number) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.getKnowledge(id);
      },
      deleteKnowledge: async (ids: number[]) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        await store.deleteKnowledge(ids);
        return { success: true };
      },
      setHidden: async (id: number, hidden: boolean) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        await store.setHidden(id, hidden);
        return { success: true };
      },
      getNetwork: async (
        seedConcepts: string[],
        depth?: number,
        maxNodes?: number,
      ) => {
        const { default: relationBuilder } =
          await import("../core/brain/RelationBuilder");
        return relationBuilder.expandNetwork(
          seedConcepts,
          depth ?? 2,
          maxNodes ?? 30,
        );
      },
      exportKnowledge: async (ids?: number[], format?: string) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.exportKnowledge(ids, (format || "json") as "json" | "csv");
      },
      getAllDomains: async () => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.getAllDomains();
      },
      getTopConcepts: async (limit?: number) => {
        const { default: store } =
          await import("../core/brain/AcademicBrainStore");
        return store.getTopConcepts(limit || 20);
      },
    },
    citation: {
      resolve: async (itemId: number, force?: boolean) => {
        const { default: resolver } =
          await import("../core/citation/CitationResolver");
        return resolver.resolve(itemId, force);
      },
      buildGraph: async (itemId: number, depth?: number) => {
        const { default: builder } =
          await import("../core/citation/CitationGraphBuilder");
        return builder.buildGraph(itemId, depth ?? 2);
      },
      buildCollectionGraph: async (itemIds: number[], depth?: number) => {
        const { default: builder } =
          await import("../core/citation/CitationGraphBuilder");
        return builder.buildCollectionGraph(itemIds, depth ?? 2);
      },
      buildScopedGraph: async (scope: any, options?: any) => {
        const { default: builder } =
          await import("../core/citation/CitationGraphBuilder");
        return builder.buildScopedGraph(scope, options);
      },
      buildBibliometricGraph: async (scope: any, options?: any) => {
        const { default: builder } =
          await import("../core/citation/BibliometricGraphBuilder");
        return builder.build(scope, options);
      },
      exportBibliometricGraphVOSviewer: async (scope: any, options?: any) => {
        const { default: builder } =
          await import("../core/citation/BibliometricGraphBuilder");
        return builder.exportToVOSviewerJSON(scope, options);
      },
    },
    tasks: {
      list: async () => taskRegistry.listAll(),
      subscribe: (callback: (event: any) => void) =>
        taskRegistry.subscribe(callback),
      cancel: async (taskId: string) => {
        const { getDefaultOrchestrator } =
          await import("../core/agent/AgentOrchestrator");
        return getDefaultOrchestrator(taskRegistry).cancel(taskId);
      },
      markNotified: async (taskId: string) => {
        taskRegistry.update(taskId, { notified: true });
        return { marked: true };
      },
    },
    taskContext: {
      // X3 lightweight research-context container (scale-aware, loose binding)
      list: async (status?: "active" | "closed" | "archived") => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        return store.list(status);
      },
      create: async (label: string, scale?: string, description?: string) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        return store.create({ label, scale: scale as any, description });
      },
      get: async (contextId: string) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        return store.get(contextId);
      },
      addLink: async (
        contextId: string,
        kind: string,
        entityId: string | number,
        role?: string,
      ) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        await store.addLink({ contextId, kind: kind as any, entityId, role });
        return { success: true };
      },
      removeLink: async (
        contextId: string,
        kind: string,
        entityId: string | number,
      ) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        await store.removeLink(contextId, kind as any, entityId);
        return { success: true };
      },
      findByEntity: async (kind: string, entityId: string | number) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        return store.findByEntity(kind as any, entityId);
      },
      updateStatus: async (contextId: string, status: string) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        await store.updateStatus(contextId, status as any);
        return { success: true };
      },
      delete: async (contextId: string) => {
        const { default: store } =
          await import("../core/task/TaskContextStore");
        await store.init();
        await store.delete(contextId);
        return { success: true };
      },
    },
    protocol: {
      list: async (filter?: any) => {
        return ProtocolStore.list(filter || {});
      },
      get: async (id: string) => {
        return ProtocolStore.get(id);
      },
      create: async (data: any) => {
        return ProtocolStore.create(data);
      },
      update: async (id: string, changes: any, changeSummary?: string) => {
        return ProtocolStore.update(id, changes, changeSummary);
      },
      delete: async (id: string) => {
        await ProtocolStore.softDelete(id);
      },
    },
    pipeline: {
      list: async (filter?: any) => {
        return PipelineStore.list(filter || {});
      },
      get: async (id: string) => {
        return PipelineStore.get(id);
      },
      create: async (data: any) => {
        return PipelineStore.create(data);
      },
      update: async (id: string, markdown: string, changeSummary?: string) => {
        return PipelineStore.updateMarkdown(id, markdown, changeSummary);
      },
      delete: async (id: string) => {
        await PipelineStore.softDelete(id);
      },
      parseMarkdown: async (markdown: string) => {
        return parseMarkdown(markdown);
      },
      validate: async (markdown: string) => {
        return validateMarkdown(markdown);
      },
    },
    datasource: {
      /**
       * Open native file picker, return absolute path(s) of selected file(s).
       * Returns null if user cancels.
       */
      pickFile: async (opts?: {
        title?: string;
        filters?: Array<{ name: string; extensions: string[] }>;
        multiple?: boolean;
      }) => {
        return openFile({
          title: opts?.title ?? "Select data file",
          filters: opts?.filters ?? [
            { name: "Data files", extensions: ["csv", "json", "txt"] },
          ],
          multiple: opts?.multiple ?? false,
        });
      },
    },
    crossDomain: {
      createSession: async (
        problem: string,
        hints?: Record<string, unknown>,
      ) => {
        const engine = CrossDomainEngine.getInstance();
        return engine.createSession(problem, hints);
      },
      startAnalysis: async (sessionId: string) => {
        const engine = CrossDomainEngine.getInstance();
        // Consume the async generator; dispatch each progress event via CustomEvent
        const gen = engine.runAnalysis(sessionId);
        for await (const progress of gen) {
          window.dispatchEvent(
            new CustomEvent("leadero:cross-domain-progress", {
              detail: progress,
            }),
          );
        }
        return { started: true };
      },
      sendMessage: async (sessionId: string, content: string) => {
        const engine = CrossDomainEngine.getInstance();
        const response = await engine.discuss(sessionId, content);
        return { content: response };
      },
      getSessions: () => CrossDomainEngine.getInstance().listSessions(),
      getSessionHistory: (sessionId: string) =>
        CrossDomainEngine.getInstance().getSessionHistory(sessionId),
      deleteSession: async (sessionId: string) => {
        await CrossDomainEngine.getInstance().deleteSession(sessionId);
        return { deleted: true };
      },
      saveEntity: async (sessionId: string, candidateId: string) => {
        const entityId = await CrossDomainEngine.getInstance().saveEntity(
          sessionId,
          candidateId,
        );
        return { entityId };
      },
    },
  };
}
