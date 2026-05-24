/**
 * SkillHub - Skill marketplace compatible with OpenClaw SkillHub
 *
 * Fetches skill index from SkillHub (or compatible registry),
 * supports search, install, uninstall, and update.
 */

import type { SkillRegistryEntry, LeaderoSkillIndex, SkillInstallResult } from "./types";
import * as SkillInstaller from "./SkillInstaller";
import { getPref } from "../../utils/prefs";

class SkillHub {
  private cachedRegistry: SkillRegistryEntry[] | null = null;
  private cacheTimestamp = 0;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await SkillInstaller.initialize();
    this.initialized = true;
  }

  destroy(): void {
    this.cachedRegistry = null;
    this.cacheTimestamp = 0;
    this.initialized = false;
  }

  // ==================== Browse ====================

  async search(
    query: string,
    opts?: { tags?: string[] },
  ): Promise<SkillRegistryEntry[]> {
    const registry = await this.fetchRegistry();
    const q = query.toLowerCase();

    return registry.filter((entry) => {
      const textMatch =
        entry.name.toLowerCase().includes(q) ||
        (entry.description ?? "").toLowerCase().includes(q) ||
        entry.skillKey.toLowerCase().includes(q) ||
        (entry.author ?? "").toLowerCase().includes(q);

      const tagMatch =
        !opts?.tags?.length ||
        opts.tags.some((t) => entry.tags.some((et) => et.toLowerCase() === t.toLowerCase()));

      return textMatch && tagMatch;
    });
  }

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

  async listFeatured(limit: number = 10): Promise<SkillRegistryEntry[]> {
    const registry = await this.fetchRegistry();
    return registry
      .sort((a, b) => (b.downloads ?? 0) - (a.downloads ?? 0) || b.rating - a.rating)
      .slice(0, limit);
  }

  async getDetail(skillKey: string): Promise<SkillRegistryEntry | null> {
    const registry = await this.fetchRegistry();
    return registry.find((e) => e.skillKey === skillKey) ?? null;
  }

  async listAll(): Promise<SkillRegistryEntry[]> {
    return this.fetchRegistry();
  }

  // ==================== Install/Uninstall ====================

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

  async uninstall(skillKey: string): Promise<boolean> {
    return SkillInstaller.uninstall(skillKey);
  }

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

  async listInstalled() {
    return SkillInstaller.listInstalled();
  }

  async isInstalled(skillKey: string): Promise<boolean> {
    return SkillInstaller.isInstalled(skillKey);
  }

  // ==================== Private ====================

  private async fetchRegistry(): Promise<SkillRegistryEntry[]> {
    const expiry = (getPref("skillhub.cacheExpiry") as number) || 3_600_000;

    if (this.cachedRegistry && Date.now() - this.cacheTimestamp < expiry) {
      return this.cachedRegistry;
    }

    const registryUrl = getPref("skillhub.registryUrl") as string;
    if (!registryUrl) {
      return this.cachedRegistry || [];
    }

    try {
      const response = await Zotero.HTTP.request("GET", registryUrl, {
        responseType: "text",
        headers: {
          Accept: "application/json",
          "X-Plugin-Name": "leadero",
          "X-Leadero-Version": "0.1.0",
          "X-Addon-ID": "leadero@leadero.dev",
        },
      });

      if (response.status !== 200) {
        return this.cachedRegistry || [];
      }

      const index: LeaderoSkillIndex = JSON.parse(response.responseText ?? "{}");

      if (!index.version || !Array.isArray(index.skills)) {
        return this.cachedRegistry || [];
      }

      this.cachedRegistry = index.skills;
      this.cacheTimestamp = Date.now();
      return this.cachedRegistry;
    } catch (e) {
      return this.cachedRegistry || [];
    }
  }
}

export default new SkillHub();
