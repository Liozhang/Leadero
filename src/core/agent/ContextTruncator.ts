/**
 * Context Compactor — Score-based progressive truncation of old tool results.
 *
 * After each agent iteration, truncates old tool call results to keep
 * context size manageable. Pure truncation (no AI call) — zero cost, zero latency.
 *
 * Strategy:
 * - Trigger when total tool result chars > TRIGGER_THRESHOLD
 * - Score each tool result by value (age, size, tool importance, truncation state)
 * - Truncate lowest-value results first until under budget
 * - Never modify system/user/assistant messages
 */

import type { AIMessage } from "../../types/ai";
import type { CompactBoundary } from "../../types/compact";
import { extractItemIds } from "../../utils/extractItemIds";
import toolManager from "../tool/ToolManager";

const TRIGGER_THRESHOLD = 120000; // chars (~40K tokens)
const KEEP_RECENT = 5;
const PREVIEW_LENGTH = 500;

// Aggressive mode thresholds for emergency compact
const AGGRESSIVE_TRIGGER = 60000;
const AGGRESSIVE_KEEP = 3;
const AGGRESSIVE_PREVIEW = 200;

/** Max age (in tool-message positions from the most recent) before non-high-value results are fully cleared. */
const CLEAR_AGE_THRESHOLD = 10;

/**
 * Categories whose tool results are typically high-value (content-producing)
 * and should be preserved during compaction.
 */
const HIGH_VALUE_CATEGORIES = new Set([
  "read",
  "analysis",
  "search",
  "synthesis",
]);

/**
 * Categories whose tool results are typically low-value (auxiliary/metadata)
 * and safe to truncate early.
 */
const LOW_VALUE_CATEGORIES = new Set([
  "utility",
  "maintenance",
  "memory",
  "tags",
]);

/**
 * Determine a tool's value tier from its category via ToolManager lookup.
 * Falls back to "default" (no bias) when the tool or category is unknown.
 * This replaces the previous hardcoded tool-name sets which went stale as
 * tools were renamed (e.g. get-paper-notes → get-item-notes (now get-item includeNotes)).
 */
function toolValueTier(toolName: string): "high" | "low" | "default" {
  try {
    const tool = toolManager.getTool(toolName);
    if (!tool?.category) return "default";
    if (HIGH_VALUE_CATEGORIES.has(tool.category)) return "high";
    if (LOW_VALUE_CATEGORIES.has(tool.category)) return "low";
    return "default";
  } catch (e) {
    Zotero.debug("[Leadero] ContextTruncator.toolValueTier: " + e);
    return "default";
  }
}

interface CompactOptions {
  /** Current agent iteration — older iterations get higher age scores. */
  iteration?: number;
  /** Aggressive mode: lower thresholds for emergency compact. */
  aggressive?: boolean;
  /** Callback invoked when compaction occurs. */
  onCompact?: (truncatedCount: number, savedChars: number) => void;
}

interface ScoredTool {
  index: number;
  score: number;
  content: string;
  alreadyTruncated: boolean;
}

function truncationNotice(originalLength: number): string {
  return `\n[truncated, original was ${originalLength} chars]`;
}

/**
 * Score a tool result — higher score = lower value = truncate first.
 * Max theoretical score: 10 (age) + 5 (size) + 5 (low-value) = 20
 *
 * `referencedItems`: itemIds that appear in [[itemId:N]] references within
 * this tool result AND are cited by a later assistant message. When non-empty,
 * the result is treated as evidence still in use and gets a preservation bonus.
 */
function scoreToolResult(
  msg: AIMessage,
  position: number,
  totalTools: number,
  referencedItems: Set<number> = new Set(),
): number {
  let score = 0;

  // Age: older results score higher (more likely to be stale)
  const ageRatio = 1 - position / totalTools; // 1.0 for oldest, 0.0 for newest
  score += Math.round(ageRatio * 10);

  // Size: larger results score higher (waste more context)
  const contentLen = typeof msg.content === "string" ? msg.content.length : 0;
  if (contentLen > 5000) score += 5;
  else if (contentLen > 2000) score += 3;
  else if (contentLen > 1000) score += 1;

  // Tool importance — determined dynamically by category, not hardcoded names
  const toolName = (msg as any).name || "";
  const tier = toolValueTier(toolName);
  if (tier === "low") score += 5;
  else if (tier === "high") score -= 8;

  // Already truncated — avoid double-truncation
  if (typeof msg.content === "string" && msg.content.includes("[truncated,")) {
    score -= 20;
  }

  // Evidence-linked preservation: result carries itemIds cited by later
  // assistant messages — bias toward keeping it intact.
  if (referencedItems.size > 0) {
    score -= 12;
  }

  return score;
}

class ContextTruncator {
  /**
   * Compact messages in-place by truncating low-value tool results.
   * Only modifies role="tool" messages; leaves others untouched.
   */
  compact(
    messages: AIMessage[],
    onCompact?: (truncatedCount: number, savedChars: number) => void,
  ): void;
  compact(messages: AIMessage[], options?: CompactOptions): void;
  compact(
    messages: AIMessage[],
    arg2?:
      | ((truncatedCount: number, savedChars: number) => void)
      | CompactOptions,
  ): void {
    const options: CompactOptions =
      typeof arg2 === "function" ? { onCompact: arg2 } : arg2 || {};

    const aggressive = options.aggressive || false;
    // Use char-based thresholds as before (compatible with existing callers)
    // but the trigger check uses token estimation when contextWindow is provided
    const threshold = aggressive ? AGGRESSIVE_TRIGGER : TRIGGER_THRESHOLD;
    const keepRecent = aggressive ? AGGRESSIVE_KEEP : KEEP_RECENT;
    const previewLength = aggressive ? AGGRESSIVE_PREVIEW : PREVIEW_LENGTH;

    // Collect and score all tool messages
    const scored: ScoredTool[] = [];
    let totalToolChars = 0;
    let totalContextChars = 0;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const contentLen =
        typeof msg.content === "string" ? msg.content.length : 0;
      totalContextChars += contentLen;
      // Also count toolCall arguments embedded in assistant messages
      if (msg.toolCalls) {
        for (const tc of msg.toolCalls) {
          totalContextChars += (tc.function?.arguments || "").length;
        }
      }
      if (msg.role === "tool" && typeof msg.content === "string") {
        scored.push({
          index: i,
          score: 0, // will be computed below
          content: msg.content,
          alreadyTruncated: msg.content.includes("[truncated,"),
        });
        totalToolChars += msg.content.length;
      }
    }

    // Trigger when EITHER tool chars alone exceed threshold, OR total context
    // (including assistant content with injected tool-history blocks) exceeds a
    // higher threshold. This ensures the compactor fires when tool-history
    // injected into assistant messages inflates the context, not just when
    // native tool messages are large.
    const TOTAL_CONTEXT_TRIGGER = threshold * 1.5;
    if (
      totalToolChars <= threshold &&
      totalContextChars <= TOTAL_CONTEXT_TRIGGER
    )
      return;

    // Not enough tool messages to truncate
    if (scored.length <= keepRecent) return;

    // ── Build reverse index: which tool messages are cited by later assistant turns ──
    // Phase A: itemId → scored indices that contain that itemId (O(n) over tool msgs)
    const itemIdToScoredIdx = new Map<number, number[]>();
    for (let s = 0; s < scored.length; s++) {
      const ids = extractItemIds(scored[s].content);
      for (const id of ids) {
        const bucket = itemIdToScoredIdx.get(id);
        if (bucket) bucket.push(s);
        else itemIdToScoredIdx.set(id, [s]);
      }
    }
    // Phase B: walk assistant messages, collect referenced itemIds, and mark
    // every tool message that contributed any of them. (O(n) over messages.)
    const referencedToolIndices = new Set<number>();
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role !== "assistant") continue;
      // Assistant content may be a string or a part array depending on provider;
      // accept either to be defensive — the AIMessage type may narrow to string.
      const raw: any = (msg as any).content;
      const text =
        typeof raw === "string"
          ? raw
          : Array.isArray(raw)
            ? raw
                .map((p: any) => (typeof p === "string" ? p : p?.text || ""))
                .join("")
            : "";
      if (!text) continue;
      const ids = extractItemIds(text);
      for (const id of ids) {
        const bucket = itemIdToScoredIdx.get(id);
        if (!bucket) continue;
        for (const s of bucket) referencedToolIndices.add(s);
      }
    }

    // ── Phase 1: Full clear of aged non-high-value results ──
    // Results older than CLEAR_AGE_THRESHOLD positions from the end are fully replaced
    // with a short placeholder (saves ~99% of their chars). This is cheaper than truncation
    // and avoids accumulating low-value previews in long sessions.
    const clearBoundary = scored.length - CLEAR_AGE_THRESHOLD;
    if (clearBoundary > 0) {
      for (let i = 0; i < clearBoundary; i++) {
        const item = scored[i];
        const toolName = (messages[item.index] as any).name || "";
        if (item.alreadyTruncated) continue;
        if (toolValueTier(toolName) === "high") continue;

        const saved = item.content.length;

        // Preserve [[itemId:N]] references in the placeholder
        const lostItemIds = extractItemIds(item.content);
        const placeholder =
          lostItemIds.length > 0
            ? `[Old tool result cleared, tool: ${toolName}, original: ${saved} chars. References: ${lostItemIds.map((id) => `[[itemId:${id}]]`).join(", ")}]`
            : `[Old tool result cleared, tool: ${toolName}, original: ${saved} chars]`;

        messages[item.index] = {
          ...messages[item.index],
          content: placeholder,
        };
        totalToolChars -= saved;
        item.content = messages[item.index].content;
        item.alreadyTruncated = true;
      }
    }

    // ── Phase 2: Score-based truncation for remaining ──
    // For each tool result, build the subset of its itemIds that are referenced
    // by a later assistant message — those get a preservation bonus.
    for (let i = 0; i < scored.length; i++) {
      const referencedItems = new Set<number>();
      if (referencedToolIndices.has(i)) {
        // Only compute the per-result subset when it actually matters.
        const ids = extractItemIds(scored[i].content);
        for (const id of ids) {
          if (itemIdToScoredIdx.has(id)) referencedItems.add(id);
        }
      }
      scored[i].score = scoreToolResult(
        messages[scored[i].index],
        i,
        scored.length,
        referencedItems,
      );
    }

    // Sort by score descending (truncate highest-scored / lowest-value first)
    const sorted = [...scored].sort((a, b) => b.score - a.score);

    // Always keep the most recent keepRecent results (regardless of score)
    const recentIndices = new Set(
      scored.slice(-keepRecent).map((s) => s.index),
    );

    // Calculate how much we need to trim to get under threshold
    const targetSavings = totalToolChars - threshold * 0.8; // aim for 80% of threshold
    let savedChars = 0;
    let truncatedCount = 0;

    for (const item of sorted) {
      if (savedChars >= targetSavings) break;
      if (recentIndices.has(item.index)) continue;
      if (item.alreadyTruncated) continue;
      if (item.content.length <= previewLength) continue;

      // Preserve [[itemId:N]] references: extend cut point to include any
      // reference marker that would otherwise be split by the truncation.
      let cutLen = previewLength;
      const tailRegion = item.content.slice(
        previewLength - 30,
        previewLength + 30,
      );
      const refMatches = [...tailRegion.matchAll(/\[\[itemId:\d+\]\]/g)];
      if (refMatches.length > 0) {
        // Use the last match closest to the cut point
        const lastMatch = refMatches[refMatches.length - 1];
        const absPos = previewLength - 30 + lastMatch.index;
        cutLen = absPos + lastMatch[0].length;
      }

      // Scan full content for itemId references that will be lost after truncation
      const keptText = item.content.slice(0, cutLen);
      const lostItemIds = extractItemIds(item.content).filter(
        (id) => !keptText.includes(`[[itemId:${id}]]`),
      );
      if (lostItemIds.length > 0) {
        // Append lost itemIds to the truncation notice so they survive
        const idRef = lostItemIds.map((id) => `[[itemId:${id}]]`).join(", ");
        const truncatedTail = truncationNotice(item.content.length);
        messages[item.index] = {
          ...messages[item.index],
          content:
            item.content.slice(0, cutLen) +
            truncatedTail +
            `\nLost references: ${idRef}`,
        };
        savedChars += item.content.length - cutLen;
        truncatedCount++;
        continue;
      }

      const savings = item.content.length - cutLen;
      messages[item.index] = {
        ...messages[item.index],
        content:
          item.content.slice(0, cutLen) + truncationNotice(item.content.length),
      };
      savedChars += savings;
      truncatedCount++;
    }

    if (truncatedCount > 0 && options.onCompact) {
      options.onCompact(truncatedCount, savedChars);
    }
  }
}

export default new ContextTruncator();

// ── Compact Boundary Markers ──────────────────────────────

/**
 * Build a compact boundary marker from the messages about to be truncated.
 * Scans for [[itemId:N]] references so they survive compaction.
 */
export function buildCompactBoundary(
  truncatedMessages: AIMessage[],
  reason: CompactBoundary["reason"],
  iteration: number,
): { boundaryText: string; metadata: CompactBoundary } {
  const keyItems: number[] = [];
  const itemIdSet = new Set<number>();

  let totalChars = 0;
  for (const m of truncatedMessages) {
    const raw = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    totalChars += raw.length;
    // Per-message dedup via extractItemIds; merge into global keyItems
    // preserving first-seen order across all messages.
    for (const id of extractItemIds(raw)) {
      if (!itemIdSet.has(id)) {
        itemIdSet.add(id);
        keyItems.push(id);
      }
    }
  }

  const estimatedTokensSaved = Math.floor(totalChars / 3.5);
  const timestamp = Date.now();

  const metadata: CompactBoundary = {
    type: "compact_boundary",
    reason,
    truncatedMessageCount: truncatedMessages.length,
    estimatedTokensSaved,
    keyItems,
    timestamp,
  };

  const parts: string[] = [
    "--- COMPACT BOUNDARY ---",
    `[Context compressed at iteration ${iteration}. ${truncatedMessages.length} messages summarized.]`,
  ];
  if (keyItems.length > 0) {
    parts.push(
      `Key Items: ${keyItems.map((id) => `[[itemId:${id}]]`).join(", ")}`,
    );
  }
  parts.push("--- END BOUNDARY ---");

  return { boundaryText: parts.join("\n"), metadata };
}

// ── Per-Round Tool Result Budget ────────────────────────

/**
 * Apply a round-level budget across all tool results from one iteration.
 * Proportionally truncates results that exceed the budget using 70/30 head-tail split.
 */
export function applyRoundBudget(
  toolResults: Array<{ result: string }>,
  budget: number,
): void {
  let totalChars = 0;
  for (const r of toolResults) {
    const result = typeof r.result === "string" ? r.result : JSON.stringify(r.result);
    totalChars += result.length;
  }
  if (totalChars <= budget) return;

  const ratio = budget / totalChars;
  for (const r of toolResults) {
    let result = typeof r.result === "string" ? r.result : JSON.stringify(r.result);
    if (result.length <= 500) continue;

    const newLen = Math.floor(result.length * ratio);
    const head = Math.floor(newLen * 0.7);
    const tail = newLen - head;
    const originalLen = result.length;
    result =
      result.slice(0, head) +
      `\n\n... [round budget: truncated ${originalLen} -> ${newLen} chars] ...\n\n` +
      result.slice(-tail);
    r.result = result;
  }
}
