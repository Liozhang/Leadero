import type { AIMessage } from "../../types/ai";
import type { AgentEngine } from "./AgentEngine";
import contextCompactor from "./ContextTruncator";
import { buildCompactBoundary } from "./ContextTruncator";
import { generateResearchSummary } from "./ConversationCompactor";

/**
 * Error recovery logic extracted from AgentEngine.executeInternal.
 * Receives the AgentEngine instance so it can read/modify internal state.
 */

/**
 * Emergency compact: aggressively compress history when API reports context overflow.
 * Falls back to hard truncation (keep only recent messages) if AI summarization fails.
 */
export async function emergencyCompact(
  engine: AgentEngine,
  messages: AIMessage[],
  question: string,
): Promise<AIMessage[] | null> {
  const KEEP_RECENT = 6; // 3 rounds (user+assistant pairs)
  if (messages.length <= KEEP_RECENT + 1) return null; // nothing to compress

  const systemMsg = messages[0];
  const history = messages.slice(1);
  const oldMessages = history.slice(0, -KEEP_RECENT);
  const recentMessages = history.slice(-KEEP_RECENT);

  // Try AI summarization first
  const summary = await summarizeConversation(question, oldMessages);
  if (summary) {
    // F2: Build compact boundary for emergency compress
    const boundaryMeta = buildCompactBoundary(oldMessages, "emergency_compress", engine.getIteration());

    const compacted = [
      systemMsg,
      {
        role: "user" as const,
        content: [
          `Question: ${question}`,
          "[Earlier conversation was compressed due to context limit]",
          `Compressed Summary: ${summary}`,
          boundaryMeta.boundaryText,
        ].join("\n"),
        _compactBoundary: boundaryMeta.metadata,
      },
      ...recentMessages,
    ];
    // Also run aggressive score-based truncation on remaining messages
    contextCompactor.compact(compacted, { aggressive: true });
    return compacted;
  }

  // F2: Build compact boundary for hard truncation fallback
  const fallbackBoundary = buildCompactBoundary(oldMessages, "emergency_compress", engine.getIteration());

  // Fallback: hard truncation — keep only recent messages (better than failing)
  const fallback = [
    systemMsg,
    {
      role: "user" as const,
      content: `[Context overflow — earlier conversation was discarded. Only the most recent messages are preserved.]\n${fallbackBoundary.boundaryText}\nQuestion: ${question}`,
      _compactBoundary: fallbackBoundary.metadata,
    },
    ...recentMessages,
  ];
  contextCompactor.compact(fallback, { aggressive: true });
  return fallback;
}

/**
 * Compress conversation history into structured summary.
 * Works across all providers (not just Tongyi).
 * Returns empty string on failure (graceful degradation).
 */
export async function summarizeConversation(
  _question: string,
  history: AIMessage[],
): Promise<string> {
  const messages = history.slice(-25).map(m => ({
    role: m.role,
    content: m.content || "",
  }));
  return generateResearchSummary(messages);
}

/**
 * After compaction, recover paper references (Zotero items) that were in
 * the truncated messages by extracting [[itemId:N]] patterns from the summary
 * and injecting lightweight metadata references.
 */
export async function recoverPaperReferences(
  messages: AIMessage[],
  summary: string,
  contextLimitRemaining: number = 1500,
): Promise<void> {
  const ids: number[] = [];
  const idSet = new Set<number>();

  // F2: First check _compactBoundary.keyItems (reliable, structured metadata)
  for (const m of messages) {
    if (m._compactBoundary?.keyItems) {
      for (const id of m._compactBoundary.keyItems) {
        if (!idSet.has(id)) {
          idSet.add(id);
          ids.push(id);
        }
      }
    }
  }

  // Then fall back to scanning summary text for [[itemId:N]] patterns
  const itemIdPattern = /\[\[itemId:(\d+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = itemIdPattern.exec(summary)) !== null) {
    const id = parseInt(match[1], 10);
    if (!isNaN(id) && !idSet.has(id)) {
      idSet.add(id);
      ids.push(id);
    }
  }

  if (ids.length === 0) return;

  // Also check for "Zotero Items:" line in summary (from structured compact)
  const zoteroLineMatch = summary.match(/Zotero Items:\s*([\d,\s]+)/);
  if (zoteroLineMatch) {
    for (const part of zoteroLineMatch[1].split(",")) {
      const id = parseInt(part.trim(), 10);
      if (!isNaN(id) && !idSet.has(id)) {
        idSet.add(id);
        ids.push(id);
      }
    }
  }

  if (ids.length === 0) return;

  // Check which items are already referenced in remaining messages
  const remainingText = messages.map(m => typeof m.content === "string" ? m.content : "").join(" ");
  const newIds = ids.filter(id => !remainingText.includes(`[[itemId:${id}]]`));
  if (newIds.length === 0) return;

  // Dynamic budget: limit by remaining context space (max ~300 tokens per item)
  const METADATA_TOKENS_PER_ITEM = 300;
  const maxItems = Math.max(1, Math.floor(contextLimitRemaining / METADATA_TOKENS_PER_ITEM));
  const cappedIds = newIds.slice(0, Math.min(maxItems, 10));
  const refs: string[] = [];
  for (const itemId of cappedIds) {
    try {
      const contextBudgetManager = (await import("./ContextBudgetManager")).default;
      const ctx = await contextBudgetManager.resolveItemContext(itemId, METADATA_TOKENS_PER_ITEM);
      const info = [ctx.title];
      if (ctx.metadata) info.push(ctx.metadata.slice(0, 200));
      refs.push(`  - [[itemId:${itemId}]] ${info.join(" | ")}`);
    } catch {
      // Item may have been deleted — skip silently
    }
  }

  if (refs.length > 0) {
    // Merge into existing user message (messages[1]) rather than splicing a new one
    // to preserve conversation structure: system → user(question+refs) → assistant...
    const refBlock = `\n\n[Paper references from earlier conversation (metadata only, full text was in truncated messages):\n${refs.join("\n")}]`;
    if (messages.length > 1 && typeof messages[1].content === "string") {
      messages[1].content += refBlock;
    } else {
      messages.splice(1, 0, {
        role: "user" as const,
        content: refBlock.slice(2),
      });
    }
  }
}
