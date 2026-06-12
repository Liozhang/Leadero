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

const TRIGGER_THRESHOLD = 80000; // chars (~27K tokens)
const KEEP_RECENT = 5;
const PREVIEW_LENGTH = 500;

// Aggressive mode thresholds for emergency compact
const AGGRESSIVE_TRIGGER = 40000;
const AGGRESSIVE_KEEP = 3;
const AGGRESSIVE_PREVIEW = 200;

/** Tools whose results are typically high-value and should be preserved. */
export const HIGH_VALUE_TOOLS = new Set([
  "search-papers", "search-online-papers", "trace-citation-chain",
  "read-paper", "explain-text", "summarize-section",
  "qa-cross-papers", "synthesize-notes",
  "get-pdf-text", "analyze-image",
]);

/** Tools whose results are typically low-value and safe to truncate early. */
const LOW_VALUE_TOOLS = new Set([
  "list-collections", "get-item-count", "get-all-tags",
  "get-recent-summaries", "get-user-memory", "search-user-memory",
]);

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
 */
function scoreToolResult(
  msg: AIMessage,
  position: number,
  totalTools: number,
): number {
  let score = 0;

  // Age: older results score higher (more likely to be stale)
  const ageRatio = 1 - (position / totalTools); // 1.0 for oldest, 0.0 for newest
  score += Math.round(ageRatio * 10);

  // Size: larger results score higher (waste more context)
  const contentLen = typeof msg.content === "string" ? msg.content.length : 0;
  if (contentLen > 5000) score += 5;
  else if (contentLen > 2000) score += 3;
  else if (contentLen > 1000) score += 1;

  // Tool importance
  const toolName = (msg as any).name || "";
  if (LOW_VALUE_TOOLS.has(toolName)) score += 5;
  else if (HIGH_VALUE_TOOLS.has(toolName)) score -= 8;

  // Already truncated — avoid double-truncation
  if (typeof msg.content === "string" && msg.content.includes("[truncated,")) {
    score -= 20;
  }

  return score;
}

class ContextTruncator {
  /**
   * Compact messages in-place by truncating low-value tool results.
   * Only modifies role="tool" messages; leaves others untouched.
   */
  compact(messages: AIMessage[], onCompact?: (truncatedCount: number, savedChars: number) => void): void;
  compact(messages: AIMessage[], options?: CompactOptions): void;
  compact(messages: AIMessage[], arg2?: ((truncatedCount: number, savedChars: number) => void) | CompactOptions): void {
    const options: CompactOptions = typeof arg2 === "function" ? { onCompact: arg2 } : (arg2 || {});

    const aggressive = options.aggressive || false;
    const threshold = aggressive ? AGGRESSIVE_TRIGGER : TRIGGER_THRESHOLD;
    const keepRecent = aggressive ? AGGRESSIVE_KEEP : KEEP_RECENT;
    const previewLength = aggressive ? AGGRESSIVE_PREVIEW : PREVIEW_LENGTH;

    // Collect and score all tool messages
    const scored: ScoredTool[] = [];
    let totalToolChars = 0;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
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

    // Under threshold — nothing to do
    if (totalToolChars <= threshold) return;

    // Not enough tool messages to truncate
    if (scored.length <= keepRecent) return;

    // Compute scores
    for (let i = 0; i < scored.length; i++) {
      scored[i].score = scoreToolResult(messages[scored[i].index], i, scored.length);
    }

    // Sort by score descending (truncate highest-scored / lowest-value first)
    const sorted = [...scored].sort((a, b) => b.score - a.score);

    // Always keep the most recent keepRecent results (regardless of score)
    const recentIndices = new Set(
      scored.slice(-keepRecent).map(s => s.index),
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
      const tailRegion = item.content.slice(previewLength - 30, previewLength + 30);
      const refMatches = [...tailRegion.matchAll(/\[\[itemId:\d+\]\]/g)];
      if (refMatches.length > 0) {
        // Use the last match closest to the cut point
        const lastMatch = refMatches[refMatches.length - 1];
        const absPos = previewLength - 30 + lastMatch.index;
        cutLen = absPos + lastMatch[0].length;
      }

      const savings = item.content.length - cutLen;
      messages[item.index] = {
        ...messages[item.index],
        content: item.content.slice(0, cutLen) + truncationNotice(item.content.length),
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
  const itemIdPattern = /\[\[itemId:(\d+)\]\]/g;
  const keyItems: number[] = [];
  const itemIdSet = new Set<number>();

  let totalChars = 0;
  for (const m of truncatedMessages) {
    totalChars += (m.content || "").length;
    let match: RegExpExecArray | null;
    const text = m.content || "";
    itemIdPattern.lastIndex = 0;
    while ((match = itemIdPattern.exec(text)) !== null) {
      const id = parseInt(match[1], 10);
      if (!isNaN(id) && !itemIdSet.has(id)) {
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
    parts.push(`Key Items: ${keyItems.map(id => `[[itemId:${id}]]`).join(", ")}`);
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
    totalChars += r.result.length;
  }
  if (totalChars <= budget) return;

  const ratio = budget / totalChars;
  for (const r of toolResults) {
    if (r.result.length <= 500) continue;

    const newLen = Math.floor(r.result.length * ratio);
    const head = Math.floor(newLen * 0.7);
    const tail = newLen - head;
    const originalLen = r.result.length;
    r.result =
      r.result.slice(0, head) +
      `\n\n... [round budget: truncated ${originalLen} -> ${newLen} chars] ...\n\n` +
      r.result.slice(-tail);
  }
}
