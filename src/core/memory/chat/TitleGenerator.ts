/**
 * AI-powered session title generation.
 *
 * Uses the chat provider to summarize the first ~6 exchange messages
 * into a concise title. Returns null on any failure (no provider, too
 * few messages, network error, etc.) so callers can fall back silently.
 */

import type { ChatMessage, ChatSession } from "../../../types/chat";
import { truncate } from "../../../utils/truncate";

interface TitleGeneratorDeps {
  getSession: (id: string) => Promise<ChatSession | null>;
  getMessages: (sessionId: string, limit?: number) => Promise<ChatMessage[]>;
  updateSessionTitle: (id: string, title: string) => Promise<void>;
}

/**
 * Auto-generate a concise session title based on conversation content.
 * Uses the first 6 user+assistant messages (or first 2000 chars) with the chat model.
 * Returns the generated title, or null on failure.
 *
 * Skips generation if the session title was already customized.
 */
export async function generateSessionTitle(
  sessionId: string,
  deps: TitleGeneratorDeps,
): Promise<string | null> {
  try {
    const session = await deps.getSession(sessionId);
    if (!session) return null;

    // Skip if title was already customized (doesn't match default pattern)
    if (!session.title.startsWith("Chat ")) return null;

    const messages = await deps.getMessages(sessionId, 10);
    const exchangeMessages = messages.filter(
      (m) => m.role === "user" || m.role === "assistant",
    );

    if (exchangeMessages.length < 6) return null;

    // Build conversation summary: first 6 messages or 2000 chars
    let totalChars = 0;
    const MAX_CHARS = 2000;
    const MAX_MESSAGES = 6;
    const parts: string[] = [];
    for (const m of exchangeMessages) {
      if (parts.length >= MAX_MESSAGES) break;
      const text = m.content.slice(0, 500);
      if (totalChars + text.length > MAX_CHARS) break;
      parts.push(`${m.role}: ${text}`);
      totalChars += text.length;
    }

    if (parts.length < 1) return null;

    const conversation = parts.join("\n");

    // Use chat model for title generation
    const { default: AIProviderRegistry } = await import("../../ai/AIProviderRegistry");
    const { default: RequestQueue } = await import("../../ai/RequestQueue");

    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) return null;

    const response = await RequestQueue.enqueue(() =>
      provider.execute({
        messages: [
          {
            role: "user",
            content:
              `Generate a concise title for this chat session. Rules:\n` +
              `- Maximum 30 characters\n` +
              `- Use the same language as the conversation\n` +
              `- No quotes, no punctuation at the end\n` +
              `- Just output the title, nothing else\n\n` +
              `Conversation:\n${conversation}`,
          },
        ],
      }),
    );

    let title = (response.content || "").trim();
    // Clean up: remove surrounding quotes if present
    if (title.startsWith('"') && title.endsWith('"')) title = title.slice(1, -1);
    if (title.startsWith("'") && title.endsWith("'")) title = title.slice(1, -1);
    // Truncate to 30 chars
    if (title.length > 30) title = truncate(title, 27);

    if (!title || title.length < 2) return null;

    // Update in DB
    await deps.updateSessionTitle(sessionId, title);
    return title;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\chat\TitleGenerator: " + e);
    return null;
  }
}
