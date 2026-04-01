/**
 * SkillHub Types
 *
 * Compatible with OpenClaw's skill metadata format.
 * Simplified for Zotero environment (no brew/npm/go installers).
 */

export interface SkillMetadata {
  name: string;
  emoji?: string;
  version?: string;
  tags?: string[];
  /** Required Zotero version */
  zoteroVersion?: string;
  /** Required config keys */
  requires?: {
    config?: string[];
  };
}

export interface SkillRegistryEntry {
  name: string;
  version: string;
  tags: string[];
  rating: number;
  homepage?: string;
  updatedAt: number;
}

export interface SkillInstallResult {
  skillKey: string;
  /** Human-readable message */
  message: string;
  /** Installation file path */
  installedTo?: string;
}

export interface InstalledSkill {
  version: string;
  sourceUrl?: string;
}

export interface SkillScanResult {
  /** Whether the skill is safe to install */
  safe: boolean;
  /** Warning messages */
  warnings: string[];
}

export interface ClawHubIndex {
  updatedAt: string;
