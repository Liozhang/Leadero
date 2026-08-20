import type { AIMessage } from "../../types/ai";
import contextCompactor from "./ContextTruncator";
import { buildCompactBoundary } from "./ContextTruncator";
import { generateResearchSummary } from "./ConversationCompactor";
import { extractItemIds } from "../../utils/extractItemIds";
import { getKeepRecentRounds, MESSAGES_PER_ROUND } from "./constants";

/**
 * Error recovery logic extracted from AgentEngine.executeInternal.
 * Receives the AgentEngine instance so it can read/modify internal state.
 */

/**
 * Emergency compact: aggressively compress history when API reports context overflow.
 * Falls back to hard truncation (keep only recent messages) if AI summarization fails.
 */
export async function emergencyCompact(
  iteration: number,
  messages: AIMessage[],
  question: string,
  prevSummary?: string,
): Promise<AIMessage[] | null> {
  const keepRecentCount = getKeepRecentRounds() * MESSAGES_PER_ROUND;
  if (messages.length <= keepRecentCount + 1) {
    // R5: history too short to compact by removing old rounds — but a single
    // oversized tool result (e.g. a huge PDF text dump) can still overflow the
    // context. Previously returned null, leaving the overflow unresolvable →
    // terminal error. Now hard-truncate any message exceeding a per-message
    // cap (~4k tokens) so the conversation fits. A tool result that large is
    // too big to be useful verbatim anyway. If no message is oversized, the
    // overflow is from accumulation — genuinely unresolvable here, return null.
    const PER_MESSAGE_CAP = 16000;
    let truncated = false;
    const capped = messages.map((m) => {
      const content = typeof m.content === "string" ? m.content : "";
      if (content.length > PER_MESSAGE_CAP) {
        truncated = true;
        return {
          ...m,
          content:
            content.slice(0, PER_MESSAGE_CAP) +
            "\n[...truncated by emergency compact — result exceeded per-message budget]",
        };
      }
      return m;
    });
    return truncated ? capped : null;
  }

  const systemMsg = messages.find((m) => m.role === "system") ?? {
    role: "system",
    content: "",
  };
  const history = messages.filter((m) => m.role !== "system");
  const oldMessages = history.slice(0, -keepRecentCount);
  const recentMessages = history.slice(-keepRecentCount);

  // Try AI summarization first — fuse with prior summary to preserve long-term memory
  const summary = await summarizeConversation(
    question,
    oldMessages,
    prevSummary,
  );
  if (summary) {
    // F2: Build compact boundary for emergency compress
    const boundaryMeta = buildCompactBoundary(
      oldMessages,
      "emergency_compress",
      iteration,
    );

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
  const fallbackBoundary = buildCompactBoundary(
    oldMessages,
    "emergency_compress",
    iteration,
  );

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
 *
 * RECURSIVE SUMMARIZATION: when a previous summary exists, it is passed to
 * the LLM so the new summary fuses old + new information (Markov-chain style,
 * per arXiv:2308.15022). This prevents information loss when oldMessages is
 * large — instead of only summarizing the tail (slice(-25)), the prior summary
 * carries forward the essence of everything before it.
 *
 * @param _question Current user question (unused, kept for signature compat)
 * @param history   Messages to summarize (will be capped per-batch)
 * @param prevSummary  Optional prior summary to fuse into the new one
 */
export async function summarizeConversation(
  _question: string,
  history: AIMessage[],
  prevSummary?: string,
): Promise<string> {
  // When we have a prior summary, fuse it with the latest batch.
  // This is the recursive case: prevSummary already captures everything older,
  // so we only need to summarize the most recent messages + merge.
  const BATCH_SIZE = 25;
  const batch = history.slice(-BATCH_SIZE).map((m) => ({
    role: m.role,
    content: typeof m.content === "string" ? m.content : JSON.stringify(m.content),
  }));
  return generateResearchSummary(batch, prevSummary);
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
  for (const id of extractItemIds(summary)) {
    if (!idSet.has(id)) {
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
  const remainingText = messages
    .map((m) => (typeof m.content === "string" ? m.content : ""))
    .join(" ");
  const newIds = ids.filter(
    (id) => !remainingText.includes(`[[itemId:${id}]]`),
  );
  if (newIds.length === 0) return;

  // Dynamic budget: limit by remaining context space (max ~300 tokens per item)
  const METADATA_TOKENS_PER_ITEM = 300;
  const maxItems = Math.max(
    1,
    Math.floor(contextLimitRemaining / METADATA_TOKENS_PER_ITEM),
  );
  const cappedIds = newIds.slice(0, Math.min(maxItems, 10));
  const refs: string[] = [];
  for (const itemId of cappedIds) {
    try {
      const contextBudgetManager = (await import("./ContextBudgetManager"))
        .default;
      const ctx = await contextBudgetManager.resolveItemContext(
        itemId,
        METADATA_TOKENS_PER_ITEM,
      );
      const info = [ctx.title];
      if (ctx.metadata) info.push(ctx.metadata.slice(0, 200));
      refs.push(`  - [[itemId:${itemId}]] ${info.join(" | ")}`);
    } catch (e) {
      Zotero.debug("[Leadero] errorRecovery: item context resolution failed (itemId=" + itemId + "): " + e);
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
