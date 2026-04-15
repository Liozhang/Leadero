/**
 * Context Compactor — Progressive truncation of old tool results.
 *
 * After each agent iteration, truncates old tool call results to keep
 * context size manageable. Pure truncation (no AI call) — zero cost, zero latency.
 *
 * Strategy:
 * - Trigger when total tool result chars > TRIGGER_THRESHOLD
 * - Keep the most recent KEEP_RECENT tool results intact
 * - Truncate older ones to a PREVIEW_LENGTH prefix + truncation notice
 * - Never modify system/user/assistant messages
 */

import type { AIMessage } from "../../types/ai";

const TRIGGER_THRESHOLD = 80000; // chars (~27K tokens)
const KEEP_RECENT = 5;
const PREVIEW_LENGTH = 500;
function truncationNotice(originalLength: number): string {
  return `\n[truncated, original was ${originalLength} chars]`;
}

class ContextCompactor {
  /**
   * Compact messages in-place by truncating old tool results.
   * Only modifies role="tool" messages; leaves others untouched.
   *
   * @param onCompact Optional callback invoked when compaction occurs.
   *                   Receives the count of truncated messages and estimated chars saved.
   */
  compact(messages: AIMessage[], onCompact?: (truncatedCount: number, savedChars: number) => void): void {
    // Collect all tool message indices
    const toolIndices: number[] = [];
    let totalToolChars = 0;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role === "tool" && typeof msg.content === "string") {
        toolIndices.push(i);
        totalToolChars += msg.content.length;
      }
    }

    // Under threshold — nothing to do
    if (totalToolChars <= TRIGGER_THRESHOLD) return;

    // Not enough tool messages to truncate
    if (toolIndices.length <= KEEP_RECENT) return;

    // Truncate all but the most recent KEEP_RECENT tool results
    const truncateUpTo = toolIndices.length - KEEP_RECENT;
    let truncatedCount = 0;
    let savedChars = 0;
    for (let i = 0; i < truncateUpTo; i++) {
      const idx = toolIndices[i];
      const msg = messages[idx];
      const content = msg.content as string;

      // Already truncated (detect marker) — skip
      if (content.includes("[truncated,")) continue;

      // Only truncate if content exceeds preview length
      if (content.length <= PREVIEW_LENGTH) continue;

      savedChars += content.length - PREVIEW_LENGTH;
      truncatedCount++;

      messages[idx] = {
        ...msg,
        content: content.slice(0, PREVIEW_LENGTH) + truncationNotice(content.length),
      };
    }

    if (truncatedCount > 0 && onCompact) {
      onCompact(truncatedCount, savedChars);
    }
  }
}

export default new ContextCompactor();
