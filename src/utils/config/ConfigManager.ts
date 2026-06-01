/**
 * Configuration Manager for Leadero
 *
 * Dynamic provider/model system with three-tier architecture:
 * Provider (connection) -> Model (params) -> Feature Assignment
 *
 * @module utils/config/ConfigManager
 */

import { getPref, getPrefDynamic, setPrefDynamic } from '../../utils/prefs';
import type { AIFeature } from '../../types/config';
import type { ProviderConfig, ModelConfig } from '../../types/provider';
import { PRESET_PROVIDERS } from '../../types/provider';

export enum ConfigSource {
  PREFS = 'prefs',
  CLAUDE_CODE = 'claude_code',
  ENV_VAR = 'env_var',
  DEFAULT = 'default',
}

export interface ConfigValue<T = string> {
  value: T;
  source: ConfigSource;
}

interface ClaudeCodeSettings {
  env?: Record<string, string>;
  permissions?: {
    allow?: string[];
  };
  enabledPlugins?: Record<string, boolean>;
  [key: string]: unknown;
}

class ConfigManagerClass {
  private claudeCodeSettings: ClaudeCodeSettings | null = null;
  private claudeCodeSettingsLoaded = false;
  private environmentVars: Record<string, string> = {};
  private prefsLoaded = false;

  /** Dynamic provider/model storage */
  private providers: ProviderConfig[] = [];
  private models: ModelConfig[] = [];

  constructor() {
    this.loadEnvironmentVars();
  }

  private loadEnvironmentVars(): void {
    try {
      this.environmentVars = (typeof process !== 'undefined' && process.env)
        ? { ...process.env } as Record<string, string>
        : {} as Record<string, string>;
    } catch {
    }
  }

  // ==================== Initialization ====================

  /** Ensure prefs are loaded (lazy) */
  private ensurePrefsLoaded(): void {
    if (!this.prefsLoaded) {
      try {
        this.loadFromPrefs();
        this.migrateFeaturePrefs();
        this.prefsLoaded = true;
      } catch {
      }
    }
  }

  /** Force reload from prefs (e.g. after user changes AI settings). */
  reload(): void {
    this.prefsLoaded = false;
    this.claudeCodeSettingsLoaded = false;
    this.ensurePrefsLoaded();
  }

  /** Migrate renamed feature prefs (one-time, idempotent) */
  private migrateFeaturePrefs(): void {
    // Clear legacy metadata selection (now uses agent model)
    const legacyMetadata = getPrefDynamic("ai.selection.metadata");
    if (legacyMetadata) {
      setPrefDynamic("ai.selection.metadata", "");
    }
    // Clear legacy synthesize key too
    const legacySynthesize = getPrefDynamic("ai.selection.synthesize");
    if (legacySynthesize) {
      setPrefDynamic("ai.selection.synthesize", "");
    }

    // Migrate internal model IDs (model_*) to provider modelIds.
    // XUL prefs page used model.id as value; React UI uses model.modelId.
    const features: AIFeature[] = ["translation", "chat", "agent", "vision", "embedding"];
    for (const feature of features) {
      const current = String(getPrefDynamic(`ai.selection.${feature}`) || "");
      if (!current.startsWith("model_")) continue;
      const match = this.models.find(m => m.id === current);
      if (match && match.modelId !== current) {
        setPrefDynamic(`ai.selection.${feature}`, match.modelId);
      }
    }
  }

  /** Load provider/model data from prefs. Called once on first access. */
  private loadFromPrefs(): void {
    // Start with presets as baseline
    this.providers = PRESET_PROVIDERS.map(p => ({ ...p }));

    // Merge user-customized providers from prefs (only non-preset or modified presets)
    try {
      const raw = getPrefDynamic("ai.providers");
      let parsed: any[];
      if (Array.isArray(raw)) {
        parsed = raw;
      } else if (typeof raw === "string" && raw) {
        parsed = JSON.parse(raw);
      } else {
        parsed = [];
      }
      if (Array.isArray(parsed)) {
        const userProviders = parsed.filter(isValidProvider);
        for (const up of userProviders) {
          const idx = this.providers.findIndex(p => p.id === up.id);
          if (idx >= 0) {
            // Override preset with user's version (user may have edited name/url/key)
            this.providers[idx] = up;
          } else {
            // User-added provider
            this.providers.push(up);
          }
        }
      }
    } catch {
      // Keep presets as fallback
    }

    // Load models
    try {
      const raw = getPrefDynamic("ai.models");
      let parsed: any[];
      if (Array.isArray(raw)) {
        parsed = raw;
      } else if (typeof raw === "string" && raw) {
        parsed = JSON.parse(raw);
      } else {
        parsed = [];
      }
      if (Array.isArray(parsed)) {
        this.models = parsed.filter(isValidModel);
        // Migrate old maxTokens → contextWindow
        for (const model of this.models) {
          if ((model as any).maxTokens !== undefined && model.contextWindow === undefined) {
            model.contextWindow = (model as any).maxTokens;
            delete (model as any).maxTokens;
          }
        }
      }
    } catch {
      this.models = [];
    }
  }

  // ==================== Provider CRUD ====================

  getAllProviders(): ProviderConfig[] {
    this.ensurePrefsLoaded();
    return [...this.providers];
  }

  getProvider(providerId: string): ProviderConfig | null {
    this.ensurePrefsLoaded();
    return this.providers.find(p => p.id === providerId) || null;
  }

  addProvider(provider: ProviderConfig): void {
    this.ensurePrefsLoaded();
    this.providers.push(provider);
    this.saveProviders();
  }

  updateProvider(provider: ProviderConfig): void {
    this.ensurePrefsLoaded();
    const idx = this.providers.findIndex(p => p.id === provider.id);
    if (idx >= 0) {
      this.providers[idx] = provider;
      this.saveProviders();
      this.invalidateRegistryCache();
    }
  }

  removeProvider(providerId: string): void {
    this.ensurePrefsLoaded();
    // Cascade: remove all models belonging to this provider
    const modelIdsToRemove = this.models
      .filter(m => m.providerId === providerId)
      .map(m => [m.id, m.modelId] as const)
      .flat();
    this.models = this.models.filter(m => m.providerId !== providerId);
    this.providers = this.providers.filter(p => p.id !== providerId);

    // Reset feature assignments that reference deleted models
    const features: AIFeature[] = ["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"];
    for (const feature of features) {
      const currentModelId = String(getPrefDynamic(`ai.selection.${feature}`) || "");
      if (modelIdsToRemove.includes(currentModelId)) {
        setPrefDynamic(`ai.selection.${feature}`, "");
      }
    }

    this.saveProviders();
    this.saveModels();
    this.invalidateRegistryCache();
  }

  private saveProviders(): void {
    // Only persist user-customized providers (non-preset or modified presets)
    const presetMap = new Map(PRESET_PROVIDERS.map(p => [p.id, p]));
    const toSave = this.providers.filter(p => {
      const preset = presetMap.get(p.id);
      if (!preset) return true; // User-added provider
      // Preset modified by user (name, baseUrl, apiKey, or adapter changed)
      return p.name !== preset.name || p.baseUrl !== preset.baseUrl ||
        p.apiKey !== preset.apiKey || p.adapter !== preset.adapter;
    });
    setPrefDynamic("ai.providers", JSON.stringify(toSave));
  }

  // ==================== Model CRUD ====================

  getAllModels(): ModelConfig[] {
    this.ensurePrefsLoaded();
    return [...this.models];
  }

  getModelsByProvider(providerId: string): ModelConfig[] {
    this.ensurePrefsLoaded();
    return this.models.filter(m => m.providerId === providerId);
  }

  getModel(modelId: string): ModelConfig | null {
    this.ensurePrefsLoaded();
    return this.models.find(m => m.id === modelId) || null;
  }

  addModel(model: ModelConfig): void {
    this.ensurePrefsLoaded();
    this.models.push(model);
    this.saveModels();
  }

  updateModel(model: ModelConfig): void {
    this.ensurePrefsLoaded();
    const idx = this.models.findIndex(m => m.id === model.id);
    if (idx >= 0) {
      this.models[idx] = model;
      this.saveModels();
      this.invalidateRegistryCache();
    }
  }

  removeModel(modelId: string): void {
    this.ensurePrefsLoaded();
    const removed = this.models.find(m => m.id === modelId);
    this.models = this.models.filter(m => m.id !== modelId);

    // Reset feature assignments that reference this model (check both id and modelId)
    const features: AIFeature[] = ["translation", "chat", "agent", "vision", "embedding", "image-gen", "image-edit"];
    for (const feature of features) {
      const currentModelId = String(getPrefDynamic(`ai.selection.${feature}`) || "");
      if (removed && (currentModelId === removed.id || currentModelId === removed.modelId)) {
        setPrefDynamic(`ai.selection.${feature}`, "");
      }
    }

    this.saveModels();
    this.invalidateRegistryCache();
  }

  private saveModels(): void {
    setPrefDynamic("ai.models", JSON.stringify(this.models));
  }

  // ==================== Feature Assignment ====================

  /** Get the model ID assigned to a feature */
  getModelForFeature(feature: AIFeature): string {
    this.ensurePrefsLoaded();
    return String(getPrefDynamic(`ai.selection.${feature}`) || "");
  }

  /** Set the model ID for a feature */
  setModelForFeature(feature: AIFeature, modelId: string): void {
    setPrefDynamic(`ai.selection.${feature}`, modelId);
    this.invalidateRegistryCache();
  }

  // ==================== Unified Config for AIProviderRegistry ====================

  /** Get full config for a model (model + provider) */
  getModelFullConfig(modelId: string): { model: ModelConfig; provider: ProviderConfig } | null {
    this.ensurePrefsLoaded();
    const model = this.models.find(m => m.id === modelId || m.modelId === modelId);
    if (!model) return null;

    const provider = this.providers.find(p => p.id === model.providerId);
    if (!provider) return null;

    return { model, provider };
  }

  /** Invalidate AIProviderRegistry cache */
  private invalidateRegistryCache(): void {
    // Lazy import to avoid circular dependency (AIProviderRegistry imports ConfigManager).
    // Uses dynamic import cached on _globalThis for synchronous-style usage.
    try {
      const registry = (_globalThis as any).__leaderoRegistry;
      if (registry?.invalidateAll) {
        registry.invalidateAll();
      }
    } catch { /* best-effort */ }
  }

  // ==================== Claude Code / Env Var Support ====================

  private getClaudeCodeConfigDir(): string {
    const customPath = getPref('claudeCode.configPath') as string;
    if (customPath) return customPath;
    const homeDir = (Zotero as any).File.getHomeDirectory?.() ||
                     (Zotero as any).File.getPath?.('Home') || '~';
    return homeDir.replace('~', homeDir).replace(/[/\\]$/, '') + '/.claude';
  }

  private getClaudeCodeSettingsPath(): string {
    return this.getClaudeCodeConfigDir() + '/settings.json';
  }

  async loadClaudeCodeSettings(): Promise<void> {
    if (this.claudeCodeSettingsLoaded) return;
    try {
      const file = new (Zotero as any).File(this.getClaudeCodeSettingsPath());
      if (!(await file.existsAsync())) {
        this.claudeCodeSettings = null;
        this.claudeCodeSettingsLoaded = true;
        return;
      }
      const content = await file.readAsync(200000);
      this.claudeCodeSettings = JSON.parse(content) as ClaudeCodeSettings;
    } catch {
      this.claudeCodeSettings = null;
    }
    this.claudeCodeSettingsLoaded = true;
  }

  async reloadClaudeCodeSettings(): Promise<void> {
    this.claudeCodeSettingsLoaded = false;
    await this.loadClaudeCodeSettings();
  }

  isClaudeCodeEnabled(): boolean {
    return getPref('claudeCode.enabled') as boolean || false;
  }

  isImportConfigEnabled(): boolean {
    return getPref('claudeCode.importConfig') as boolean || false;
  }

  getClaudeCodeSettings(): ClaudeCodeSettings | null {
    return this.claudeCodeSettings;
  }

  // ==================== Generic Config Access ====================

  async get(key: string, defaultValue?: string): Promise<ConfigValue> {
    const prefValue = this.getFromPrefs(key);
    if (prefValue !== null && prefValue !== '') {
      return { value: prefValue, source: ConfigSource.PREFS };
    }
    await this.loadClaudeCodeSettings();
    const claudeValue = this.getFromClaudeCode(key);
    if (claudeValue !== null && claudeValue !== '') {
      return { value: claudeValue, source: ConfigSource.CLAUDE_CODE };
    }
    const envValue = this.getFromEnvVar(key);
    if (envValue !== null && envValue !== '') {
      return { value: envValue, source: ConfigSource.ENV_VAR };
    }
    if (defaultValue !== undefined) {
      return { value: defaultValue, source: ConfigSource.DEFAULT };
    }
    return { value: '', source: ConfigSource.DEFAULT };
  }

  private getFromPrefs(key: string): string | null {
    try {
      const prefKey = `extensions.zotero.leadero.${key}`;
      const value = getPref(prefKey as any);
      if (value !== undefined && value !== null && value !== '') return String(value);
      return null;
    } catch {
      return null;
    }
  }

  private getFromClaudeCode(key: string): string | null {
    if (!this.claudeCodeSettings?.env) return null;
    const envVarMap = this.getKeyMapping(key);
    return this.claudeCodeSettings.env[envVarMap] || null;
  }

  private getFromEnvVar(key: string): string | null {
    const envVarMap = this.getKeyMapping(key);
    return this.environmentVars[envVarMap] || null;
  }

  private getKeyMapping(key: string): string {
    const map: Record<string, string> = {
      'ai.openai.apiKey': 'OPENAI_API_KEY',
      'ai.claude.apiKey': 'ANTHROPIC_AUTH_TOKEN',
      'ai.anthropic.apiKey': 'ANTHROPIC_AUTH_TOKEN',
      'ai.gemini.apiKey': 'GEMINI_API_KEY',
      'ai.zhipu.apiKey': 'ZHIPUAI_API_KEY',
      'ai.deepseek.apiKey': 'DEEPSEEK_API_KEY',
      'ai.moonshot.apiKey': 'MOONSHOT_API_KEY',
      'ai.qwen.apiKey': 'DASHSCOPE_API_KEY',
      'ai.groq.apiKey': 'GROQ_API_KEY',
      'ai.together.apiKey': 'TOGETHER_API_KEY',
      'ai.openai.baseUrl': 'OPENAI_BASE_URL',
      'ai.claude.baseUrl': 'ANTHROPIC_BASE_URL',
      'ai.anthropic.baseUrl': 'ANTHROPIC_BASE_URL',
      'ai.gemini.baseUrl': 'GEMINI_BASE_URL',
      'ai.zhipu.baseUrl': 'ZHIPUAI_BASE_URL',
      'ai.openai.model': 'OPENAI_MODEL',
      'ai.claude.model': 'ANTHROPIC_DEFAULT_SONNET_MODEL',
      'ai.gemini.model': 'GEMINI_MODEL',
      'ai.zhipu.model': 'ZHIPUAI_MODEL',
    };
    return map[key] || key.toUpperCase().replace(/\./g, '_').replace(/AI_/g, '');
  }
}

function isValidProvider(p: any): p is ProviderConfig {
  return p && typeof p === "object" &&
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.adapter === "string" &&
    typeof p.baseUrl === "string" &&
    typeof p.apiKey === "string";
}

function isValidModel(m: any): m is ModelConfig {
  return m && typeof m === "object" &&
    typeof m.id === "string" &&
    typeof m.name === "string" &&
    typeof m.modelId === "string" &&
    typeof m.providerId === "string" &&
    typeof m.temperature === "number" &&
    typeof m.contextWindow === "number";
}

const ConfigManager = new ConfigManagerClass();

export default ConfigManager;
export { ConfigManagerClass };
