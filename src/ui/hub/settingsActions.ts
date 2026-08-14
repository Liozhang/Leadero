/**
 * settingsActions — Hub settings RPC handlers, registered by explicit map
 * (NOT appended to HubWindowBridge's giant switch; mirrors the
 * handleBrainMethod delegation convention and the bridge/handlers registry
 * style so bridge wiring stays declarative).
 *
 * These are the actions that previously existed ONLY behind the native XUL
 * pane (prefsEventHandler.ts) — migrating them here makes the Hub a complete
 * settings surface, which is the precondition for deleting the native pane.
 *
 * Confirmation semantics: destructive handlers are dumb executors; the React
 * side owns ConfirmDialog flows. data.resetAll additionally requires
 * payload.confirm === "RESET" host-side (defense in depth for a
 * branch-deleting operation).
 */

import { config } from "../../../package.json";
import { getPrefDynamic } from "../../utils/prefs";
import { getString } from "../../utils/locale";
import {
  checkAllReadiness,
  createDefaultReadinessContext,
} from "../../core/config/FeatureReadiness";
import {
  testProviderConnectivityCore,
  testModelConnectionCore,
} from "../../core/ai/ProviderConnectivity";
import { getProviderAuthMode } from "../../core/auth/providerAuthMode";
import ConfigManager from "../../utils/config/ConfigManager";
import { PRESET_PROVIDERS } from "../../types/provider";
import type { LoginType, InstitutionalConfig } from "../../core/metadata/PDFFinderInstitutional";

export interface SettingsActionContext {
  /** Fire a notification into the Hub iframe (progress events). */
  notify: (event: string, payload?: any) => void;
}

export interface SettingsActionResult {
  result: any;
  error: string | null;
}

type SettingsActionHandler = (payload: any, ctx: SettingsActionContext) => Promise<any>;

/** Backup group ids default = all groups except embeddings (heavy). */
async function selectedBackupGroups(): Promise<string[]> {
  const { TABLE_GROUPS } = await import("../../core/sync/WebDAVBackupManager");
  const all = Object.keys(TABLE_GROUPS);
  const saved = (getPrefDynamic("backup.selectedGroups") as string) || all.filter((g) => g !== "embeddings").join(",");
  return saved.split(",").filter(Boolean);
}

// ==================== Handlers ====================

const handlers: Record<string, SettingsActionHandler> = {
  // ── Quick-start wizard surface ──
  /** Preset provider templates for the wizard's provider picker. */
  "config.getPresetProviders": async () => {
    return PRESET_PROVIDERS.map((p) => ({
      id: p.id,
      name: p.name,
      adapter: p.adapter,
      baseUrl: p.baseUrl,
      authMode: p.authMode || "api_key",
      recommendedModels: p.recommendedModels ?? [],
    }));
  },

  /** Create a model under a provider (ConfigManager.addModel, bridge-exposed). */
  "config.addModel": async (payload) => {
    const modelId = String(payload?.modelId || "").trim();
    const providerId = String(payload?.providerId || "").trim();
    if (!modelId || !providerId) throw new Error("modelId and providerId required");
    ConfigManager.addModel({
      id: `${providerId}:${modelId}`,
      name: String(payload?.name || modelId),
      modelId,
      providerId,
      temperature: typeof payload?.temperature === "number" ? payload.temperature : 0.7,
      contextWindow: typeof payload?.contextWindow === "number" ? payload.contextWindow : 128000,
      thinkingEnabled: false,
      thinkingModel: "",
      capabilities: Array.isArray(payload?.capabilities) ? payload.capabilities : ["chat", "agent"],
    });
    return { success: true, id: `${providerId}:${modelId}` };
  },

  /** Models for a capability + verified flag (fallback → all models, unverified). */
  "config.getModelsByCapabilityFlagged": async (payload) => {
    const flagged = ConfigManager.getModelsByCapabilityFlagged(payload?.feature);
    return {
      models: flagged.models.map((m) => ({
        id: m.id,
        name: m.name,
        modelId: m.modelId,
      })),
      verified: flagged.verified,
    };
  },

  // ── Tool feature-gate report (settings tools list hints) ──
  "tools.gates": async () => {
    const { default: toolManager } = await import("../../core/tool/ToolManager");
    await toolManager.initialize();
    return toolManager.getFeatureGates();
  },

  // ── Readiness (FeatureReadiness RPC surface) ──
  "settings.readiness": async () => {
    return checkAllReadiness(createDefaultReadinessContext());
  },

  // ── MinerU daily quota (JSON state file, not a pref) ──
  "settings.mineru.quota": async () => {
    const { initMinerUQuotaStore, getPagesUsedToday } = await import("../../core/pdf/MinerUQuotaStore");
    await initMinerUQuotaStore();
    return { usedToday: getPagesUsedToday() };
  },

  // ── Provider connection test (wizard + model editor) ──
  "provider.testConnection": async (payload) => {
    const providerId = String(payload?.providerId || "");
    const provider = ConfigManager.getProvider(providerId);
    if (!provider) {
      throw new Error(`Provider not found: ${providerId}`);
    }
    const authMode = getProviderAuthMode(providerId);
    if (authMode !== "api_key") {
      // OAuth providers verify through their own flows; report untested.
      return { success: false, skipped: true, reason: "oauth" };
    }
    if (!provider.baseUrl) throw new Error("Missing base URL");
    if (!provider.apiKey) throw new Error("Missing API key");

    const models = ConfigManager.getModelsByProvider(providerId);
    const res = models.length > 0
      ? await testModelConnectionCore(provider.adapter, provider.baseUrl, provider.apiKey, models[0].modelId)
      : await testProviderConnectivityCore(provider.adapter, provider.baseUrl, provider.apiKey);

    if (res.success) {
      provider.testedAt = res.testedAt;
      ConfigManager.updateProvider(provider);
    }
    return res;
  },

  "backup.status": async () => {
    const backupManager = (await import("../../core/sync/WebDAVBackupManager")).default;
    return backupManager.getLastStatus();
  },

  // ── Brain knowledge ──
  "brain.exportKnowledge": async () => {
    const brainStore = (await import("../../core/brain/AcademicBrainStore")).default;
    const { saveFile } = await import("../../utils/filePicker");
    const exported = await brainStore.exportKnowledge(undefined, "json");
    const filePath = await saveFile({
      title: getString("pref-brain-export-title"),
      defaultName: `leadero-brain-export-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!filePath) return { success: false, path: null, cancelled: true };
    const output = Zotero.File.pathToFile(filePath as string);
    await Zotero.File.putContentsAsync(output, JSON.stringify(exported, null, 2));
    return { success: true, path: filePath, cancelled: false };
  },

  "brain.clearKnowledge": async () => {
    const brainStore = (await import("../../core/brain/AcademicBrainStore")).default;
    await brainStore.clearAll();
    return { cleared: true };
  },

  // ── Data management ──
  "data.clearCache": async () => {
    const AICache = (await import("../../core/cache/AICache")).default;
    AICache.clear();
    return { cleared: true };
  },

  "data.resetAll": async (payload) => {
    // Host-side guard: React already double-confirms; this ensures no caller
    // can drop every leadero_* table + pref branch without typed intent.
    if (payload?.confirm !== "RESET") {
      throw new Error("reset-requires-typed-confirm");
    }
    // Drop all leadero_* tables (forward-compatible: query sqlite_master;
    // LIKE pattern must use bindings per Zotero DB layer requirements)
    const tables = (await Zotero.DB.columnQueryAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE ?",
      ["leadero_%"],
    )) as string[] | null;
    if (tables) {
      for (const table of tables) {
        const trimmed = String(table).trim();
        if (!trimmed) continue;
        await Zotero.DB.queryAsync(`DROP TABLE IF EXISTS "${trimmed}"`);
      }
    }
    Services.prefs.deleteBranch(`${config.prefsPrefix}.`);
    return { reset: true };
  },

  // ── Chat history export (full, to file — clipboard export stays in
  //    bridge/handlers/session.ts handleExportChat).
  //    Shape matches ChatSection: {success, path, cancelled}. ──
  // ── Embedding model management ──
  "settings.embedding.download": async (payload, ctx) => {
    const downloadMgr = (await import("../../core/embedding/ModelDownloadManager")).default;
    const modelName = String(payload?.model || "");
    if (!modelName) throw new Error("model-required");
    const res = await downloadMgr.downloadModel(modelName, (progress) => {
      ctx.notify("settings.embedding.progress", { model: modelName, progress });
    });
    return res;
  },

  "settings.embedding.delete": async (payload) => {
    const downloadMgr = (await import("../../core/embedding/ModelDownloadManager")).default;
    const modelName = String(payload?.model || "");
    if (!modelName) throw new Error("model-required");
    await downloadMgr.deleteModel(modelName);
    return { deleted: modelName };
  },

  // ── Institutional access (WebVPN / CARSI / EZproxy) ──
  "institutional.status": async () => {
    const { institutionalManager } = await import("../../core/metadata/PDFFinderInstitutional");
    return {
      webvpn: institutionalManager.isLoggedIn("webvpn"),
      carsi: institutionalManager.isLoggedIn("carsi"),
      ezproxy: institutionalManager.isLoggedIn("ezproxy"),
    };
  },
};

// ==================== Dispatcher ====================

/** Method prefixes owned by this registry (unknown methods fall through). */
/** True when this registry owns the method (exact key match). */
export function isSettingsAction(method: string): boolean {
  return Object.prototype.hasOwnProperty.call(handlers, method);
}

/** Execute a registered settings action. Never throws — errors returned. */
export async function handleSettingsMethod(
  method: string,
  payload: any,
  ctx: SettingsActionContext,
): Promise<SettingsActionResult> {
  const handler = handlers[method];
  if (!handler) return { result: null, error: `Unknown settings method: ${method}` };
  try {
    return { result: await handler(payload, ctx), error: null };
  } catch (e: any) {
    return { result: null, error: e?.message || String(e) };
  }
}
