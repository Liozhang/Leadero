/**
 * Shared path utilities for custom skill files.
 *
 * Centralises directory resolution, path building, and directory creation
 * so that skill-creator and skill-editor can both rely on the same logic.
 */

import fileManager from "../../../files/FileManager";
import { resolveHomeDir } from "../../../../utils/path";
import { getPref, setPref } from "../../../../utils/prefs";

const DEFAULT_SKILLS_DIR = "/.claude/skills";

/** Returns the resolved absolute path of the custom skills directory. */
export function getCustomSkillDir(): string {
  let customDir = getPref("skills.customDir") as string;
  if (!customDir) {
    customDir = resolveHomeDir() + DEFAULT_SKILLS_DIR;
    setPref("skills.customDir", customDir);
  }
  return resolveHomeDir(customDir);
}

/** Returns the full path for a given skill ID's `.md` file. */
export function getCustomSkillPath(skillId: string): string {
  return getCustomSkillDir() + "/" + skillId + ".md";
}

/** Ensures the custom skills directory exists. Returns `true` on success. */
export async function ensureCustomSkillDir(): Promise<boolean> {
  return fileManager.createDirectory(getCustomSkillDir());
}
