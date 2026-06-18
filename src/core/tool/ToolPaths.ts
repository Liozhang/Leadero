/**
 * Shared path utilities for custom tool files.
 *
 * Centralises directory resolution, path building, and directory creation
 * so that tool-creator, tool-editor, and SkillInstaller all rely on the same logic.
 */

import fileManager from "../files/FileManager";
import { resolveHomeDir } from "../../utils/path";
import { getPref, setPref } from "../../utils/prefs";

const DEFAULT_TOOLS_DIR = "/.claude/skills";

/**
 * Returns the resolved absolute path of the custom tools directory.
 *
 * Resolution order:
 * 1. User-configured `skills.customDir` preference (if non-empty)
 * 2. `fallbackDir` parameter (if provided — used by SkillInstaller for Zotero data dir)
 * 3. `~/.claude/skills` (home directory default)
 *
 * Only persists the default path to prefs when no fallbackDir is used,
 * to avoid overwriting a caller-specific fallback with the global default.
 */
export function getCustomToolDir(fallbackDir?: string): string {
  let customDir = getPref("skills.customDir") as string;
  if (!customDir) {
    if (fallbackDir) {
      return fallbackDir;
    }
    customDir = resolveHomeDir() + DEFAULT_TOOLS_DIR;
    setPref("skills.customDir", customDir);
  }
  return resolveHomeDir(customDir);
}

/** Returns the full path for a given tool ID's `.md` file. */
export function getCustomToolPath(toolId: string): string {
  return getCustomToolDir() + "/" + toolId + ".md";
}

/**
 * Ensures the custom tools directory exists.
 * When `fallbackDir` is provided, uses it as the default instead of `~/.claude/skills`.
 * Returns the resolved directory path on success, or `null` on failure.
 */
export async function ensureCustomToolDir(fallbackDir?: string): Promise<string | null> {
  const dir = getCustomToolDir(fallbackDir);
  const ok = await fileManager.createDirectory(dir);
  return ok ? dir : null;
}
