/**
 * Skill Installer - Download, verify, and install skills from ClawHub
 */

import type { SkillRegistryEntry, SkillInstallResult } from "./types";
import { scanContent } from "./SkillScanner";
import { getPref } from "../../utils/prefs";
import { log, logError } from "../../utils/logger";
import SkillManager from "../skill/SkillManager";

const INSTALLED_TABLE = "zotero_claw_installed_skills";

/**
 * Initialize the installed skills table
 */
export async function initialize(): Promise<void> {
  await (Zotero as any).DB.queryAsync(
    "CREATE TABLE IF NOT EXISTS " + INSTALLED_TABLE + " (skill_key TEXT PRIMARY KEY, version TEXT NOT NULL, installed_at INTEGER NOT NULL, source_url TEXT)"
  );
  log("SkillInstaller initialized");
}

 /**
 * Install a skill from a registry entry
 */
export async function install(entry: SkillRegistryEntry): Promise<SkillInstallResult> {
  try {
    // 1. Download skill content
    log("Downloading skill: " + entry.skillKey + " from " + entry.url);
    const response = await (Zotero as any).HTTP.request("GET", entry.url, {
      responseType: "text",
    });

    if (response.status >= 400) {
      return {
        success: false,
        skillKey: entry.skillKey,
        message: "Download failed: HTTP " + response.status,
      };
    }

    const content = response.responseText;
    const filename = entry.skillKey + ".md";

    // 2. Security scan
    const scanResult = scanContent(content, filename);
    if (!scanResult.safe) {
      return {
        success: false,
        skillKey: entry.skillKey,
        message: "Security scan failed: " + (scanResult as any).warnings.join("; "),
      };
    }

    // 3. Get or create custom skills directory
    let customDir = getPref("skills.customDir") as string | undefined;
    if (!customDir) {
      const dataDir = (Zotero as any).DataDirectory?.dir;
      if (dataDir) {
        try {
          const dir = (Zotero as any).File.pathToFile(dataDir);
          dir.append("zotero-claw-skills");
          if (!dir.exists()) {
            dir.create((Components as any).interfaces.nsIFile.DIRECTORY_TYPE, 0o755);
          }
          customDir = dir.path;
        } catch {
          return {
            success: false,
            skillKey: entry.skillKey,
            message: "Cannot create skills directory",
          };
        }
      }
    }

    if (!customDir) {
      return {
        success: false,
        skillKey: entry.skillKey,
        message: "No custom skills directory available. Set one in preferences.",
      };
    }

    // 4. Write skill file
    const file = (Zotero as any).File.pathToFile(customDir);
    file.append(filename);
    await (Zotero as any).File.putContentsAsync(file, content);

    // 5. Record installation
    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + INSTALLED_TABLE + " (skill_key, version, installed_at, source_url) VALUES (?, ?, ?, ?)",
      [entry.skillKey, entry.version, Date.now(), entry.url],
    );

    // 6. Reload SkillManager
    try {
      await SkillManager.reload();
    } catch (e) {
      logError("Failed to reload SkillManager after install:", e);
    }

    log("Skill installed: " + entry.skillKey + " v" + entry.version);
    return {
      success: true,
      skillKey: entry.skillKey,
      message: "Installed " + entry.name + " v" + entry.version,
      installedTo: file.path,
    };
  } catch (e: any) {
    logError("Failed to install skill " + entry.skillKey + ":", e);
    return {
      success: false,
      skillKey: entry.skillKey,
      message: "Install error: " + (e?.message || String(e)),
    };
  }
}

/**
 * Uninstall a skill
 */
export async function uninstall(skillKey: string): Promise<boolean> {
  try {
    const customDir = getPref("skills.customDir") as string | undefined;
    if (customDir) {
      const file = (Zotero as any).File.pathToFile(customDir);
      file.append(skillKey + ".md");
      if (file.exists()) {
        file.remove(false);
      }
    }

    await (Zotero as any).DB.queryAsync(
      "DELETE FROM " + INSTALLED_TABLE + " WHERE skill_key = ?",
      [skillKey],
    );

    try {
      await SkillManager.reload();
    } catch (e) {
      logError("Failed to reload SkillManager after uninstall:", e);
    }

    log("Skill uninstalled: " + skillKey);
    return true;
  } catch (e) {
    logError("Failed to uninstall skill " + skillKey + ":", e);
    return false;
  }
}

/**
 * Check if an update is available
 */
export async function checkUpdate(
  skillKey: string,
  latestVersion: string,
): Promise<{ hasUpdate: boolean; currentVersion?: string }> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT version FROM " + INSTALLED_TABLE + " WHERE skill_key = ?",
    [skillKey],
  );
  if (!rows?.length) return { hasUpdate: false };
  return {
    hasUpdate: rows[0].version !== latestVersion,
    currentVersion: rows[0].version,
  };
}

/**
 * List all installed skills
 */
export async function listInstalled(): Promise<Array<{ skillKey: string; version: string; installedAt: number }>> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT skill_key, version, installed_at, source_url FROM " + INSTALLED_TABLE + " ORDER BY installed_at DESC",
  );
  return rows.map((r: any) => ({
    skillKey: r.skill_key,
    version: r.version,
    installedAt: r.installed_at,
    sourceUrl: r.source_url,
  }));
}

 /**
 * Check if a skill is installed
 */
export async function isInstalled(skillKey: string): Promise<boolean> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT 1 FROM " + INSTALLED_TABLE + " WHERE skill_key = ? LIMIT 1",
    [skillKey],
  );
  return rows?.length > 0;
 }