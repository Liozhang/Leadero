/**
 * Soul (personality) type definitions.
 */

export interface SoulConfig {
  id: string;
  name: string;
  personality: string;
  values?: string;
  constraints?: string;
  examples?: string;
  systemPrompt?: string;
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SoulFrontmatter {
  id: string;
  name: string;
  personality: string;
  values?: string;
  constraints?: string;
}

export interface ParsedSoul {
  frontmatter: SoulFrontmatter;
  body: string;
}
