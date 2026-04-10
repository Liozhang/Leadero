/**
 * Unit tests for ChatHistoryStore
 */

import { expect } from "chai";
import chatHistoryStore from "../../src/core/memory/ChatHistoryStore";
import type { ChatSession, ChatMessage } from "../../src/types/chat";

// Import testUtils
import testUtils from "../setup";

describe("ChatHistoryStore", () => {
  beforeEach(() => {
    testUtils.resetStores();
  });

  afterEach(async () => {
    // Clean up
    const sessions = await chatHistoryStore.listSessions();
    for (const session of sessions) {
      await chatHistoryStore.deleteSession(session.id);
    }
  });

  describe("Initialization", () => {
    it("should initialize without errors", async () => {
      await expect(chatHistoryStore.initialize()).to.not.throw;
    });

    it("should be idempotent when initialized multiple times", async () => {
      await chatHistoryStore.initialize();
      await chatHistoryStore.initialize();
      await chatHistoryStore.initialize();
      // Should not throw
    });
  });

  describe("Session Management", () => {
    it("should create a new session with default title", async () => {
      const session = await chatHistoryStore.createSession("default");

      expect(session).to.exist;
      expect(session.id).to.be.a("string");
      expect(session.soulId).to.equal("default");
      expect(session.title).to.be.a("string");
      expect(session.createdAt).to.be.a("number");
      expect(session.updatedAt).to.be.a("number");
      expect(session.messageCount).to.equal(0);
      expect(session.pinned).to.be.false;
    });

    it("should create a new session with custom title", async () => {
      const session = await chatHistoryStore.createSession(
        "academic",
        "My Research Session"
      );

      expect(session.title).to.equal("My Research Session");
    });

    it("should create a session with context", async () => {
      const context = {
        itemId: 123,
        selectedText: "Lorem ipsum",
      };
      const session = await chatHistoryStore.createSession(
        "default",
        undefined,
        context
      );

      expect(session.context).to.deep.include(context);
    });

    it("should retrieve a session by ID", async () => {
      const created = await chatHistoryStore.createSession("default");
      const retrieved = await chatHistoryStore.getSession(created.id);

      expect(retrieved).to.exist;
      expect(retrieved?.id).to.equal(created.id);
      expect(retrieved?.soulId).to.equal(created.soulId);
    });

    it("should return null for non-existent session", async () => {
      const session = await chatHistoryStore.getSession("non-existent");
      expect(session).to.be.null;
    });

    it("should list all sessions", async () => {
      await chatHistoryStore.createSession("default");
      await chatHistoryStore.createSession("academic");
      await chatHistoryStore.createSession("creative");

      const sessions = await chatHistoryStore.listSessions();
      expect(sessions).to.have.lengthOf(3);
    });

    it("should list sessions filtered by soul", async () => {
      await chatHistoryStore.createSession("default");
      await chatHistoryStore.createSession("academic");
      await chatHistoryStore.createSession("academic");
      await chatHistoryStore.createSession("creative");

      const academicSessions = await chatHistoryStore.listSessions("academic");
      expect(academicSessions).to.have.lengthOf(2);
      expect(academicSessions.every((s) => s.soulId === "academic")).to.be.true;
    });

    it("should delete a session", async () => {
      const session = await chatHistoryStore.createSession("default");
      await chatHistoryStore.deleteSession(session.id);

      const retrieved = await chatHistoryStore.getSession(session.id);
      expect(retrieved).to.be.null;
    });

    it("should update session title", async () => {
      const session = await chatHistoryStore.createSession("default");
      await chatHistoryStore.updateSessionTitle(session.id, "New Title");

      const updated = await chatHistoryStore.getSession(session.id);
      expect(updated?.title).to.equal("New Title");
    });

    it("should pin/unpin a session", async () => {
      const session = await chatHistoryStore.createSession("default");

      await chatHistoryStore.pinSession(session.id, true);
      let pinned = await chatHistoryStore.getSession(session.id);
      expect(pinned?.pinned).to.be.true;

      await chatHistoryStore.pinSession(session.id, false);
      pinned = await chatHistoryStore.getSession(session.id);
      expect(pinned?.pinned).to.be.false;
    });

    it("should list sessions with pinned first", async () => {
      const s1 = await chatHistoryStore.createSession("default");
      const s2 = await chatHistoryStore.createSession("default");
      const s3 = await chatHistoryStore.createSession("default");

      await chatHistoryStore.pinSession(s2.id, true);

      const sessions = await chatHistoryStore.listSessions();
      expect(sessions[0].id).to.equal(s2.id); // Pinned session first
    });
  });

  describe("Message Management", () => {
    let session: ChatSession;

    beforeEach(async () => {
      session = await chatHistoryStore.createSession("default");
    });

    it("should add a user message", async () => {
      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "user",
        "Hello, world!"
      );

      expect(message).to.exist;
      expect(message.sessionId).to.equal(session.id);
      expect(message.role).to.equal("user");
      expect(message.content).to.equal("Hello, world!");
    });

    it("should add an assistant message", async () => {
      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "Hi! How can I help?"
      );

      expect(message.role).to.equal("assistant");
    });

    it("should add a system message", async () => {
      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "system",
        "System initialized"
      );

      expect(message.role).to.equal("system");
    });

    it("should add message with metadata", async () => {
      const metadata = {
        model: "gpt-4",
        tokens: { prompt: 10, completion: 20, total: 30 },
      };
      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "Response",
        metadata
      );

      expect(message.metadata).to.deep.include(metadata);
    });

    it("should retrieve messages for a session", async () => {
      await chatHistoryStore.addMessage(session.id, "default", "user", "Msg 1");
      await chatHistoryStore.addMessage(session.id, "default", "assistant", "Resp 1");
      await chatHistoryStore.addMessage(session.id, "default", "user", "Msg 2");

      const messages = await chatHistoryStore.getMessages(session.id);
      expect(messages).to.have.lengthOf(3);
    });

    it("should retrieve messages with limit", async () => {
      for (let i = 0; i < 10; i++) {
        await chatHistoryStore.addMessage(
          session.id,
          "default",
          "user",
          `Message ${i}`
        );
      }

      const messages = await chatHistoryStore.getMessages(session.id, 5);
      expect(messages).to.have.lengthOf(5);
    });

    it("should limit messages by default", async () => {
      for (let i = 0; i < 60; i++) {
        await chatHistoryStore.addMessage(
          session.id,
          "default",
          "user",
          `Message ${i}`
        );
      }

      const messages = await chatHistoryStore.getMessages(session.id);
      // Default limit is 50
      expect(messages).to.have.lengthOf(50);
    });

    it("should delete a message", async () => {
      const msg = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "user",
        "Test"
      );

      await chatHistoryStore.deleteMessage(msg.id);

      const messages = await chatHistoryStore.getMessages(session.id);
      expect(messages).to.have.lengthOf(0);
    });

    it("should update session message count", async () => {
      await chatHistoryStore.addMessage(session.id, "default", "user", "Msg 1");
      await chatHistoryStore.addMessage(session.id, "default", "assistant", "Resp 1");
      await chatHistoryStore.addMessage(session.id, "default", "user", "Msg 2");

      const updatedSession = await chatHistoryStore.getSession(session.id);
      expect(updatedSession?.messageCount).to.equal(3);
    });

    it("should update session timestamp on new message", async () => {
      const createdAt = session.updatedAt;
      await new Promise((resolve) => setTimeout(resolve, 10));

      await chatHistoryStore.addMessage(session.id, "default", "user", "New");

      const updatedSession = await chatHistoryStore.getSession(session.id);
      expect(updatedSession?.updatedAt).to.be.greaterThan(createdAt);
    });
  });

  describe("Search Functionality", () => {
    beforeEach(async () => {
      const session = await chatHistoryStore.createSession("default");

      await chatHistoryStore.addMessage(session.id, "default", "user", "What is machine learning?");
      await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "Machine learning is a subset of AI."
      );
      await chatHistoryStore.addMessage(
        session.id,
        "default",
        "user",
        "Tell me about deep learning."
      );
      await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "Deep learning uses neural networks."
      );
    });

    it("should search messages by content", async () => {
      const results = await chatHistoryStore.searchMessages("learning");

      expect(results).to.have.lengthOf(4); // All 4 messages contain "learning"
    });

    it("should search messages case-insensitively", async () => {
      const results1 = await chatHistoryStore.searchMessages("MACHINE");
      const results2 = await chatHistoryStore.searchMessages("machine");

      expect(results1).to.have.lengthOf(results2.length);
    });

    it("should return empty array for no matches", async () => {
      const results = await chatHistoryStore.searchMessages("xyzabc123");
      expect(results).to.have.lengthOf(0);
    });
  });

  describe("Export Functionality", () => {
    let session: ChatSession;

    beforeEach(async () => {
      session = await chatHistoryStore.createSession("default", "Test Session");
      await chatHistoryStore.addMessage(
        session.id,
        "default",
        "user",
        "What is AI?"
      );
      await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "AI stands for Artificial Intelligence."
      );
    });

    it("should export session as JSON", async () => {
      const exported = await chatHistoryStore.exportSession(session.id, "json");
      const data = JSON.parse(exported);

      expect(data).to.have.property("session");
      expect(data).to.have.property("messages");
      expect(data.session.title).to.equal("Test Session");
      expect(data.messages).to.have.lengthOf(2);
    });

    it("should export session as Markdown", async () => {
      const exported = await chatHistoryStore.exportSession(session.id, "markdown");

      expect(exported).to.contain("Test Session");
      expect(exported).to.contain("What is AI?");
      expect(exported).to.contain("AI stands for");
    });

    it("should export session as TXT", async () => {
      const exported = await chatHistoryStore.exportSession(session.id, "txt");

      expect(exported).to.be.a("string");
      expect(exported).to.contain("What is AI?");
    });

    it("should export all sessions for a soul", async () => {
      await chatHistoryStore.createSession("default", "Session 2");
      await chatHistoryStore.createSession("academic", "Session 3");

      const exported = await chatHistoryStore.exportAllSessions("default");
      const data = JSON.parse(exported);

      expect(data.sessions).to.have.lengthOf(2); // default has 2 sessions
      expect(data.sessions.every((s: any) => s.soulId === "default")).to.be.true;
    });
  });

  describe("Statistics", () => {
    it("should return empty stats initially", async () => {
      const stats = await chatHistoryStore.getStats();

      expect(stats.totalSessions).to.equal(0);
      expect(stats.totalMessages).to.equal(0);
    });

    it("should calculate statistics correctly", async () => {
      const s1 = await chatHistoryStore.createSession("default");
      const s2 = await chatHistoryStore.createSession("academic");

      await chatHistoryStore.addMessage(s1.id, "default", "user", "Msg 1");
      await chatHistoryStore.addMessage(s1.id, "default", "assistant", "Resp 1");
      await chatHistoryStore.addMessage(s2.id, "academic", "user", "Msg 2");

      const stats = await chatHistoryStore.getStats();

      expect(stats.totalSessions).to.equal(2);
      expect(stats.totalMessages).to.equal(3);
      expect(stats.bySoul.default).to.exist;
      expect(stats.bySoul.default.sessions).to.equal(1);
      expect(stats.bySoul.default.messages).to.equal(2);
    });
  });

  describe("Session Context", () => {
    it("should store and retrieve session context", async () => {
      const context = {
        itemId: 12345,
        collectionId: 678,
        selectedText: "Selected text from PDF",
        channelType: "telegram",
        extra: { customField: "value" },
      };

      const session = await chatHistoryStore.createSession(
        "default",
        "Context Test",
        context
      );

      expect(session.context).to.deep.include(context);
    });

    it("should handle null context", async () => {
      const session = await chatHistoryStore.createSession("default");

      expect(session.context).to.not.exist;
    });
  });

  describe("Message Metadata", () => {
    it("should store tool calls in metadata", async () => {
      const session = await chatHistoryStore.createSession("default");
      const metadata = {
        toolCalls: [
          {
            id: "call_123",
            name: "search-library",
            arguments: { query: "test" },
            result: { items: [] as any[] },
          },
        ],
      };

      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "assistant",
        "I searched for items.",
        metadata
      );

      expect(message.metadata?.toolCalls).to.have.lengthOf(1);
      expect(message.metadata?.toolCalls[0].name).to.equal("search-library");
    });

    it("should store attachments in metadata", async () => {
      const session = await chatHistoryStore.createSession("default");
      const metadata = {
        attachments: [
          { type: "zotero-item", content: "123", name: "Research Paper" },
          { type: "file", content: "/path/to/file.pdf" },
        ],
      };

      const message = await chatHistoryStore.addMessage(
        session.id,
        "default",
        "user",
        "Please analyze this.",
        metadata
      );

      expect(message.metadata?.attachments).to.have.lengthOf(2);
    });
  });
});
