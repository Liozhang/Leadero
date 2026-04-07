/**
 * Configuration Manager for Zotero Claw
 *
 * Priority order for configuration values:
 * 1. Zotero preferences (highest priority)
 * 2. Claude Code settings.json
 * 3. Environment variables (lowest priority)
 *
 * @module utils/config/ConfigManager
 */

import { getPref, getPrefDynamic, setPrefDynamic } from '../../utils/prefs';
import type { CustomProvider, AIFeature } from '../../types/config';
import { DEFAULT_FEATURE_PROVIDER } from '../../types/config';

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
  /** 自定义供应商列表（运行时缓存） */
  private customProviders: CustomProvider[] = [];
  /** 是否已从 prefs 加载 */
  private prefsLoaded = false;

  // 内置 provider 配置缓存（同步读取用）
  private openaiApiKey = "";
  private openaiBaseUrl = "";
  private openaiModel = "";
  private claudeApiKey = "";
  private claudeBaseUrl = "";
  private claudeModel = "";
  private geminiApiKey = "";
  private geminiBaseUrl = "";
  private geminiModel = "";
  private zhipuApiKey = "";
  private zhipuBaseUrl = "";
  private zhipuModel = "";
  private glmcodingApiKey = "";
  private glmcodingBaseUrl = "";
  private glmcodingModel = "";
  private localBaseUrl = "";
  private localModel = "";

  constructor() {
    this.loadEnvironmentVars();
    // loadFromPrefs() 改为懒加载，避免在 Zotero 未就绪时提前访问
  }

  private loadEnvironmentVars(): void {
    try {
      // In Zotero environment, we access environment vars through Zotero utilities
      // @ts-ignore - Zotero.FE expects environment variables to be available
      this.environmentVars = (typeof process !== 'undefined' && process.env)
        ? { ...process.env } as Record<string, string>
        : {} as Record<string, string>;
    } catch (error) {
    }
  }

  private getClaudeCodeConfigDir(): string {
    // Check if custom path is set in prefs
    const customPath = getPref('claudeCode.configPath') as string;
    if (customPath) {
      return customPath;
    }

    // Use Zotero.File.getPath to get home directory
    const homeDir = (Zotero as any).File.getHomeDirectory?.() ||
                     (Zotero as any).File.getPath?.('Home') ||
                     '~';

    // Return default Claude Code config directory
    return homeDir.replace('~', homeDir).replace(/[/\\]$/, '') + '/.claude';
  }

  private getClaudeCodeSettingsPath(): string {
    const configDir = this.getClaudeCodeConfigDir();
    return configDir + '/settings.json';
  }

  async loadClaudeCodeSettings(): Promise<void> {
    if (this.claudeCodeSettingsLoaded) {
      return; // Already loaded
    }

    const settingsPath = this.getClaudeCodeSettingsPath();

    try {
      // Use Zotero.File to read the settings file
      const file = new (Zotero as any).File(settingsPath);

      if (!(await file.existsAsync())) {
        this.claudeCodeSettings = null;
        this.claudeCodeSettingsLoaded = true;
        return;
      }

      const content = await file.readAsync(200000); // Max 200KB
      this.claudeCodeSettings = JSON.parse(content) as ClaudeCodeSettings;
      this.claudeCodeSettingsLoaded = true;
    } catch (error: any) {
      if (error.name === 'NotFoundError') {
      } else {
      }
      this.claudeCodeSettings = null;
      this.claudeCodeSettingsLoaded = true;
    }
  }

  async reloadClaudeCodeSettings(): Promise<void> {
    this.claudeCodeSettingsLoaded = false;
    await this.loadClaudeCodeSettings();
  }

  /** 确保 prefs 已加载（懒加载） */
  private ensurePrefsLoaded(): void {
    if (!this.prefsLoaded) {
      try {
        this.loadFromPrefs();
        this.prefsLoaded = true;
      } catch {
        // Zotero prefs not ready yet, will retry on next access
      }
    }
  }

  /** 从 Zotero prefs 加载自定义供应商配置 */
  private loadFromPrefs(): void {
    // 加载自定义供应商
    try {
      const raw = String(getPrefDynamic("ai.customProviders") || "[]");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        this.customProviders = parsed.filter((p): p is CustomProvider => {
          if (!p || typeof p !== "object") return false;
          return (
            typeof p.id === "string" &&
            typeof p.name === "string" &&
            typeof p.baseUrl === "string" &&
            typeof p.apiKey === "string" &&
            typeof p.defaultModel === "string" &&
            typeof p.enabled === "boolean"
          );
        });
      }
    } catch {
      this.customProviders = [];
    }

    // 缓存内置 provider 配置（用于同步访问）
    this.openaiApiKey = this.getFromPrefs("ai.openai.apiKey") || "";
    this.openaiBaseUrl = this.getFromPrefs("ai.openai.baseUrl") || "";
    this.openaiModel = this.getFromPrefs("ai.openai.model") || "";
    this.claudeApiKey = this.getFromPrefs("ai.claude.apiKey") || "";
    this.claudeBaseUrl = this.getFromPrefs("ai.claude.baseUrl") || "";
    this.claudeModel = this.getFromPrefs("ai.claude.model") || "";
    this.geminiApiKey = this.getFromPrefs("ai.gemini.apiKey") || "";
    this.geminiBaseUrl = this.getFromPrefs("ai.gemini.baseUrl") || "";
    this.geminiModel = this.getFromPrefs("ai.gemini.model") || "";
    this.zhipuApiKey = this.getFromPrefs("ai.zhipu.apiKey") || "";
    this.zhipuBaseUrl = this.getFromPrefs("ai.zhipu.baseUrl") || "";
    this.zhipuModel = this.getFromPrefs("ai.zhipu.model") || "";
    this.glmcodingApiKey = this.getFromPrefs("ai.glmcoding.apiKey") || "";
    this.glmcodingBaseUrl = this.getFromPrefs("ai.glmcoding.baseUrl") || "";
    this.glmcodingModel = this.getFromPrefs("ai.glmcoding.model") || "";
    this.localBaseUrl = this.getFromPrefs("ai.local.baseUrl") || "";
    this.localModel = this.getFromPrefs("ai.local.model") || "";
  }

  /**
   * Get configuration value with priority
   *
   * @param key - Configuration key (e.g., 'ai.openai.apiKey')
   * @param defaultValue - Default value if not found
   * @returns Configuration value with source information
   */
  async get(key: string, defaultValue?: string): Promise<ConfigValue> {
    // Priority 1: Zotero preferences (highest)
    const prefValue = this.getFromPrefs(key);
    if (prefValue !== null && prefValue !== '') {
      return { value: prefValue, source: ConfigSource.PREFS };
    }

    // Priority 2: Claude Code settings
    await this.loadClaudeCodeSettings();
    const claudeValue = this.getFromClaudeCode(key);
    if (claudeValue !== null && claudeValue !== '') {
      return { value: claudeValue, source: ConfigSource.CLAUDE_CODE };
    }

    // Priority 3: Environment variables
    const envValue = this.getFromEnvVar(key);
    if (envValue !== null && envValue !== '') {
      return { value: envValue, source: ConfigSource.ENV_VAR };
    }

    // Priority 4: Default value
    if (defaultValue !== undefined) {
      return { value: defaultValue, source: ConfigSource.DEFAULT };
    }

    return { value: '', source: ConfigSource.DEFAULT };
  }

  private getFromPrefs(key: string): string | null {
    try {
      // Convert generic key to Zotero pref key
      const prefKey = `extensions.zotero.zoteroclaw.${key}`;
      const value = getPref(prefKey as any);

      if (value !== undefined && value !== null && value !== '') {
        return String(value);
      }

      return null;
    } catch (error) {
      // Pref doesn't exist
      return null;
    }
  }

  private getFromClaudeCode(key: string): string | null {
    if (!this.claudeCodeSettings?.env) {
      return null;
    }

    const env = this.claudeCodeSettings.env;

    // Map our keys to Claude Code environment variable names
    const envVarMap = this.getKeyMapping(key);
    const claudeEnvVar = env[envVarMap];

    if (claudeEnvVar) {
      return claudeEnvVar;
    }

    return null;
  }

  private getFromEnvVar(key: string): string | null {
    // Map our keys to environment variable names
    const envVarMap = this.getKeyMapping(key);
    const envValue = this.environmentVars[envVarMap];

    if (envValue) {
      return envValue;
    }

    return null;
  }

  private getKeyMapping(key: string): string {
    if (key === 'ai.openai.apiKey') return 'OPENAI_API_KEY';
    if (key === 'ai.claude.apiKey') return 'ANTHROPIC_AUTH_TOKEN';
    if (key === 'ai.anthropic.apiKey') return 'ANTHROPIC_AUTH_TOKEN';
    if (key === 'ai.gemini.apiKey') return 'GEMINI_API_KEY';
    if (key === 'ai.zhipu.apiKey') return 'ZHIPUAI_API_KEY';
    if (key === 'ai.deepseek.apiKey') return 'DEEPSEEK_API_KEY';
    if (key === 'ai.moonshot.apiKey') return 'MOONSHOT_API_KEY';
    if (key === 'ai.qwen.apiKey') return 'DASHSCOPE_API_KEY';
    if (key === 'ai.groq.apiKey') return 'GROQ_API_KEY';
    if (key === 'ai.together.apiKey') return 'TOGETHER_API_KEY';

    if (key === 'ai.openai.baseUrl') return 'OPENAI_BASE_URL';
    if (key === 'ai.claude.baseUrl') return 'ANTHROPIC_BASE_URL';
    if (key === 'ai.anthropic.baseUrl') return 'ANTHROPIC_BASE_URL';
    if (key === 'ai.gemini.baseUrl') return 'GEMINI_BASE_URL';
    if (key === 'ai.zhipu.baseUrl') return 'ZHIPUAI_BASE_URL';

    if (key === 'ai.openai.model') return 'OPENAI_MODEL';
    if (key === 'ai.claude.model') return 'ANTHROPIC_DEFAULT_SONNET_MODEL';
    if (key === 'ai.anthropic.model') return 'ANTHROPIC_DEFAULT_SONNET_MODEL';
    if (key === 'ai.gemini.model') return 'GEMINI_MODEL';
    if (key === 'ai.zhipu.model') return 'ZHIPUAI_MODEL';

    // Return uppercase version of key with dots replaced by underscores
    return key.toUpperCase().replace(/\./g, '_').replace(/AI_/g, '');
  }

  /**
   * Get API key for a specific provider with priority
   *
   * @param provider - Provider name (openai, claude, anthropic, gemini, etc.)
   * @returns API key or empty string
   */
  async getApiKey(provider: string): Promise<string> {
    const result = await this.get(`ai.${provider}.apiKey`);
    return result.value;
  }

  /**
   * Get base URL for a specific provider with priority
   *
   * @param provider - Provider name
   * @returns Base URL or empty string
   */
  async getBaseUrl(provider: string): Promise<string> {
    const result = await this.get(`ai.${provider}.baseUrl`);
    return result.value;
  }

  /**
   * Get model for a specific provider with priority
   *
   * @param provider - Provider name
   * @returns Model name or empty string
   */
  async getModel(provider: string): Promise<string> {
    const result = await this.get(`ai.${provider}.model`);
    return result.value;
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

  async getAllApiKeys(): Promise<Record<string, ConfigValue>> {
    const providers = ['openai', 'claude', 'anthropic', 'gemini', 'zhipu', 'deepseek', 'moonshot', 'qwen', 'groq', 'together'];
    const result: Record<string, ConfigValue> = {};

    for (const provider of providers) {
      const apiKey = await this.get(`ai.${provider}.apiKey`);
      if (apiKey.value) {
        result[provider] = apiKey;
      }
    }

    return result;
  }

  // ==================== Multi-Provider Feature Selection APIs ====================

  /** 获取所有可用供应商列表（内置 + 自定义） */
  getAllProviders(): Array<{ id: string; name: string; type: "builtin" | "custom" }> {
    this.ensurePrefsLoaded();
    const builtin = [
      { id: "openai", name: "OpenAI", type: "builtin" as const },
      { id: "claude", name: "Claude", type: "builtin" as const },
      { id: "gemini", name: "Gemini", type: "builtin" as const },
      { id: "zhipu", name: "Zhipu GLM", type: "builtin" as const },
      { id: "glmcoding", name: "GLM Coding", type: "builtin" as const },
      { id: "local", name: "Local (Ollama/LM Studio)", type: "builtin" as const },
    ];

    const custom = this.customProviders
      .filter(p => p.enabled)
      .map(p => ({ id: p.id, name: p.name, type: "custom" as const }));

    return [...builtin, ...custom];
  }

  /** 获取指定功能当前选定的供应商 ID（动态 pref，带默认回退） */
  getProviderForFeature(feature: AIFeature): string {
    this.ensurePrefsLoaded();
    const prefKey = `ai.selection.${feature}`;
    const selectedId = String(getPrefDynamic(prefKey) || DEFAULT_FEATURE_PROVIDER[feature]);

    // 验证 selectedId 是否存在（内置 ID 或启用的自定义 ID）
    const allIds = ["openai", "claude", "gemini", "zhipu", "glmcoding", "local", ...this.customProviders.filter(p => p.enabled).map(p => p.id)];
    if (allIds.includes(selectedId)) {
      return selectedId;
    }

    // 无效选择，回退到默认
    return DEFAULT_FEATURE_PROVIDER[feature];
  }

  /** 设置指定功能的供应商 */
  setProviderForFeature(feature: AIFeature, providerId: string): void {
    this.ensurePrefsLoaded();
    const allIds = ["openai", "claude", "gemini", "zhipu", "glmcoding", "local", ...this.customProviders.filter(p => p.enabled).map(p => p.id)];
    if (!allIds.includes(providerId)) {
      throw new Error(`Invalid provider ID: ${providerId}`);
    }
    const prefKey = `ai.selection.${feature}`;
    setPrefDynamic(prefKey, providerId);
  }

  /** 获取所有自定义供应商（含禁用状态） */
  getCustomProviders(): CustomProvider[] {
    this.ensurePrefsLoaded();
    return [...this.customProviders];
  }

  /** 添加/更新自定义供应商 */
  updateCustomProvider(provider: CustomProvider): void {
    this.ensurePrefsLoaded();
    const idx = this.customProviders.findIndex(p => p.id === provider.id);
    if (idx >= 0) {
      this.customProviders[idx] = provider;
    } else {
      this.customProviders.push(provider);
    }
    this.saveCustomProvidersToPrefs();
    // 通知 AIProviderRegistry 清除该 provider 的缓存
    const api = (_globalThis as any).addon?.api;
    api?.aiProviderRegistry?.invalidateProvider(provider.id);
  }

  /** 删除自定义供应商 */
  removeCustomProvider(providerId: string): void {
    this.ensurePrefsLoaded();
    this.customProviders = this.customProviders.filter(p => p.id !== providerId);
    this.saveCustomProvidersToPrefs();
    // 清除缓存
    const api = (_globalThis as any).addon?.api;
    api?.aiProviderRegistry?.invalidateProvider(providerId);
  }

  /** 持久化 customProviders 到 prefs */
  private saveCustomProvidersToPrefs(): void {
    setPrefDynamic("ai.customProviders", JSON.stringify(this.customProviders));
  }

  /** 获取供应商配置对象（供 AIProviderRegistry 使用，同步读取 prefs） */
  getProviderConfig(providerId: string): { baseUrl?: string; apiKey?: string; model?: string } | null {
    this.ensurePrefsLoaded();
    // 直接读取 prefs（同步，避免缓存不一致）
    const get = (key: string) => this.getFromPrefs(key) || "";

    if (providerId === "openai") {
      return { apiKey: get("ai.openai.apiKey"), baseUrl: get("ai.openai.baseUrl"), model: get("ai.openai.model") };
    }
    if (providerId === "claude" || providerId === "anthropic") {
      return { apiKey: get("ai.claude.apiKey"), baseUrl: get("ai.claude.baseUrl"), model: get("ai.claude.model") };
    }
    if (providerId === "gemini") {
      return { apiKey: get("ai.gemini.apiKey"), baseUrl: get("ai.gemini.baseUrl"), model: get("ai.gemini.model") };
    }
    if (providerId === "zhipu") {
      return { apiKey: get("ai.zhipu.apiKey"), baseUrl: get("ai.zhipu.baseUrl"), model: get("ai.zhipu.model") };
    }
    if (providerId === "glmcoding") {
      return { apiKey: get("ai.glmcoding.apiKey"), baseUrl: get("ai.glmcoding.baseUrl"), model: get("ai.glmcoding.model") };
    }
    if (providerId === "local") {
      return { baseUrl: get("ai.local.baseUrl"), model: get("ai.local.model") };
    }

    // 自定义 provider（从 customProviders 数组读取）
    const custom = this.customProviders.find(p => p.id === providerId && p.enabled);
    if (custom) {
      return { apiKey: custom.apiKey, baseUrl: custom.baseUrl, model: custom.defaultModel };
    }

    return null;
  }
}

const ConfigManager = new ConfigManagerClass();

export default ConfigManager;
export { ConfigManagerClass };
