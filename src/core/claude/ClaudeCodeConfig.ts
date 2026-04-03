/**
 * ClaudeCodeConfig - Claude Code configuration integration
 *
 * Reads and uses claude-code configuration files and settings.
 * Allows zotero-claw to share API keys and settings with claude-code.
 *
 * @module core/claude/ClaudeCodeConfig
 */

import fileManager from "../files/FileManager";

export interface IClaudeCodeConfig {
  apiKey?: string;
  apiUrl?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  provider?: "anthropic" | "openai" | "openai-compatible";
  customInstructions?: string;
}

export interface ClaudeMarkdownConfig {
  instructions?: string;
  context?: string;
  skills?: string[];
  preferences?: Record<string, any>;
}

export class ClaudeCodeConfig {
  private configPath: string;
  private claudeDir: string;
  private config: IClaudeCodeConfig | null = null;

  constructor() {
    const homeDir = this.getHomeDirectory();
    this.claudeDir = `${homeDir}/.claude`;
    this.configPath = `${this.claudeDir}/config.json`;
  }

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

  async isAvailable(): Promise<boolean> {
    try {
      const exists = fileManager.exists(this.configPath);
      if (exists) {
        return true;
      }

      // Check if .claude directory exists
      const dirExists = fileManager.exists(this.claudeDir);
      if (dirExists) {
        return true;
      }

      return false;
    } catch (e) {
      return false;
    }
  }

  async loadConfig(): Promise<IClaudeCodeConfig | null> {
    try {
      if (!fileManager.exists(this.configPath)) {
        return null;
      }

      const content = await fileManager.getContentsAsync(this.configPath);
      this.config = JSON.parse(content);


      return this.config;
    } catch (e) {
      return null;
    }
  }

  async getApiKey(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.apiKey || null;
  }

  async getModel(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.model || null;
  }

  async getApiUrl(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.apiUrl || null;
  }

  async getProvider(): Promise<string | null> {
    if (!this.config) {
      await this.loadConfig();
    }

    return this.config?.provider || null;
  }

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
          return content;
        }
      }

      return null;
    } catch (e) {
      return null;
    }
  }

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
      return null;
    }
  }

  private parseYamlFrontmatter(raw: string): Record<string, any> {
    const result: Record<string, any> = {};

    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const colonIndex = trimmed.indexOf(":");
      if (colonIndex === -1) continue;

      const key = trimmed.slice(0, colonIndex).trim();
      let value: any = trimmed.slice(colonIndex + 1).trim();

      if (value.startsWith("[") && value.endsWith("]")) {
        value = value.slice(1, -1).split(",").map((v: string) => v.trim());
      }
      else if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      else if (value === "true") value = true;
      else if (value === "false") value = false;
      else if (!isNaN(Number(value))) value = Number(value);

      result[key] = value;
    }

    return result;
  }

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
      return null;
    }
  }

  async getSkillsDirectory(): Promise<string | null> {
    const locations = [
      `${this.claudeDir}/skills`,
      `${this.claudeDir}/.skills`,
      `${this.getHomeDirectory()}/.claude/skills`,
    ];

    for (const path of locations) {
      if (fileManager.exists(path)) {
        return path;
      }
    }

    return null;
  }

  async listSkills(): Promise<string[]> {
    try {
      const skillsDir = await this.getSkillsDirectory();
      if (!skillsDir) return [];

      const files = await fileManager.findFiles(skillsDir, "*.md", true);
      return files;
    } catch (e) {
      return [];
    }
  }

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
      return null;
    }
  }

  getConfig(): IClaudeCodeConfig | null {
    return this.config;
  }
}

export default new ClaudeCodeConfig();
