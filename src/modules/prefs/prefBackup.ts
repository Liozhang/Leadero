/**
 * Backup preference panel UI logic.
 * Manages checkbox states for data groups and displays backup status.
 */

import { getPref, setPref } from "../../utils/prefs";
import { getString } from "../../utils/locale";
import { formatBytes } from "../../utils/format";
import { formatTimestamp as formatTime } from "../../utils/formatTime";
import manager, {
  type BackupStatus,
  TABLE_GROUPS,
} from "../../core/sync/WebDAVBackupManager";

const ALL_GROUP_IDS = Object.keys(TABLE_GROUPS);
const DEFAULT_GROUPS = ALL_GROUP_IDS.filter((g) => g !== "embeddings");

export function initBackupUI(doc: Document) {
  // Initialize checkboxes from pref
  const savedGroups = (getPref("backup.selectedGroups") as string) || DEFAULT_GROUPS.join(",");
  const selected = new Set(savedGroups.split(",").filter(Boolean));

  for (const group of ALL_GROUP_IDS) {
    const checkbox = doc.getElementById(
      `leadero-backup-group-${group}`,
    ) as HTMLInputElement | null;
    if (checkbox) {
      checkbox.checked = selected.has(group);
      checkbox.addEventListener("change", () => {
        saveGroupSelections(doc);
      });
    }
  }

  // Load backup status
  updateBackupStatusDisplay(doc);
}

function saveGroupSelections(doc: Document): void {
  const selected: string[] = [];
  for (const group of ALL_GROUP_IDS) {
    const checkbox = doc.getElementById(
      `leadero-backup-group-${group}`,
    ) as HTMLInputElement | null;
    if (checkbox?.checked) {
      selected.push(group);
    }
  }
  setPref("backup.selectedGroups", selected.join(",") as any);
}

export async function updateBackupStatusDisplay(doc: Document): Promise<void> {
  const detailEl = doc.getElementById("leadero-backup-detail") as HTMLElement | null;
  if (!detailEl) return;

  const status: BackupStatus = getLastStatusFromPref();

  if (!status.lastTime) {
    detailEl.textContent = getString("pref-webdav-backup-never");
    return;
  }

  let text = getString("pref-webdav-backup-last-time", {
    args: {
      date: formatTime(status.lastTime),
      size: formatBytes(status.lastMainSize ?? 0),
    },
  });

  if (status.lastEmbTime) {
    text += "\n" + getString("pref-webdav-backup-emb-status", {
      args: {
        status: `${formatTime(status.lastEmbTime)} (${formatBytes(status.lastEmbSize ?? 0)})`,
      },
    });
  } else {
    text += "\n" + getString("pref-webdav-backup-emb-not-backed-up");
  }

  detailEl.textContent = text;
}

function getLastStatusFromPref(): BackupStatus {
  try {
    const raw = getPref("backup.lastStatus") as string;
    if (raw) return JSON.parse(raw) as BackupStatus;
  } catch (e) {
    Zotero.debug("leadero: [backup] parse backup.lastStatus pref failed: " + (e ?? ""));
  }
  return {
    lastTime: null,
    lastMainSize: null,
    lastEmbTime: null,
    lastEmbSize: null,
    lastGroups: DEFAULT_GROUPS,
  };
}

export function getSelectedGroups(doc: Document): string[] {
  const savedGroups = (getPref("backup.selectedGroups") as string) || DEFAULT_GROUPS.join(",");
  return savedGroups.split(",").filter(Boolean);
}
