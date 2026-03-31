/**
 * SkillHub - Skill marketplace compatible with OpenClaw ClawHub
 *
 * Fetches skill index from ClawHub (or compatible registry),
 * supports search, install, uninstall, and update.
 */

import type { SkillRegistryEntry, ClawHubIndex, SkillInstallResult } from "./types";
import * as SkillInstaller from "./SkillInstaller";
import { getPref } from "../../utils/prefs";
import { log, logError } from "../../utils/logger";

class SkillHub {
  private cachedRegistry: SkillRegistryEntry[] | null = null;
  private cacheTimestamp = 0;
  private initialized = false;

  /**
   * Initialize SkillHub
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;
    await SkillInstaller.initialize();
    this.initialized = true;
    log("SkillHub initialized");
  }

  destroy(): void {
    this.cachedRegistry = null;
    this.cacheTimestamp = 0;
    this.initialized = false;
  }

  // ==================== Browse ====================

  /**
   * Search skills by query and/or tags
   */
  async search(
    query: string,
    opts?: { tags?: string[] },
  ): Promise<SkillRegistryEntry[]> {
    const registry = await this.fetchRegistry();
    const q = query.toLowerCase();

    return registry.filter((entry) => {
      const textMatch =
        entry.name.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.skillKey.toLowerCase().includes(q) ||
        entry.author.toLowerCase().includes(q);

      const tagMatch =
        !opts?.tags?.length ||
        opts.tags.some((t) => entry.tags.some((et) => et.toLowerCase() === t.toLowerCase()));

      return textMatch && tagMatch;
    });
  }

  /**
   * List all unique tags in the registry
   */
  async listCategories(): Promise<string[]> {
    const registry = await this.fetchRegistry();
    const tags = new Set<string>();
    for (const entry of registry) {
      for (const tag of entry.tags) {
        tags.add(tag);
      }
    }
    return Array.from(tags).sort();
  }

  /**
   * Get featured/popular skills
   */
  async listFeatured(limit: number = 10): Promise<SkillRegistryEntry[]> {
    const registry = await this.fetchRegistry();
    return registry
      .sort((a, b) => b.downloads - a.downloads || b.rating - a.rating)
      .slice(0, limit);
  }

  /**
   * Get details for a specific skill
   */
  async getDetail(skillKey: string): Promise<SkillRegistryEntry | null> {
    const registry = await this.fetchRegistry();
    return registry.find((e) => e.skillKey === skillKey) ?? null;
  }

  /**
   * List all available skills
   */
  async listAll(): Promise<SkillRegistryEntry[]> {
    return this.fetchRegistry();
  }

  // ==================== Install/Uninstall ====================

  /**
   * Install a skill by key
   */
  async install(skillKey: string): Promise<SkillInstallResult> {
    const entry = await this.getDetail(skillKey);
    if (!entry) {
      return {
        success: false,
        skillKey,
        message: `Skill not found in registry: ${skillKey}`,
      };
    }
    return SkillInstaller.install(entry);
  }

  /**
   * Uninstall a skill
   */
  async uninstall(skillKey: string): Promise<boolean> {
    return SkillInstaller.uninstall(skillKey);
  }

  /**
   * Update a skill to latest version
   */
  async update(skillKey: string): Promise<SkillInstallResult> {
    const entry = await this.getDetail(skillKey);
    if (!entry) {
      return {
        success: false,
        skillKey,
        message: `Skill not found in registry: ${skillKey}`,
      };
    }

    const updateCheck = await SkillInstaller.checkUpdate(skillKey, entry.version);
    if (!updateCheck.hasUpdate) {
      return {
        success: true,
        skillKey,
        message: `Already up to date (v${updateCheck.currentVersion})`,
      };
    }

    return SkillInstaller.install(entry);
  }

  // ==================== Installed ====================

  /**
   * List installed skills
   */
  async listInstalled() {
    return SkillInstaller.listInstalled();
  }

  /**
   * Check if a skill is installed
   */
  async isInstalled(skillKey: string): Promise<boolean> {
    return SkillInstaller.isInstalled(skillKey);
  }

  // ==================== Private ====================

  /**
   * Fetch and cache the skill registry from ClawHub
   */
  private async fetchRegistry(): Promise<SkillRegistryEntry[]> {
    const expiry = (getPref("skillhub.cacheExpiry") as number) || 3_600_000;

    // Return cached if fresh
    if (this.cachedRegistry && Date.now() - this.cacheTimestamp < expiry) {
      return this.cachedRegistry;
    }

    const registryUrl = getPref("skillhub.registryUrl") as string;
    if (!registryUrl) {
      log("SkillHub: No registry URL configured");
      return this.cachedRegistry || [];
    }

    try {
      log(`SkillHub: Fetching registry from ${registryUrl}`);
      const response = await Zotero.HTTP.request("GET", registryUrl, {
        responseType: "text",
        headers: { Accept: "application/json" },
      });

      if (response.status !== 200) {
        logError(`SkillHub: Registry fetch failed: HTTP ${response.status}`);
        return this.cachedRegistry || [];
      }

      const index: ClawHubIndex = JSON.parse(response.responseText);

      if (!index.version || !Array.isArray(index.skills)) {
        logError("SkillHub: Invalid registry format");
        return this.cachedRegistry || [];
      }

      this.cachedRegistry = index.skills;
      this.cacheTimestamp = Date.now();
      log(`SkillHub: Registry loaded (${index.skills.length} skills)`);
      return this.cachedRegistry;
    } catch (e) {
      logError("SkillHub: Failed to fetch registry:", e);
      return this.cachedRegistry || [];
    }
  }
}

// Singleton
export default new SkillHub();
