/**
 * Acceptance Test Setup — 验收测试通用工具。
 *
 * 封装 DB 查询、session 创建、清理等操作，让测试文件专注于行为验证。
 * 依赖真实 Zotero 环境（zotero-plugin test runner）。
 */

import { setupTestEnv, teardownTestEnv, createTestItem, createTestNote, trackId, type CleanupHandle } from "./zotero-test-env";

const ACCEPTANCE_TAG = "_leadero_acceptance_test";

// ── Session ID 生成 ──

export function createTestSessionId(prefix: string): string {
  return `accept-${prefix}-${Date.now()}`;
}

// ── DB 查询辅助 ──

export async function querySession(sessionId: string): Promise<any> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT * FROM leadero_chat_sessions WHERE id = ?",
    [sessionId]
  );
  return rows?.[0] ?? null;
}

export async function queryMessages(sessionId: string): Promise<any[]> {
  return await (Zotero as any).DB.queryAsync(
    "SELECT * FROM leadero_chat_messages WHERE session_id = ? ORDER BY timestamp ASC",
    [sessionId]
  );
}

export async function queryChildNotes(parentItemId: number): Promise<any[]> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT itemID FROM items WHERE parentItemID = ?",
    [parentItemId]
  );
  return rows ?? [];
}

export async function querySessionCount(): Promise<number> {
  const rows = await (Zotero as any).DB.queryAsync(
    "SELECT COUNT(*) as cnt FROM leadero_chat_sessions WHERE id LIKE 'accept-%'"
  );
  return rows?.[0]?.cnt ?? 0;
}

// ── Provider 配置 ──

export function setProviderConfig(provider: string, apiKey: string, model: string): void {
  Zotero.Prefs.set("extensions.zotero.leadero.ai.provider", provider, true);
  Zotero.Prefs.set(`extensions.zotero.leadero.ai.${provider}.apiKey`, apiKey, true);
  Zotero.Prefs.set(`extensions.zotero.leadero.ai.${provider}.model`, model, true);
}

// ── 带标记的 Item 创建 ──

export async function createAcceptanceItem(itemType: string, fields: Record<string, string>): Promise<number> {
  const item = await createTestItem(itemType, fields);
  try {
    const zItem = (Zotero as any).Items.get(item);
    zItem.addTag(ACCEPTANCE_TAG);
    await zItem.saveTx();
  } catch { /* best-effort */ }
  return item;
}

// ── 清理 ──

export async function cleanupAcceptanceData(): Promise<void> {
  const libraryID = (Zotero as any).Libraries.userLibraryID;
  const tagID = Zotero.Tags.getID(ACCEPTANCE_TAG);
  if (!tagID) return;

  try {
    const itemIDs = await Zotero.Tags.getTagItems(libraryID, tagID);
    if (itemIDs?.length > 0) {
      const items = (Zotero as any).Items.get(itemIDs);
      for (const item of items) {
        try { await item.eraseTx(); } catch { /* best-effort */ }
      }
    }
  } catch { /* best-effort */ }

  try {
    await (Zotero as any).DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE session_id LIKE 'accept-%'"
    );
    await (Zotero as any).DB.queryAsync(
      "DELETE FROM leadero_chat_sessions WHERE id LIKE 'accept-%'"
    );
  } catch { /* best-effort */ }
}

// ── 组合 setup/teardown ──

export async function setupAcceptanceTest(aiMockScenario?: string): Promise<CleanupHandle> {
  return setupTestEnv({ aiMockScenario });
}
