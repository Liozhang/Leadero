import chatWindowManager from "../ui/chat/ChatWindowManager";
import { showProgressNotification } from "../core/tracking/NotificationHelper";
import { getString } from "../utils/locale";

/**
 * Selection guard (UX-H9): if no items are selected, notify the user
 * (same pattern as tracking.ts guards) and return false so the caller
 * can bail out instead of silently doing nothing.
 */
export function ensureSelection(ids: number[]): boolean {
  if (ids.length === 0) {
    showProgressNotification(
      getString("menuitem-leadero-label"),
      getString("ux3-menu-select-items-first" as any),
    );
    return false;
  }
  return true;
}

/**
 * Show batch operation result in chat window
 */
export async function showBatchResult(
  title: string,
  result: any,
): Promise<void> {
  const chatWin = await chatWindowManager.openChat();
  if (!chatWin) return;
  await new Promise((r) => setTimeout(r, 500));
  const failed = result.results?.filter((r: any) => !r.success).length ?? 0;
  const changed =
    result.results?.filter((r: any) => r.changed || r.renamed || r.wasConverted)
      .length ?? 0;
  await chatWin.addSystemMessage(
    `**${title}**\n\n` +
      `${getString("batch-result-total")}: ${result.total} | ${getString("batch-result-succeeded")}: ${result.succeeded} | ${getString("batch-result-failed")}: ${result.failed}` +
      (changed > 0
        ? ` | ${getString("batch-result-changed")}: ${changed}`
        : "") +
      (failed > 0
        ? `\n\n${getString("batch-result-errors")}:\n${result.results
            .filter((r: any) => !r.success)
            .slice(0, 5)
            .map((r: any) => `- [${r.itemId}] ${r.error}`)
            .join("\n")}`
        : `\n\n${getString("batch-result-success")}`),
  );
}

/**
 * Open chat window and wait for it to be ready
 */
export const openChatAndReady = async () => {
  const cw = await chatWindowManager.openChat();
  if (!cw) return null;
  await new Promise((r) => setTimeout(r, 500));
  return cw;
};
