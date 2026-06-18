// ── Transitional type aliases (will be removed after full rename) ──
// New code should import from './tool' instead.

export type {
  ToolConfig as SkillConfig,
  ToolParameter as SkillParameter,
  ToolFrontmatter as SkillFrontmatter,
  ParsedTool as ParsedSkill,
  ToolExecutionResult as SkillExecutionResult,
  Workflow as Skill,
  WorkflowArgument as SkillArgument,
} from './tool';

export { type ToolErrorType } from './tool';
