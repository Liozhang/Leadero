/**
 * Skill Editor — get-skill, edit-skill, delete-skill
 *
 * Allows the AI agent to read, modify, and delete custom skills.
 * Builtin skills can be read but not edited or deleted.
 *
 * File I/O uses FileManager (Zotero.File → IOUtils fallback).
 * Validation reuses SkillParser (parseSkillDoc / parseSkillMarkdown).
 */

import fileManager from "../../../files/FileManager";
import { resolveHomeDir } from "../../../../utils/path";
import { getPref } from "../../../../utils/prefs";
import SkillManager from "../../SkillManager";
import { parseSkillMarkdown, parseSkillDoc } from "../../SkillParser";

// ── Path resolution ────────────────────────────────────────────

function getCustomSkillDir(): string {
  let customDir = getPref("skills.customDir") as string;
  if (!customDir) {
    customDir = resolveHomeDir() + "/.claude/skills";
  }
  return resolveHomeDir(customDir);
}

function getCustomSkillPath(skillId: string): string {
  return getCustomSkillDir() + "/" + skillId + ".md";
}

// ── get-skill ────────────────────────────────────────────────────

export async function getSkill(args: {
  skillId: string;
}): Promise<{
  success: boolean;
  skillId: string;
  content?: string;
  isBuiltin?: boolean;
  error?: string;
}> {
  const { skillId } = args;

  if (!skillId) {
    return { success: false, skillId: "", error: "skillId is required" };
  }

  // Check builtin first
  const builtinContent = SkillManager.getBuiltinSkillContent(skillId);
  if (builtinContent !== undefined) {
    return { success: true, skillId, content: builtinContent, isBuiltin: true };
  }

  // Check custom skill file
  const filePath = getCustomSkillPath(skillId);
  if (!fileManager.exists(filePath)) {
    return { success: false, skillId, error: `Skill "${skillId}" not found` };
  }

  try {
    const content = await fileManager.getContentsAsync(filePath);
    return { success: true, skillId, content };
  } catch (e: any) {
    return { success: false, skillId, error: `Failed to read skill: ${e.message}` };
  }
}

// ── edit-skill ───────────────────────────────────────────────────

export async function editSkill(args: {
  skillId: string;
  content: string;
}): Promise<{
  success: boolean;
  skillId: string;
  error?: string;
}> {
  const { skillId, content } = args;

  if (!skillId || !content) {
    return { success: false, skillId: skillId || "", error: "skillId and content are required" };
  }

  // Block builtin edits
  if (SkillManager.getBuiltinSkillContent(skillId) !== undefined) {
    return { success: false, skillId, error: "Cannot edit builtin skills" };
  }

  // Validate format before writing
  try {
    if (content.includes("allowed-tools")) {
      parseSkillDoc(content, "custom");
    } else {
      parseSkillMarkdown(content);
    }
  } catch (e: any) {
    return { success: false, skillId, error: `Invalid skill format: ${e.message}` };
  }

  // Write file
  const filePath = getCustomSkillPath(skillId);
  try {
    await fileManager.putContentsAsync(filePath, content);
  } catch (e: any) {
    return { success: false, skillId, error: `Failed to write skill file: ${e.message}` };
  }

  // Reload skill manager to pick up changes
  try {
    await SkillManager.reload();
  } catch {
    // Non-fatal: file is saved, will load on next restart
  }

  return { success: true, skillId };
}

// ── delete-skill ─────────────────────────────────────────────────

export async function deleteSkill(args: {
  skillId: string;
}): Promise<{
  success: boolean;
  skillId: string;
  error?: string;
}> {
  const { skillId } = args;

  if (!skillId) {
    return { success: false, skillId: "", error: "skillId is required" };
  }

  // Block builtin deletion
  if (SkillManager.getBuiltinSkillContent(skillId) !== undefined) {
    return { success: false, skillId, error: "Cannot delete builtin skills" };
  }

  const filePath = getCustomSkillPath(skillId);
  const deleted = await fileManager.delete(filePath);

  if (!deleted) {
    return { success: false, skillId, error: `Skill "${skillId}" not found` };
  }

  // Reload
  try {
    await SkillManager.reload();
  } catch {
    // Non-fatal
  }

  return { success: true, skillId };
}
