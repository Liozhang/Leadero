
// ── Tool-layer types (single-step atomic operations) ──

export interface SkillConfig {
  id: string;
  name: string;
  description: string;
  category: string;
  parameters: SkillParameter[];
  handler?: string; // builtin handler function name
  language?: string; // for code-based custom skills
  code?: string; // source code to execute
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
  items?: Record<string, any>;
}

export interface SkillFrontmatter {
  id: string;
  name: string;
  description: string;
  category: string;
  handler?: string;
  language?: string;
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
  code?: string;
}

export interface SkillExecutionResult {
  success: boolean;
  data: any;
  error?: string;
}

// ── Skill-layer types (multi-step LLM workflows) ──

export interface Skill {
  id: string;
  name: string;
  description: string;
  allowedTools: string[];
  whenToUse?: string;
  arguments?: SkillArgument[];
  context?: "inline" | "fork";
  model?: string;
  body: string;
  source: "builtin" | "custom";
  isPreset: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface SkillArgument {
  name: string;
  description: string;
  required?: boolean;
  type?: string;
}
