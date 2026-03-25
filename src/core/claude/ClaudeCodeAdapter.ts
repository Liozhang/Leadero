/**
 * ClaudeCodeAdapter - Adapter for claude-code integration
 *
 * Synchronizes claude-code configuration with zotero-claw.
 * Imports skills, souls, and API settings from claude-code.
 *
 * @module core/claude/ClaudeCodeAdapter
 */

import { log, logError } from "../../utils/logger";
import ClaudeCodeConfig, { type ClaudeMarkdownConfig } from "./ClaudeCodeConfig";
import SoulManager from "../soul/SoulManager";
import SkillManager from "../skill/SkillManager";
import { getPref, setPref } from "../../utils/prefs";
import fileManager from "../files/FileManager";

/**
 * Import status
 */
export interface ImportStatus {
  claudeCodeInstalled: boolean;
  configImported: boolean;
  skillsImported: number;
  soulImported: boolean;
  customInstructions: boolean;
  errors: string[];
}

/**
 * Claude Code adapter
 */
export class ClaudeCodeAdapter {
  private config = ClaudeCodeConfig;
  private importedSkills = new Set<string>();

  /**
   * Check if claude-code is available
   */
  async isAvailable(): Promise<boolean> {
    return await this.config.isAvailable();
  }

  /**
   * Import claude-code configuration to zotero-claw preferences
   */
  async importConfig(): Promise<boolean> {
    try {
      const claudeConfig = await this.config.loadConfig();
      if (!claudeConfig) {
        log("[ClaudeCodeAdapter] No claude-code config to import");
        return false;
      }

      let imported = false;

      // Import API key if available
      if (claudeConfig.apiKey && !getPref("ai.anthropic.apiKey")) {
        setPref("ai.anthropic.apiKey", claudeConfig.apiKey);
        log("[ClaudeCodeAdapter] Imported API key from claude-code");
        imported = true;
      }

      // Import model preference
      if (claudeConfig.model && !getPref("ai.anthropic.model")) {
        setPref("ai.anthropic.model", claudeConfig.model);
        log("[ClaudeCodeAdapter] Imported model from claude-code:", claudeConfig.model);
        imported = true;
      }

      // Import API URL if custom
      if (claudeConfig.apiUrl && claudeConfig.apiUrl !== "https://api.anthropic.com") {
        setPref("ai.anthropic.baseUrl", claudeConfig.apiUrl);
        log("[ClaudeCodeAdapter] Imported API URL from claude-code:", claudeConfig.apiUrl);
        imported = true;
      }

      // Switch provider if needed
      if (claudeConfig.provider && claudeConfig.provider !== getPref("ai.provider")) {
        setPref("ai.provider", claudeConfig.provider);
        log("[ClaudeCodeAdapter] Switched provider to:", claudeConfig.provider);
        imported = true;
      }

      return imported;
    } catch (e) {
      logError("[ClaudeCodeAdapter] Failed to import config:", e);
      return false;
    }
  }

  /**
   * Import CLAUDE.md as a Soul
   */
  async importSoul(): Promise<boolean> {
    try {
      const soulData = await this.config.importAsSoul();
      if (!soulData) {
        log("[ClaudeCodeAdapter] No CLAUDE.md to import as Soul");
        return false;
      }

      // Create soul file
      const soulContent = `---
id: claude-code
name: ${soulData.name}
personality: ${soulData.personality}
values: ${soulData.values}
constraints: ${soulData.constraints}
---

## Instructions

${soulData.systemPrompt}
`;

      // Save to souls directory
      const soulsDir = `${(Zotero as any).DataDirectory}/souls`;
      await fileManager.createDirectory(soulsDir);

      const soulPath = `${soulsDir}/claude-code.md`;
      await fileManager.putContentsAsync(soulPath, soulContent);

      // Reload souls
      await SoulManager.loadSouls();

      log("[ClaudeCodeAdapter] Imported CLAUDE.md as Soul: claude-code");
      return true;
    } catch (e) {
      logError("[ClaudeCodeAdapter] Failed to import Soul:", e);
      return false;
    }
  }

  /**
   * Import claude-code skills
   */
  async importSkills(): Promise<number> {
    try {
      const skillFiles = await this.config.listSkills();
      if (skillFiles.length === 0) {
        log("[ClaudeCodeAdapter] No claude-code skills to import");
        return 0;
      }

      let imported = 0;

      for (const skillPath of skillFiles) {
        try {
          // Skip already imported skills
          if (this.importedSkills.has(skillPath)) {
            continue;
          }

          const skillContent = await this.config.importSkill(skillPath);
          if (!skillContent) {
            continue;
          }

          // Extract skill ID from content
          const idMatch = skillContent.match(/^id:\s*(\S+)/m);
          const skillId = idMatch ? idMatch[1] : `claude-${Date.now()}`;

          // Save to skills directory
          const skillsDir = `${(Zotero as any).DataDirectory}/skills`;
          await fileManager.createDirectory(skillsDir);

          const skillFileName = skillPath.split("/").pop() || `${skillId}.md`;
          const targetPath = `${skillsDir}/${skillFileName}`;

          await fileManager.putContentsAsync(targetPath, skillContent);

          this.importedSkills.add(skillPath);
          imported++;

          log(`[ClaudeCodeAdapter] Imported skill: ${skillId}`);
        } catch (e) {
          logError(`[ClaudeCodeAdapter] Failed to import skill ${skillPath}:`, e);
        }
      }

      // Reload skills
      if (imported > 0) {
        await SkillManager.loadSkills();
      }

      log(`[ClaudeCodeAdapter] Imported ${imported} claude-code skills`);
      return imported;
    } catch (e) {
      logError("[ClaudeCodeAdapter] Failed to import skills:", e);
      return 0;
    }
  }

  /**
   * Get custom instructions from CLAUDE.md
   */
  async getCustomInstructions(): Promise<string | null> {
    return await this.config.getCustomInstructions();
  }

  /**
   * Parse CLAUDE.md with frontmatter
   */
  async parseClaudeMarkdown(): Promise<ClaudeMarkdownConfig | null> {
    return await this.config.parseClaudeMarkdown();
  }

  /**
   * Run full import from claude-code
   */
  async runFullImport(): Promise<ImportStatus> {
    const status: ImportStatus = {
      claudeCodeInstalled: false,
      configImported: false,
      skillsImported: 0,
      soulImported: false,
      customInstructions: false,
      errors: [],
    };

    try {
      // Check availability
      status.claudeCodeInstalled = await this.isAvailable();

      if (!status.claudeCodeInstalled) {
        status.errors.push("claude-code not found in ~/.claude/");
        return status;
      }

      // Import config
      try {
        status.configImported = await this.importConfig();
      } catch (e) {
        status.errors.push(`Config import failed: ${(e as Error).message}`);
      }

      // Import soul
      try {
        status.soulImported = await this.importSoul();
      } catch (e) {
        status.errors.push(`Soul import failed: ${(e as Error).message}`);
      }

      // Import skills
      try {
        status.skillsImported = await this.importSkills();
      } catch (e) {
        status.errors.push(`Skills import failed: ${(e as Error).message}`);
      }

      // Check custom instructions
      try {
        const instructions = await this.getCustomInstructions();
        status.customInstructions = !!instructions;
      } catch (e) {
        status.errors.push(`Custom instructions check failed: ${(e as Error).message}`);
      }

      return status;
    } catch (e) {
      status.errors.push(`Import failed: ${(e as Error).message}`);
      return status;
    }
  }

  /**
   * Get claude-code config for display
   */
  async getStatus(): Promise<{
    available: boolean;
    configPath: string;
    hasConfig: boolean;
    hasCustomInstructions: boolean;
    skillsCount: number;
  }> {
    const available = await this.isAvailable();
    const config = await this.config.loadConfig();
    const instructions = await this.config.getCustomInstructions();
    const skills = await this.config.listSkills();

    return {
      available,
      configPath: this.config["configPath"],
      hasConfig: !!config,
      hasCustomInstructions: !!instructions,
      skillsCount: skills.length,
    };
  }
}

// Export singleton instance
export default new ClaudeCodeAdapter();
