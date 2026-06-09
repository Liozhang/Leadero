/**
 * ConversationCompactor — Manual conversation summarization for /compact command.
 *
 * Generates a structured AI summary of older messages, writes it as a system
 * message, and deletes the summarized messages from DB.
 */

import chatHistoryStore from "../memory/ChatHistoryStore";
import modelRouter from "../ai/ModelRouter";
import RequestQueue from "../ai/RequestQueue";

const KEEP_RECENT = 6; // 3 rounds (user+assistant pairs)

interface CompactResult {
  compacted: number;  // number of messages deleted
  summary: string;     // the generated summary text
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
 * Compact a session by summarizing old messages with AI and replacing them.
 * Returns { compacted: 0, summary: "" } if not enough messages.
 */
export async function compactSession(sessionId: string): Promise<CompactResult> {
  const allMessages = await chatHistoryStore.getMessages(sessionId, 200);
  const dialog = allMessages.filter(m => m.role === "user" || m.role === "assistant");

  if (dialog.length < KEEP_RECENT) {
    return { compacted: 0, summary: "" };
  }

  const toSummarize = dialog.slice(0, -KEEP_RECENT);
  const summary = await generateSummary(toSummarize);

  if (!summary) {
    return { compacted: 0, summary: "" };
  }

  // Get soulId from first message for the system message
  const soulId = toSummarize[0].soulId || "default";

  // Write summary as system message
  const summaryContent = `[Conversation Summary]\n${summary}`;
  await chatHistoryStore.addMessage(sessionId, soulId, "system", summaryContent);

  // Delete summarized messages
  for (const msg of toSummarize) {
    await chatHistoryStore.deleteMessage(msg.id);
  }

  return { compacted: toSummarize.length, summary };
}

/**
 * Generate a research-focused summary using the compact provider.
 * Reusable by both ConversationCompactor and AgentEngine.
 */
export async function generateResearchSummary(
  messages: Array<{ role: string; content: string }>,
): Promise<string> {
  const provider = modelRouter.resolve("compact.task");
  if (!provider) return "";

  // Include up to 25 recent messages for context
  const recentHistory = messages.slice(-25);
  const historyStr = recentHistory
    .map(m => {
      return `${m.role}: ${(m.content || "").slice(0, 800)}`;
    })
    .join("\n");

  try {
    const result = await RequestQueue.enqueue(() =>
      provider.execute({
        messages: [{ role: "user" as const, content: COMPACT_PROMPT + "\n\nConversation:\n" + historyStr }],
      }),
    );
    return result?.content || "";
  } catch {
    return "";
  }
}

/** Legacy generateSummary for ConversationCompactor internal use (kept for API compat) */
async function generateSummary(messages: Array<{ role: string; content: string }>): Promise<string> {
  return generateResearchSummary(messages);
}
