/**
 * ClaudeCodeAdapter - Adapter for claude-code integration
 *
 * Synchronizes claude-code configuration with Leadero.
 * Imports skills, souls, and API settings from claude-code.
 *
 * @module core/claude/ClaudeCodeAdapter
 */

import ClaudeCodeConfig, { type ClaudeMarkdownConfig } from "./ClaudeCodeConfig";
import SoulManager from "../soul/SoulManager";
import SkillManager from "../skill/SkillManager";
import { getPref, setPref } from "../../utils/prefs";
import fileManager from "../files/FileManager";

export interface ImportStatus {
  claudeCodeInstalled: boolean;
  configImported: boolean;
  skillsImported: number;
  soulImported: boolean;
  customInstructions: boolean;
  errors: string[];
}

export class ClaudeCodeAdapter {
  private config = ClaudeCodeConfig;
  private importedSkills = new Set<string>();

  async isAvailable(): Promise<boolean> {
    return await this.config.isAvailable();
  }

  async importConfig(): Promise<boolean> {
    try {
      const claudeConfig = await this.config.loadConfig();
      if (!claudeConfig) {
        return false;
      }

      let imported = false;

      if (claudeConfig.apiKey && !getPref("ai.claude.apiKey")) {
        setPref("ai.claude.apiKey", claudeConfig.apiKey);
        imported = true;
      }

      if (claudeConfig.model && !getPref("ai.claude.model")) {
        setPref("ai.claude.model", claudeConfig.model);
        imported = true;
      }

      if (claudeConfig.apiUrl && claudeConfig.apiUrl !== "https://api.anthropic.com") {
        setPref("ai.claude.baseUrl", claudeConfig.apiUrl);
        imported = true;
      }

      if (claudeConfig.provider && claudeConfig.provider !== getPref("ai.provider")) {
        setPref("ai.provider", claudeConfig.provider);
        imported = true;
      }

      return imported;
    } catch (e) {
      return false;
    }
  }

  async importSoul(): Promise<boolean> {
    try {
      const soulData = await this.config.importAsSoul();
      if (!soulData) {
        return false;
      }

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

      const soulsDir = `${(Zotero as any).DataDirectory}/souls`;
      await fileManager.createDirectory(soulsDir);

      const soulPath = `${soulsDir}/claude-code.md`;
      await fileManager.putContentsAsync(soulPath, soulContent);

      await SoulManager.loadSouls();

      return true;
    } catch (e) {
      return false;
    }
  }

  async importSkills(): Promise<number> {
    try {
      const skillFiles = await this.config.listSkills();
      if (skillFiles.length === 0) {
        return 0;
      }

      let imported = 0;

      for (const skillPath of skillFiles) {
        try {
          if (this.importedSkills.has(skillPath)) {
            continue;
          }

          const skillContent = await this.config.importSkill(skillPath);
          if (!skillContent) {
            continue;
          }

          const idMatch = skillContent.match(/^id:\s*(\S+)/m);
          const skillId = idMatch ? idMatch[1] : `claude-${Date.now()}`;

          const skillsDir = `${(Zotero as any).DataDirectory}/skills`;
          await fileManager.createDirectory(skillsDir);

          const skillFileName = skillPath.split("/").pop() || `${skillId}.md`;
          const targetPath = `${skillsDir}/${skillFileName}`;

          await fileManager.putContentsAsync(targetPath, skillContent);

          this.importedSkills.add(skillPath);
          imported++;

        } catch (e) {
          Zotero.debug("[Leadero] Claude Code skill import error: " + e);
        }
      }

      if (imported > 0) {
        await SkillManager.loadSkills();
      }

      return imported;
    } catch (e) {
      return 0;
    }
  }

  async getCustomInstructions(): Promise<string | null> {
    return await this.config.getCustomInstructions();
  }

  async parseClaudeMarkdown(): Promise<ClaudeMarkdownConfig | null> {
    return await this.config.parseClaudeMarkdown();
  }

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
      status.claudeCodeInstalled = await this.isAvailable();

      if (!status.claudeCodeInstalled) {
        status.errors.push("claude-code not found in ~/.claude/");
        return status;
      }

      try {
        status.configImported = await this.importConfig();
      } catch (e) {
        status.errors.push(`Config import failed: ${(e as Error).message}`);
      }

      try {
        status.soulImported = await this.importSoul();
      } catch (e) {
        status.errors.push(`Soul import failed: ${(e as Error).message}`);
      }

      try {
        status.skillsImported = await this.importSkills();
      } catch (e) {
        status.errors.push(`Skills import failed: ${(e as Error).message}`);
      }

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

export default new ClaudeCodeAdapter();
