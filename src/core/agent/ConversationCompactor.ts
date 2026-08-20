/**
 * ConversationCompactor — Manual conversation summarization for /compact command.
 *
 * Generates a structured AI summary of older messages and writes it to the
 * session's `summary` field. Does NOT delete the original messages — the
 * conversation history (user's asset) stays intact. The summary is used at
 * context-assembly time to provide continuity when history is truncated.
 *
 * This is unified with AgentEngine's auto-compact: both write to
 * session.summary, both use generateResearchSummary with recursive fusion.
 */

import chatHistoryStore from "../memory/ChatHistoryStore";
import modelRouter from "../ai/ModelRouter";
import RequestQueue from "../ai/RequestQueue";
import { getKeepRecentRounds, MESSAGES_PER_ROUND } from "./constants";

interface CompactResult {
  compacted: number;
  summary: string;
}

/**
 * Research-focused compact prompt.
 * Generates a detailed text summary preserving key findings, paper references,
 * pending tasks, and conversation continuity.
 */
const COMPACT_PROMPT = `You are a research conversation summarizer. Create a detailed summary of the conversation below, focusing on academic research context.

Your summary MUST include these sections:

1. Research Goal: What is the user trying to accomplish? Their research question or task.
2. Key Findings: Important conclusions, data points, or evidence discovered during the conversation.
3. Papers Referenced: List ALL papers mentioned with their Zotero item IDs using [[itemId:N]] format. This is critical for context continuity.
4. Analysis Completed: What analyses, comparisons, or synthesis work has been done.
5. Issues Encountered: Errors, contradictions, unresolved questions, or problems encountered.
6. Pending Tasks: Tasks the user explicitly requested but have not been completed yet.
7. Current State: What was being worked on immediately before this summary.
8. Critical Context: Important constraints, preferences, or technical details needed to continue.

Rules:
- ALWAYS preserve ALL [[itemId:N]] references. These are Zotero paper IDs and must not be lost.
- Include specific details like paper titles, key statistics, and concrete findings — not vague summaries.
- Discard verbose tool outputs, repeated attempts, and noise. But keep substantive findings.
- If the conversation is in Chinese, write the summary in Chinese. If in English, use English.
- Be thorough: this summary will replace the original conversation history. Missing details cannot be recovered.`;

/**
 * Compact a session by summarizing old messages and storing the summary.
 * Does NOT delete the original messages — they remain as the user's conversation
 * asset. The summary is written to session.summary for context continuity.
 * Returns { compacted: 0, summary: "" } if not enough messages.
 */
export async function compactSession(
  sessionId: string,
): Promise<CompactResult> {
  const allMessages = await chatHistoryStore.getMessages(sessionId, 200);
  const dialog = allMessages.filter(
    (m) => m.role === "user" || m.role === "assistant",
  );

  const keepRecent = getKeepRecentRounds() * MESSAGES_PER_ROUND;

  if (dialog.length < keepRecent) {
    return { compacted: 0, summary: "" };
  }

  const toSummarize = dialog.slice(0, -keepRecent);

  // Fetch existing summary so the new one fuses old + new (recursive summarization).
  let prevSummary: string | undefined;
  try {
    const session = await chatHistoryStore.getSession(sessionId);
    prevSummary = session?.summary;
  } catch (e) {
    Zotero.debug("[Leadero] ConversationCompactor: getSession(" + sessionId + ") failed: " + e);
  }

  const summary = await generateResearchSummary(toSummarize, prevSummary);

  if (!summary) {
    return { compacted: 0, summary: "" };
  }

  // Write summary to session field (unified with auto-compact storage).
  // Original messages are NOT deleted — they remain the user's conversation asset.
  await chatHistoryStore.updateSessionSummary(sessionId, summary);

  return { compacted: toSummarize.length, summary };
}

/**
 * Generate a research-focused summary using the compact provider.
 * Reusable by both ConversationCompactor and AgentEngine.
 *
 * RECURSIVE MODE: when prevSummary is provided, the LLM is asked to fuse the
 * prior summary with the new conversation batch, producing an updated summary
 * that preserves long-term context (per arXiv:2308.15022 Markov-chain memory).
 * This avoids the information-loss problem of summarizing only the tail.
 *
 * Per-message content is capped at 3000 chars (up from 800) so that
 * tool-call-history blocks injected into assistant messages are not truncated
 * before the summarizer can see them.
 *
 * @param messages    Conversation batch to summarize (caller may pre-slice)
 * @param prevSummary Optional prior summary to fuse with this batch
 */
export async function generateResearchSummary(
  messages: Array<{ role: string; content: string }>,
  prevSummary?: string,
): Promise<string> {
  const provider = modelRouter.resolve("compact.task");
  if (!provider) return "";

  const recentHistory = messages.slice(-25);
  const historyStr = recentHistory
    .map((m) => {
      return `${m.role}: ${(m.content || "").slice(0, 3000)}`;
    })
    .join("\n");

  const promptPrefix = prevSummary
    ? COMPACT_PROMPT +
      `\n\nIMPORTANT: Below is the summary of the conversation so far. Carefully analyze it and fuse it with the new conversation batch to produce an updated summary. Preserve all key findings, paper references [[itemId:N]], and pending tasks from the prior summary while incorporating new information.\n\nPrior Summary:\n${prevSummary}\n\nNew Conversation:\n`
    : COMPACT_PROMPT + "\n\nConversation:\n";

  try {
    const result = await RequestQueue.enqueue(() =>
      provider.execute({
        messages: [
          { role: "user" as const, content: promptPrefix + historyStr },
        ],
      }),
    );
    return result?.content || "";
  } catch (e) {
    Zotero.debug("[Leadero] generateResearchSummary: LLM compact failed: " + e);
    return "";
  }
}
