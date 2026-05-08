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
  skillKey: string;  // Unique identifier
  name: string;
  version: string;
  tags: string[];
  rating: number;
  author?: string;  // Optional author
  description?: string;  // Short description
  homepage?: string;
  url?: string;  // Direct download URL
  downloads?: number;  // Download count
  updatedAt: number;
}

export interface SkillInstallResult {
  success: boolean;  // Whether installation succeeded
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

export interface LeaderoSkillIndex {
  version: string;  // Hub index version
  skills: SkillRegistryEntry[];  // List of available skills
  updatedAt: string;
}
