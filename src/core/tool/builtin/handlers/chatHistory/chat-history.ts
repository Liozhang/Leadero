/** chat-history skill handlers — read-only access to chat sessions and messages. */

import { truncate } from "../../../../../utils/truncate";

/** Extract a short snippet around the first occurrence of query in text. */
function extractSnippet(text: string, query: string): string {
  if (!text) return "";
  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return truncate(text, 120);
  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, idx + query.length + 80);
  let snippet = "";
  if (start > 0) snippet += "...";
  snippet += text.slice(start, end);
  if (end < text.length) snippet += "...";
  return snippet;
}

interface ExchangeMessage {
  id: string;
  sessionId: string;
  role: string;
  content: string;
  timestamp: number;
}

interface ChatExchange {
  sessionId: string;
  sessionTitle: string;
  matchMessageId: string;
  matchTimestamp: number;
  matchRole: string;
  matchSnippet: string;
  messages: ExchangeMessage[];
}

const handlers = {
  async chatListSessions(args: {
    soulId?: string;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const sessions = await chatHistoryStore.listSessions(args.soulId);
      const limit = Math.min(args.limit ?? 20, 100);

      return {
        total: sessions.length,
        sessions: sessions.slice(0, limit).map((s: any) => ({
          id: s.id,
          soulId: s.soulId,
          title: s.title,
          messageCount: s.messageCount,
          pinned: s.pinned,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          lastMessageSnippet: s.lastMessageSnippet,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },

  async chatGetSession(args: { sessionId: string }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const session = await chatHistoryStore.getSession(args.sessionId);
      if (!session) {
        return { success: false, error: `Session not found: ${args.sessionId}` };
      }

      return {
        success: true,
        session: {
          id: session.id,
          soulId: session.soulId,
          title: session.title,
          messageCount: session.messageCount,
          pinned: session.pinned,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          context: session.context,
        },
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },

  async chatGetMessages(args: {
    sessionId: string;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const limit = Math.min(args.limit || 50, 200);
      const messages = await chatHistoryStore.getMessages(args.sessionId, limit);

      return {
        sessionId: args.sessionId,
        total: messages.length,
        messages: messages.map((m: any) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          timestamp: m.timestamp,
          metadata: m.metadata,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },

  async chatSearchSessions(args: {
    query: string;
    soulId?: string;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const results = await chatHistoryStore.searchSessionsWithSnippets(
        args.query,
        args.soulId,
      );
      const limit = args.limit ?? 10;

      return {
        query: args.query,
        total: results.length,
        sessions: results.slice(0, limit).map((r: any) => ({
          id: r.session.id,
          title: r.session.title,
          soulId: r.session.soulId,
          messageCount: r.session.messageCount,
          updatedAt: r.session.updatedAt,
          matchSnippet: r.matchSnippet,
          matchRole: r.matchRole,
          matchTimestamp: r.matchTimestamp,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },

  async chatSearchMessages(args: {
    query: string;
    soulId?: string;
    sessionId?: string;
    role?: "user" | "assistant" | "system" | "error";
    startTime?: number;
    endTime?: number;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const limit = Math.min(args.limit ?? 20, 100);
      const messages = await chatHistoryStore.searchMessagesAdvanced({
        query: args.query,
        soulId: args.soulId,
        sessionId: args.sessionId,
        role: args.role,
        startTime: args.startTime,
        endTime: args.endTime,
        limit,
      });

      return {
        query: args.query,
        total: messages.length,
        messages: messages.map((m: any) => ({
          id: m.id,
          sessionId: m.sessionId,
          role: m.role,
          content: m.content,
          timestamp: m.timestamp,
        })),
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },

  async chatSearchExchange(args: {
    query: string;
    sessionId?: string;
    contextMessages?: number;
    role?: "user" | "assistant";
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const contextSize = Math.min(args.contextMessages || 3, 10);
      const limit = Math.min(args.limit || 5, 20);

      // Step 1: Search for matching messages
      const matches = await chatHistoryStore.searchMessagesAdvanced({
        query: args.query,
        sessionId: args.sessionId,
        role: args.role,
        limit,
      });

      if (!matches || matches.length === 0) {
        return {
          query: args.query,
          totalExchanges: 0,
          exchanges: [],
        };
      }

      // Step 2: De-duplicate by session+proximity (merge matches within the same context window)
      const seen = new Set<string>();
      const exchanges: ChatExchange[] = [];

      for (const match of matches) {
        const key = `${match.sessionId}:${match.timestamp}`;
        if (seen.has(key)) continue;

        // Get context messages around the match
        const ctx = await chatHistoryStore.getMessagesAround(
          match.sessionId,
          match.timestamp,
          contextSize,
          contextSize,
        );

        // Build exchange
        const allMessages: ExchangeMessage[] = [
          ...ctx.before.map(m => ({
            id: m.id,
            sessionId: m.sessionId,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp,
          })),
        ];

        // Center message (might be null if exact timestamp not found, use match itself)
        const centerMsg = ctx.center || match;
        allMessages.push({
          id: centerMsg.id,
          sessionId: centerMsg.sessionId,
          role: centerMsg.role,
          content: centerMsg.content,
          timestamp: centerMsg.timestamp,
        });

        allMessages.push(...ctx.after.map(m => ({
          id: m.id,
          sessionId: m.sessionId,
          role: m.role,
          content: m.content,
          timestamp: m.timestamp,
        })));

        // Mark all messages in this window as seen to avoid overlap
        for (const m of allMessages) {
          seen.add(`${m.sessionId}:${m.timestamp}`);
        }

        // Get session title
        const session = await chatHistoryStore.getSession(match.sessionId);
        const sessionTitle = session?.title || "Untitled Session";

        // Build snippet from the match
        const snippet = extractSnippet(centerMsg.content, args.query);

        exchanges.push({
          sessionId: match.sessionId,
          sessionTitle,
          matchMessageId: centerMsg.id,
          matchTimestamp: centerMsg.timestamp,
          matchRole: centerMsg.role,
          matchSnippet: snippet,
          messages: allMessages,
        });

        if (exchanges.length >= limit) break;
      }

      return {
        query: args.query,
        totalExchanges: exchanges.length,
        exchanges,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat exchange search failed' };
    }
  },

  async chatGetStats(_args: unknown): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const stats = await chatHistoryStore.getStats();

      return {
        totalSessions: stats.totalSessions,
        totalMessages: stats.totalMessages,
        bySoul: stats.bySoul,
        oldestSession: stats.oldestSession,
        newestSession: stats.newestSession,
      };
    } catch (err: any) {
      return { success: false, error: err.message || 'Chat history operation failed' };
    }
  },
};

export default handlers;
