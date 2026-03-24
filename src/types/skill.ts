/**
 * Skill type definitions.
 */

export interface SkillConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  parameters: SkillParameter[];
  handler?: string; // builtin handler function name
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SkillParameter {
  name: string;
  type: string;
  description: string;
  required: boolean;
  enum?: string[];
  default?: any;
}

export interface SkillFrontmatter {
  id: string;
  name: string;
  description: string;
  category: string;
  handler?: string;
  parameters?: Array<{
    name: string;
    type: string;
    description: string;
    required?: boolean;
    enum?: string[];
    default?: any;
  }>;
}

export interface ParsedSkill {
  frontmatter: SkillFrontmatter;
  body: string;
}

export interface SkillExecutionResult {
  success: boolean;
  data: any;
  error?: string;
}
