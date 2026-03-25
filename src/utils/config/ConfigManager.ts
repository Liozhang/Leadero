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

import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * Configuration source type
 */
export enum ConfigSource {
  PREFS = 'prefs',
  CLAUDE_CODE = 'claude_code',
  ENV_VAR = 'env_var',
  DEFAULT = 'default',
}

/**
 * Configuration value with source information
 */
export interface ConfigValue<T = string> {
  value: T;
  source: ConfigSource;
}

/**
 * Claude Code settings.json structure
 */
interface ClaudeCodeSettings {
  env?: Record<string, string>;
  permissions?: {
    allow?: string[];
  };
  enabledPlugins?: Record<string, boolean>;
  [key: string]: unknown;
}

/**
 * Configuration Manager class
 */
class ConfigManagerClass {
  private claudeCodeSettings: ClaudeCodeSettings | null = null;
  private claudeCodeSettingsLoaded = false;
  private environmentVars: Record<string, string> = {};

  constructor() {
    this.loadEnvironmentVars();
  }

  /**
   * Load environment variables
   */
  private loadEnvironmentVars(): void {
    try {
      // In Zotero environment, we access environment vars through Zotero utilities
      // @ts-ignore - Zotero.FE expects environment variables to be available
      this.environmentVars = (typeof process !== 'undefined' && process.env)
        ? { ...process.env } as Record<string, string>
        : {} as Record<string, string>;
      log('[ConfigManager] Environment variables loaded');
    } catch (error) {
      logError('[ConfigManager] Failed to load environment variables:', error);
    }
  }

  /**
   * Get Claude Code settings directory path
   */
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

  /**
   * Get Claude Code settings file path
   */
  private getClaudeCodeSettingsPath(): string {
    const configDir = this.getClaudeCodeConfigDir();
    return configDir + '/settings.json';
  }

  /**
   * Load Claude Code settings.json
   */
  async loadClaudeCodeSettings(): Promise<void> {
    if (this.claudeCodeSettingsLoaded) {
      return; // Already loaded
    }

    const settingsPath = this.getClaudeCodeSettingsPath();

    try {
      // Use Zotero.File to read the settings file
      const file = new (Zotero as any).File(settingsPath);

      if (!(await file.existsAsync())) {
        log(`[ConfigManager] Claude Code settings not found at: ${settingsPath}`);
        this.claudeCodeSettings = null;
        this.claudeCodeSettingsLoaded = true;
        return;
      }

      const content = await file.readAsync(200000); // Max 200KB
      this.claudeCodeSettings = JSON.parse(content) as ClaudeCodeSettings;
      this.claudeCodeSettingsLoaded = true;
      log(`[ConfigManager] Claude Code settings loaded from: ${settingsPath}`);
    } catch (error: any) {
      if (error.name === 'NotFoundError') {
        log(`[ConfigManager] Claude Code settings not found at: ${settingsPath}`);
      } else {
        logError('[ConfigManager] Failed to load Claude Code settings:', error);
      }
      this.claudeCodeSettings = null;
      this.claudeCodeSettingsLoaded = true;
    }
  }

  /**
   * Reload Claude Code settings (useful for testing)
   */
  async reloadClaudeCodeSettings(): Promise<void> {
    this.claudeCodeSettingsLoaded = false;
    await this.loadClaudeCodeSettings();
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

  /**
   * Get value from Zotero preferences
   */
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

  /**
   * Get value from Claude Code settings
   */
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

  /**
   * Get value from environment variables
   */
  private getFromEnvVar(key: string): string | null {
    // Map our keys to environment variable names
    const envVarMap = this.getKeyMapping(key);
    const envValue = this.environmentVars[envVarMap];

    if (envValue) {
      return envValue;
    }

    return null;
  }

  /**
   * Map our internal keys to environment variable names
   */
  private getKeyMapping(key: string): string {
    // API Keys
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

    // Base URLs
    if (key === 'ai.openai.baseUrl') return 'OPENAI_BASE_URL';
    if (key === 'ai.claude.baseUrl') return 'ANTHROPIC_BASE_URL';
    if (key === 'ai.anthropic.baseUrl') return 'ANTHROPIC_BASE_URL';
    if (key === 'ai.gemini.baseUrl') return 'GEMINI_BASE_URL';
    if (key === 'ai.zhipu.baseUrl') return 'ZHIPUAI_BASE_URL';

    // Models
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

  /**
   * Check if Claude Code integration is enabled
   */
  isClaudeCodeEnabled(): boolean {
    return getPref('claudeCode.enabled') as boolean || false;
  }

  /**
   * Check if config import from Claude Code is enabled
   */
  isImportConfigEnabled(): boolean {
    return getPref('claudeCode.importConfig') as boolean || false;
  }

  /**
   * Get Claude Code settings (for display/debugging)
   */
  getClaudeCodeSettings(): ClaudeCodeSettings | null {
    return this.claudeCodeSettings;
  }

  /**
   * Get all available API keys with their sources
   */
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
}

// Export singleton instance
const ConfigManager = new ConfigManagerClass();

export default ConfigManager;
export { ConfigManagerClass };
export type { ConfigValue, ClaudeCodeSettings };
