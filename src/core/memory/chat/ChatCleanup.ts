/**
 * Session / soul / global cleanup operations.
 *
 * These cascade deletes across multiple Leadero tables that reference chat
 * sessions (agent_sessions, experience_log, reflections, summary-tier memory,
 * token_usage). The related-table ensure step dynamically imports sibling
 * stores so initialization happens lazily and only when a cleanup is requested.
 */

import undoStore from "../../agent/UndoStore";

/**
 * Ensure all related stores are initialized before cascading deletes.
 *
 * This is required because the related tables (leadero_agent_sessions,
 * leadero_experience_log, etc.) may not exist yet if a cleanup runs before
 * those stores have been initialized. We dynamically import + initialize
 * them on demand rather than at module load (avoids circular import issues).
 */
export async function ensureRelatedTables(): Promise<void> {
  const [
    { default: experienceStore },
    { default: agentSessionStore },
    { default: memoryStore },
    { default: tokenUsageStore },
  ] = await Promise.all([
    import("../../experience/ExperienceStore"),
    import("../../agent/AgentSessionStore"),
    import("../MemoryStore"),
    import("../../ai/TokenUsageStore"),
  ]);
  await Promise.all([
    experienceStore.initialize(),
    agentSessionStore.initialize(),
    memoryStore.initialize(),
    tokenUsageStore.initialize(),
  ]);
}

/**
 * Delete a single session and cascade-clean all referencing tables.
 *
 * Clears the undo stack first to avoid memory leaks from dangling state.
 */
export async function deleteSession(id: string): Promise<void> {
  // Clear undo stack for this session to prevent memory leak
  undoStore.clear(id);

  await ensureRelatedTables();

  await Zotero.DB.executeTransaction(async () => {
    // Delete from related tables that reference this session
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_agent_permissions WHERE leader_session_id = ?",
      [id],
    );
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_agent_sessions WHERE leader_session_id = ?",
      [id],
    );
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_experience_log WHERE session_id = ?",
      [id],
    );
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_reflections WHERE session_id = ?",
      [id],
    );
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_memory WHERE tier = 'summary' AND key = ?",
      [id],
    );

    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE session_id = ?",
      [id],
    );

    // Clean up token usage records for this session
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_token_usage WHERE session_id = ?",
      [id],
    );

    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_sessions WHERE id = ?",
      [id],
    );
  });
}

/**
 * Delete all sessions + messages for a soul, cascading through related tables.
 *
 * Uses batched IN-clauses (BATCH_SIZE=900) to stay under SQLite's 999-host-
 * parameter safety limit.
 */
export async function clearSoulHistory(soulId: string): Promise<void> {
  await ensureRelatedTables();

  await Zotero.DB.executeTransaction(async () => {
    // Collect session IDs before deleting sessions (needed for related tables)
    const sessionRows = (await Zotero.DB.queryAsync(
      "SELECT id FROM leadero_chat_sessions WHERE soul_id = ?",
      [soulId],
    )) as Array<{ id: string }>;
    const sessionIds = (sessionRows || []).map((r) => r.id);

    if (sessionIds.length > 0) {
      // Batch delete from related tables in chunks of 900 (SQLite variable limit safety margin)
      const BATCH_SIZE = 900;
      for (let i = 0; i < sessionIds.length; i += BATCH_SIZE) {
        const batch = sessionIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");

        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_agent_permissions WHERE leader_session_id IN (${placeholders})`,
          batch,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_agent_sessions WHERE leader_session_id IN (${placeholders})`,
          batch,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_experience_log WHERE session_id IN (${placeholders}) AND soul_id = ?`,
          [...batch, soulId],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_reflections WHERE session_id IN (${placeholders}) AND soul_id = ?`,
          [...batch, soulId],
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_memory WHERE tier = 'summary' AND key IN (${placeholders})`,
          batch,
        );
      }
    }

    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_messages WHERE soul_id = ?",
      [soulId],
    );
    await Zotero.DB.queryAsync(
      "DELETE FROM leadero_chat_sessions WHERE soul_id = ?",
      [soulId],
    );
  });
}

/**
 * Delete all chat history across all souls, cascading through related tables.
 *
 * Also clears all undo stacks (they are session-scoped and now orphaned).
 */
export async function clearAllHistory(): Promise<void> {
  await ensureRelatedTables();

  await Zotero.DB.executeTransaction(async () => {
    // Clear related tables that reference chat sessions
    await Zotero.DB.queryAsync("DELETE FROM leadero_agent_permissions");
    await Zotero.DB.queryAsync("DELETE FROM leadero_agent_sessions");
    await Zotero.DB.queryAsync("DELETE FROM leadero_experience_log");
    await Zotero.DB.queryAsync("DELETE FROM leadero_reflections");
    await Zotero.DB.queryAsync("DELETE FROM leadero_memory WHERE tier = 'summary'");

    // Clear primary chat tables
    await Zotero.DB.queryAsync("DELETE FROM leadero_chat_messages");
    await Zotero.DB.queryAsync("DELETE FROM leadero_chat_sessions");
  });

  // Clear orphaned undo stacks for all sessions
  undoStore.clearAll();
}
