/** chat-history skill handlers — read-only access to chat sessions and messages. */

const handlers = {
  async chatListSessions(args: {
    soulId?: string;
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const sessions = await chatHistoryStore.listSessions(args.soulId);
      const limit = Math.min(args.limit || 20, 100);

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
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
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
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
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
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const results = await chatHistoryStore.searchSessionsWithSnippets(
        args.query,
        args.soulId,
      );
      const limit = args.limit || 10;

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
    limit?: number;
  }): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
      await chatHistoryStore.initialize();

      const limit = Math.min(args.limit || 20, 100);
      const messages = await chatHistoryStore.searchMessagesAdvanced({
        query: args.query,
        soulId: args.soulId,
        sessionId: args.sessionId,
        role: args.role,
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

  async chatGetStats(_args: {}): Promise<any> {
    try {
      const { default: chatHistoryStore } = await import("../../../memory/ChatHistoryStore");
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
