/**
 * create-skill handler.
 *
 * Writes a .md file to the custom skills directory and reloads
 * the appropriate manager so the new skill/tool is immediately available.
 *
 * Three modes:
 *   - code-based tool: language + code → SkillManager (tool layer)
 *   - workflow skill:  allowedTools + body → workflow SkillManager
 *   - plain tool:      (neither) → SkillManager (tool layer)
 */

import fileManager from "../../../files/FileManager";
import SkillManager from "../../SkillManager";
import { getCustomSkillPath, ensureCustomSkillDir } from "./custom-skill-path";
import { CreateSkillArgs, buildSkillMarkdown, buildWorkflowSkillMarkdown } from "./skill-markdown";

// Re-export for backward compatibility
export type { CreateSkillArgs };

export async function createSkill(
  args: CreateSkillArgs,
): Promise<{ success: boolean; skillId: string; filePath?: string; error?: string }> {
  // 1. Validate required fields
  if (!args.id || !args.name || !args.description) {
    return {
      success: false,
      skillId: args.id || "",
      error: "id, name, and description are required",
    };
  }

  // 2. Validate ID format (kebab-case)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(args.id)) {
    return {
      success: false,
      skillId: args.id,
      error: "Skill ID must be kebab-case (e.g., my-analysis-skill)",
    };
  }

  // 3. Ensure custom skills directory exists
  const dirOk = await ensureCustomSkillDir();
  if (!dirOk) {
    return {
      success: false,
      skillId: args.id,
      error: "Failed to create skills directory",
    };
  }

  // 4. Determine if this is a workflow skill
  const isWorkflowSkill = !!(args.allowedTools && args.allowedTools.length > 0 && args.body);

  // 5. Build markdown content
  const content = isWorkflowSkill
    ? buildWorkflowSkillMarkdown(args)
    : buildSkillMarkdown(args);

  // 6. Write file
  const filePath = getCustomSkillPath(args.id);
  try {
    await fileManager.putContentsAsync(filePath, content);
  } catch (e: any) {
    return {
      success: false,
      skillId: args.id,
      error: `Failed to write skill file: ${e.message}`,
    };
  }

  // 7. Reload skill manager (reloads both tools and skills)
  try {
    await SkillManager.reload();
  } catch {
    // Non-fatal: file exists but may not be loaded yet
  }

  return {
    success: true,
    skillId: args.id,
    filePath,
  };
}
