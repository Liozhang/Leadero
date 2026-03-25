/**
 * ClaudeCodeConfig - Claude Code configuration integration
 *
 * Reads and uses claude-code configuration files and settings.
 * Allows zotero-claw to share API keys and settings with claude-code.
 *
 * @module core/claude/ClaudeCodeConfig
 */

import { log, logError } from "../../utils/logger";
import fileManager from "../files/FileManager";

/**
 * Claude Code config structure
 */
export interface ClaudeCodeConfig {
  apiKey?: string;
  apiUrl?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  provider?: "anthropic" | "openai" | "openai-compatible";
  customInstructions?: string;
}

/**
 * CLAUDE.md frontmatter structure
 */
export interface ClaudeMarkdownConfig {
  instructions?: string;
  context?: string;
  skills?: string[];
  preferences?: Record<string, any>;
}

/**
 * Claude Code configuration manager
 */
export class ClaudeCodeConfig {
  private configPath: string;
  private claudeDir: string;
  private config: ClaudeCodeConfig | null = null;

  constructor() {
    // Get home directory
    const homeDir = this.getHomeDirectory();
    this.claudeDir = `${homeDir}/.claude`;
    this.configPath = `${this.claudeDir}/config.json`;
  }

  /**
   * Get home directory across platforms
   */
  private getHomeDirectory(): string {
    const env = (globalThis as any).process?.env || {};

    if (env.HOME) return env.HOME;
    if (env.USERPROFILE) return env.USERPROFILE;
    if (env.HOMEDRIVE && env.HOMEPATH) {
      return `${env.HOMEDRIVE}${env.HOMEPATH}`;
    }

    // Fallback to Zotero data directory
    const Zotero = (globalThis as any).Zotero;
    return Zotero?.DataDirectory || "";
  }

  /**
   * Check if claude-code is installed and configured
   */
  async isAvailable(): Promise<boolean> {
    try {
      const exists = fileManager.exists(this.configPath);
      if (exists) {
        log(`[ClaudeCodeConfig] Found claude-code config at: ${this.configPath}`);
        return true;
      }

      // Check if .claude directory exists
      const dirExists = fileManager.exists(this.claudeDir);
      if (dirExists) {
        log(`[ClaudeCodeConfig] Found .claude directory at: ${this.claudeDir}`);
        return true;
      }

      log(`[ClaudeCodeConfig] claude-code not found in: ${this.claudeDir}`);
      return false;
    } catch (e) {
      logError("[ClaudeCodeConfig] Error checking availability:", e);
      return false;
    }
  }

  /**
   * Load claude-code configuration
   */
  async loadConfig(): Promise<ClaudeCodeConfig | null> {
    try {
      if (!fileManager.exists(this.configPath)) {
        log("[ClaudeCodeConfig] Config file not found, returning null");
        return null;
      }

      const content = await fileManager.getContentsAsync(this.configPath);
      this.config = JSON.parse(content);

      log("[ClaudeCodeConfig] Loaded config:", {
        hasApiKey: !!this.config.apiKey,
        model: this.config.model,
        provider: this.config.provider,
      });

      return this.config;
    } catch (e) {
      logError("[ClaudeCodeConfig] Failed to load config:", e);
      return null;
    }
  }

  /**
   * Get API key from claude-code config
   */
  async getApiKey(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.apiKey || null;
  }

  /**
   * Get model preference from claude-code
   */
  async getModel(): string | null {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.model || null;
  }

  /**
   * Get API URL from claude-code
   */
  async getApiUrl(): string | null {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.apiUrl || null;
  }

  /**
   * Get provider type from claude-code
   */
  async getProvider(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.provider || null;
  }

  /**
   * Get custom instructions from CLAUDE.md
   */
  async getCustomInstructions(): Promise<string | null> {
    try {
      // Check common locations for CLAUDE.md
      const locations = [
        `${this.claudeDir}/CLAUDE.md`,
        `${this.getHomeDirectory()}/CLAUDE.md`,
      ];

      for (const path of locations) {
        if (fileManager.exists(path)) {
          const content = await fileManager.getContentsAsync(path);
          log(`[ClaudeCodeConfig] Found CLAUDE.md at: ${path}`);
          return content;
        }
      }

      return null;
    } catch (e) {
      logError("[ClaudeCodeConfig] Failed to load custom instructions:", e);
      return null;
    }
  }

  /**
   * Parse CLAUDE.md frontmatter and content
   */
  async parseClaudeMarkdown(): Promise<ClaudeMarkdownConfig | null> {
    try {
      const content = await this.getCustomInstructions();
      if (!content) return null;

      const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
      if (!match) {
        return { instructions: content };
      }

      const frontmatterRaw = match[1];
      const body = match[2].trim();

      const frontmatter = this.parseYamlFrontmatter(frontmatterRaw);

      return {
        ...frontmatter,
        instructions: body,
      };
    } catch (e) {
      logError("[ClaudeCodeConfig] Failed to parse CLAUDE.md:", e);
      return null;
    }
  }

  /**
   * Simple YAML frontmatter parser
   */
  private parseYamlFrontmatter(raw: string): Record<string, any> {
    const result: Record<string, any> = {};

    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const colonIndex = trimmed.indexOf(":");
      if (colonIndex === -1) continue;

      const key = trimmed.slice(0, colonIndex).trim();
      let value: any = trimmed.slice(colonIndex + 1).trim();

      // Handle array values
      if (value.startsWith("[") && value.endsWith("]")) {
        value = value.slice(1, -1).split(",").map((v) => v.trim());
      }
      // Handle quoted strings
      else if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      // Handle booleans
      else if (value === "true") value = true;
      else if (value === "false") value = false;
      // Handle numbers
      else if (!isNaN(Number(value))) value = Number(value);

      result[key] = value;
    }

    return result;
  }

  /**
   * Import claude-code config as a Soul
   */
  async importAsSoul(): Promise<{
    name: string;
    personality: string;
    values: string;
    constraints: string;
    systemPrompt: string;
  } | null> {
    try {
      const claudeConfig = await this.parseClaudeMarkdown();
      if (!claudeConfig) {
        return null;
      }

      // Convert CLAUDE.md to Soul format
      return {
        name: "Claude Code",
        personality: claudeConfig.context || "Helpful AI assistant from claude-code",
        values: claudeConfig.preferences?.values || "Be helpful, accurate, and efficient",
        constraints: claudeConfig.preferences?.constraints || "Follow user preferences",
        systemPrompt: claudeConfig.instructions || "",
      };
    } catch (e) {
      logError("[ClaudeCodeConfig] Failed to import as Soul:", e);
      return null;
    }
  }

  /**
   * Find claude-code skills directory
   */
  async getSkillsDirectory(): Promise<string | null> {
    const locations = [
      `${this.claudeDir}/skills`,
      `${this.claudeDir}/.skills`,
      `${this.getHomeDirectory()}/.claude/skills`,
    ];

    for (const path of locations) {
      if (fileManager.exists(path)) {
        log(`[ClaudeCodeConfig] Found skills directory: ${path}`);
        return path;
      }
    }

    return null;
  }

  /**
   * List available claude-code skills
   */
  async listSkills(): Promise<string[]> {
    try {
      const skillsDir = await this.getSkillsDirectory();
      if (!skillsDir) return [];

      const files = await fileManager.findFiles(skillsDir, "*.md", true);
      log(`[ClaudeCodeConfig] Found ${files.length} skill files`);
      return files;
    } catch (e) {
      logError("[ClaudeCodeConfig] Failed to list skills:", e);
      return [];
    }
  }

  /**
   * Import a claude-code skill as zotero-claw skill
   */
  async importSkill(skillPath: string): Promise<string | null> {
    try {
      const content = await fileManager.getContentsAsync(skillPath);

      // Check if it has zotero-claw format frontmatter
      if (content.match(/^---\s*\n.*id:/s)) {
        // Already in zotero-claw format
        return content;
      }

      // Try to convert from claude-code format
      // Assume claude-code skills are markdown with title/description
      const lines = content.split("\n");
      const title = lines[0]?.replace(/^#+\s*/, "") || "Imported Skill";
      const description = lines[1]?.trim() || "Imported from claude-code";

      // Wrap in zotero-claw format
      const skillId = `claude-${title.toLowerCase().replace(/\s+/g, "-")}`;

      const converted = `---
id: ${skillId}
name: ${title}
description: ${description}
category: imported
---

${content}
`;

      return converted;
    } catch (e) {
      logError(`[ClaudeCodeConfig] Failed to import skill ${skillPath}:`, e);
      return null;
    }
  }

  /**
   * Get cached config (without reloading)
   */
  getConfig(): ClaudeCodeConfig | null {
    return this.config;
  }
}

// Export singleton instance
export default new ClaudeCodeConfig();
