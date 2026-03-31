/**
 * SkillHub Types
 *
 * Compatible with OpenClaw's skill metadata format.
 * Simplified for Zotero environment (no brew/npm/go installers).
 */

/**
 * Skill metadata (compatible with OpenClaw OpenClawSkillMetadata)
 */
export interface SkillMetadata {
  /** Unique skill identifier */
  skillKey: string;
  /** Display name */
  name: string;
  /** Description */
  description: string;
  /** Icon emoji */
  emoji?: string;
  /** Project homepage */
  homepage?: string;
  /** Semantic version */
  version?: string;
  /** Author name */
  author?: string;
  /** Search tags */
  tags?: string[];
  /** Required Zotero version */
  zoteroVersion?: string;
  /** Required config keys */
  requires?: {
    config?: string[];
  };
}

/**
 * Skill registry entry (from ClawHub index)
 */
export interface SkillRegistryEntry {
  /** Unique key */
  skillKey: string;
  /** Display name */
  name: string;
  /** Description */
  description: string;
  /** Version string */
  version: string;
  /** Author */
  author: string;
  /** Tags */
  tags: string[];
  /** Download count */
  downloads: number;
  /** Community rating (0-5) */
  rating: number;
  /** Direct download URL (raw markdown) */
  url: string;
  /** Homepage URL */
  homepage?: string;
  /** Creation timestamp */
  createdAt: number;
  /** Last update timestamp */
  updatedAt: number;
}

/**
 * Skill install result
 */
export interface SkillInstallResult {
  /** Whether install succeeded */
  success: boolean;
  /** Skill key */
  skillKey: string;
  /** Human-readable message */
  message: string;
  /** Installation file path */
  installedTo?: string;
}

/**
 * Installed skill record
 */
export interface InstalledSkill {
  /** Skill key */
  skillKey: string;
  /** Installed version */
  version: string;
  /** Installation timestamp */
  installedAt: number;
  /** Source URL */
  sourceUrl?: string;
}

/**
 * Skill scan result
 */
export interface SkillScanResult {
  /** Whether the skill is safe to install */
  safe: boolean;
  /** Warning messages */
  warnings: string[];
}

/**
 * ClawHub registry index format
 */
export interface ClawHubIndex {
  /** Index format version */
  version: number;
  /** Last update timestamp */
  updatedAt: string;
  /** Available skills */
  skills: SkillRegistryEntry[];
}
