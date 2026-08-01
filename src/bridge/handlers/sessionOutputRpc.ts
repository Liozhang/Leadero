/**
 * sessionOutput RPC handler — aggregate write operations performed during a chat session.
 *
 * Reads the persisted message timeline (ChatMessageMetadata.timeline), filters for
 * successful write-tool calls, and groups them by tool name so the user can see
 * "what the agent changed this session" (e.g. "created 2 notes, updated 5 items").
 *
 * Results are pushed via ctx.notify (sidebar mode has no request-response).
 * The sessionId is echoed in the payload so the frontend can discard stale
 * results after a session switch.
 *
 * See docs/chat-entry-purpose-spec.md §4.2 principle 5 (产出可追踪).
 */

import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import { ToolManager } from "../../core/tool/ToolManager";
import type { ChatMessage } from "../../types/chat";
import type {
  SessionOutputSummary,
  WriteActionGroup,
} from "../../types/sessionOutput";
import type { BridgeContext } from "./BridgeContext";

/** Max messages to scan (a session rarely exceeds a few hundred). */
const MAX_MESSAGES = 500;

/** Sample preview length for a tool-call argument snippet. */
const SAMPLE_MAX = 80;

/** Tools that produce or modify notes — surfaced as a high-value sub-count. */
const NOTE_TOOLS = new Set([
  "create-note",
  "append-to-note",
  "replace-note-content",
  "replace-in-note",
  "insert-at-heading",
  "save-image-as-note",
]);

/**
 * Map a write tool id to a human-readable category for UI grouping.
 * Falls back to "other" for tools without an explicit mapping.
 */
function categoryOf(toolName: string): string {
  if (NOTE_TOOLS.has(toolName)) return "note";
  if (
    toolName === "mark-pdf-text" ||
    toolName === "update-annotation" ||
    toolName === "delete-annotation" ||
    toolName === "auto-annotate-sections" ||
    toolName === "batch-annotate-comments"
  )
    return "annotation";
  if (toolName === "update-item-field" || toolName === "set-reading-status")
    return "metadata";
  if (toolName === "modify-tags" || toolName === "merge-tags") return "tags";
  if (
    toolName === "link-citations" ||
    toolName === "import-missing-references" ||
    toolName === "resolve-references" ||
    toolName === "link-extracted-references"
  )
    return "citation";
  if (
    toolName === "download-and-attach-pdf" ||
    toolName === "download-pdf-from-url" ||
    toolName === "attach-web-snapshot"
  )
    return "attachment";
  if (toolName === "score-paper" || toolName === "format-review")
    return "evaluation";
  if (toolName === "export-citations" || toolName === "export-bibtex")
    return "export";
  if (toolName === "delete-item") return "delete";
  return "other";
}

/**
 * Extract a short, human-readable sample from a tool-call's arguments.
 * Tries common fields (content, text, title, name) and truncates.
 */
function extractSample(args: any): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  // Strip HTML tags for a cleaner preview
  const raw =
    args.content ??
    args.text ??
    args.title ??
    args.name ??
    args.search ??
    args.query;
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  const stripped = raw.replace(/<[^>]+>/g, "").trim();
  return stripped.length > SAMPLE_MAX
    ? stripped.slice(0, SAMPLE_MAX) + "…"
    : stripped;
}

/** session.getOutput — aggregate write operations for a session. */
export async function handleSessionOutput(
  ctx: BridgeContext,
  payload: any,
): Promise<void> {
  const sessionId: string = payload?.sessionId || ctx.getState().sessionId;
  if (!sessionId) return;

  const messages = await chatHistoryStore
    .getMessages(sessionId, MAX_MESSAGES)
    .catch(() => [] as ChatMessage[]);

  // Aggregate successful write-tool calls across all assistant messages' timelines
  const byTool = new Map<
    string,
    { count: number; lastAt: number; sample?: string }
  >();

  for (const msg of messages) {
    const timeline = msg.metadata?.timeline;
    if (!Array.isArray(timeline)) continue;
    for (const item of timeline) {
      if (item.type !== "tool") continue;
      if (item.success === false) continue;
      if (!ToolManager.isWriteTool(item.name)) continue;
      const existing = byTool.get(item.name);
      // timeline items carry no per-call timestamp; approximate with message timestamp
      const ts = msg.timestamp;
      if (existing) {
        existing.count += 1;
        if (ts > existing.lastAt) {
          existing.lastAt = ts;
          const s = extractSample(item.args);
          if (s) existing.sample = s;
        }
      } else {
        byTool.set(item.name, {
          count: 1,
          lastAt: ts,
          sample: extractSample(item.args),
        });
      }
    }
  }

  const groups: WriteActionGroup[] = [];
  let generatedNotes = 0;

  for (const [toolName, data] of byTool) {
    if (NOTE_TOOLS.has(toolName)) generatedNotes += data.count;
    groups.push({
      toolName,
      category: categoryOf(toolName),
      count: data.count,
      lastAt: data.lastAt,
      sample: data.sample,
    });
  }

  // Most recent first
  groups.sort((a, b) => b.lastAt - a.lastAt);

  const totalWrites = groups.reduce((sum, g) => sum + g.count, 0);

  const summary: SessionOutputSummary = {
    sessionId,
    groups,
    totalWrites,
    generatedNotes,
  };

  ctx.notify("progress", { type: "session_outputResult", summary });
}
