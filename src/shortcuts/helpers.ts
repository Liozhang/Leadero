import chatWindowManager from "../ui/chat/ChatWindowManager";

/**
 * Show batch operation result in chat window
 */
export async function showBatchResult(title: string, result: any): Promise<void> {
  const chatWin = await chatWindowManager.openChat();
  if (!chatWin) return;
  await new Promise(r => setTimeout(r, 500));
  const failed = result.results?.filter((r: any) => !r.success).length ?? 0;
  const changed = result.results?.filter((r: any) => r.changed || r.renamed || r.wasConverted).length ?? 0;
  await chatWin.addSystemMessage(
    `**${title}**\n\n` +
    `Total: ${result.total} | Succeeded: ${result.succeeded} | Failed: ${result.failed}` +
    (changed > 0 ? ` | Changed: ${changed}` : "") +
    (failed > 0
      ? `\n\nErrors:\n${result.results.filter((r: any) => !r.success).slice(0, 5).map((r: any) => `- [${r.itemId}] ${r.error}`).join("\n")}`
      : "\n\nAll operations completed successfully.")
  );
}

/**
 * Open chat window and wait for it to be ready
 */
export const openChatAndReady = async () => {
  const cw = await chatWindowManager.openChat();
  if (!cw) return null;
  await new Promise(r => setTimeout(r, 500));
  return cw;
};
