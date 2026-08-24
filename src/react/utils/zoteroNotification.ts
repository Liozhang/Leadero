/**
 * zoteroNotification — Zotero-native notification helpers for React.
 *
 * Wraps two native surfaces:
 *   - Zotero.ProgressWindow (iframe-safe, docked inside Zotero)
 *   - ProgressWindowManager (batch operations with per-item progress)
 *
 * Usage:
 *   import { zoteroNotify, zoteroProgressStart, zoteroProgressAdd, zoteroProgressClose } from '@/utils/zoteroNotification';
 *
 *   // One-shot:
 *   zoteroNotify(getString("save-note-success"));
 *
 *   // Batch:
 *   const winId = zoteroProgressStart(getString("batch-delete-title"));
 *   for (...) {
 *     zoteroProgressAdd(winId, `Deleted ${title}`);
 *   }
 *   zoteroProgressClose(winId);
 */

import { showProgressNotification } from "../../core/tracking/NotificationHelper";
import progressWindowManager from "../../core/progress/ProgressWindowManager";

/** Show a one-shot Zotero-native notification. */
export function zoteroNotify(message: string): void {
  showProgressNotification("LeadeRo", message);
}

/** Persistent progress window handle. */
export interface ZoteroProgressHandle {
  addLine(text: string): void;
  close(): void;
}

/** Create a persistent progress window for batch operations. */
export function zoteroProgressStart(title: string): ZoteroProgressHandle {
  const windowID = progressWindowManager.create({ title, canClose: true });
  return {
    addLine(text: string) {
      progressWindowManager.addLines(windowID, [{ text, icon: "·" }]);
    },
    close() {
      progressWindowManager.close(windowID);
    },
  };
}
