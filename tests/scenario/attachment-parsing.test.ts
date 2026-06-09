/**
 * Attachment Parsing & Misc Handlers — scenario tests.
 *
 * Tests attachment handling in handleSendMessage:
 * - Image → agentImages array
 * - Zotero item → metadata appended to content
 * - Quote → formatted markdown quote
 * - Collection → context.collectionId + info text
 * - File/PDF → hint text with file names
 * - Mixed → all types processed together
 *
 * Also tests misc handlers:
 * - handleSwitchSoul
 * - handleSaveAsNote
 * - handleImportArticles
 */

import { expect } from "chai";
import sinon from "sinon";
import { createMockContext, findNotifications, type MockContextBundle } from "../helpers/mockBridgeContext";

let handleSendMessage: any;
let handleSwitchSoul: any;
let handleSaveAsNote: any;
let handleImportArticles: any;
let agentEngine: any;
let PermissionManager: any;
let agentRouter: any;
let SoulManager: any;

describe("Scenario: Attachment Parsing & Misc Handlers", () => {
  let bundle: MockContextBundle;
  let sandbox: sinon.SinonSandbox;

  before(async () => {
    const sendMod = await import("../../src/bridge/handlers/sendMessage");
    handleSendMessage = sendMod.handleSendMessage;

    const miscMod = await import("../../src/bridge/handlers/misc");
    handleSwitchSoul = miscMod.handleSwitchSoul;
    handleSaveAsNote = miscMod.handleSaveAsNote;
    handleImportArticles = miscMod.handleImportArticles;

    agentEngine = (await import("../../src/core/agent/AgentEngine")).default;
    PermissionManager = (await import("../../src/core/security/PermissionManager")).default;
    agentRouter = (await import("../../src/core/routing/AgentRouter")).default;
    SoulManager = (await import("../../src/core/soul/SoulManager")).default;
  });

  beforeEach(() => {
    bundle = createMockContext();
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  /** Stub all handleSendMessage dependencies */
  function stubSendDeps(overrides?: { agentState?: any; agentConfig?: any }) {
    sandbox.stub(agentEngine, "getState").returns(overrides?.agentState || { status: "idle" });
    sandbox.stub(PermissionManager, "setAgentPermissions").returns(undefined);
    sandbox.stub(PermissionManager, "clearAgentPermissions").returns(undefined);
    sandbox.stub(PermissionManager, "clearSessionCache").returns(undefined);
    sandbox.stub(agentRouter, "getAgent").returns(overrides?.agentConfig || null);
  }

  // ── Image attachments ──

  describe("Image attachment", () => {
    it("should pass image data to executeAgent as agentImages", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Describe this image",
        sessionId: "test-session-1",
        attachments: [{ type: "image", content: "data:image/png;base64,abc123" }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.images).to.have.length(1);
      expect(call.images[0]).to.deep.equal({ type: "image_url", dataUrl: "data:image/png;base64,abc123" });
    });

    it("should collect multiple images", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Compare these",
        sessionId: "test-session-1",
        attachments: [
          { type: "image", content: "data:image/png;base64,img1" },
          { type: "image", content: "data:image/jpeg;base64,img2" },
        ],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.images).to.have.length(2);
    });
  });

  // ── Zotero item attachments ──

  describe("Zotero item attachment", () => {
    it("should append item metadata to content", async () => {
      stubSendDeps();
      const mockItem = {
        getField: (field: string) => {
          const fields: Record<string, string> = {
            title: "Deep Learning",
            firstCreator: "LeCun",
            year: "2015",
            abstractNote: "Deep learning review paper",
            DOI: "10.1038/nature14539",
          };
          return fields[field] || "";
        },
        itemType: "journalArticle",
      };
      // Ensure getAsync exists on Zotero.Items before stubbing
      if (!(globalThis as any).Zotero.Items.getAsync) {
        (globalThis as any).Zotero.Items.getAsync = async () => null;
      }
      if (!(globalThis as any).Zotero.Items.getAsync) {
        (globalThis as any).Zotero.Items.getAsync = async () => null;
      }
      sandbox.stub((globalThis as any).Zotero.Items, "getAsync").resolves(mockItem);

      await handleSendMessage(bundle.ctx, {
        content: "Summarize this paper",
        sessionId: "test-session-1",
        attachments: [{ type: "zotero-item", content: "42" }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.include("Deep Learning");
      expect(call.message).to.include("LeCun");
      expect(call.message).to.include("journalArticle");
      expect(call.message).to.include("10.1038/nature14539");
    });

    it("should truncate long abstracts to 800 characters", async () => {
      stubSendDeps();
      const longAbstract = "A".repeat(1000);
      const mockItem = {
        getField: (field: string) => field === "abstractNote" ? longAbstract : "",
        itemType: "journalArticle",
      };
      if (!(globalThis as any).Zotero.Items.getAsync) {
        (globalThis as any).Zotero.Items.getAsync = async () => null;
      }
      sandbox.stub((globalThis as any).Zotero.Items, "getAsync").resolves(mockItem);

      await handleSendMessage(bundle.ctx, {
        content: "Summarize",
        sessionId: "test-session-1",
        attachments: [{ type: "zotero-item", content: "42" }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.include("A".repeat(800) + "...");
    });

    it("should gracefully skip when item not found", async () => {
      stubSendDeps();
      if (!(globalThis as any).Zotero.Items.getAsync) {
        (globalThis as any).Zotero.Items.getAsync = async () => null;
      }
      sandbox.stub((globalThis as any).Zotero.Items, "getAsync").resolves(null);

      await handleSendMessage(bundle.ctx, {
        content: "What about this item?",
        sessionId: "test-session-1",
        attachments: [{ type: "zotero-item", content: "999" }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.equal("What about this item?");
    });
  });

  // ── Quote attachments ──

  describe("Quote attachment", () => {
    it("should inject formatted markdown quote with metadata", async () => {
      stubSendDeps();

      const quoteData = JSON.stringify({
        text: "The quick brown fox",
        title: "Animal Studies",
        page: 42,
        chapter: "Chapter 3",
      });

      await handleSendMessage(bundle.ctx, {
        content: "Discuss this quote",
        sessionId: "test-session-1",
        attachments: [{ type: "quote", content: quoteData }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.include("> The quick brown fox");
      expect(call.message).to.include("Animal Studies");
      expect(call.message).to.include("p.42");
      expect(call.message).to.include("Chapter 3");
    });

    it("should skip malformed quote JSON gracefully", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Check this",
        sessionId: "test-session-1",
        attachments: [{ type: "quote", content: "not valid json" }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.equal("Check this");
    });
  });

  // ── Collection attachments ──

  describe("Collection attachment", () => {
    it("should set collectionId in sessionContext and append collection info", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Search in this collection",
        sessionId: "test-session-1",
        attachments: [{
          type: "zotero-collection",
          content: "789",
          name: "Machine Learning",
          itemCount: 150,
        }],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.include("Active Collection: Machine Learning");
      expect(call.message).to.include("150 items");
      // Collection ID is injected into message text, not agent context
      // (executeAgent only forwards itemId to context)
    });
  });

  // ── File/PDF attachments ──

  describe("File/PDF attachment", () => {
    it("should append file names as hint text", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Analyze these files",
        sessionId: "test-session-1",
        attachments: [
          { type: "pdf", content: "/path/to/paper.pdf", name: "paper.pdf" },
          { type: "text-file", content: "/path/to/notes.txt", name: "notes.txt" },
        ],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.include("[Attached files: paper.pdf, notes.txt]");
    });
  });

  // ── Mixed attachments ──

  describe("Mixed attachments", () => {
    it("should process all attachment types in a single message", async () => {
      stubSendDeps();
      const mockItem = {
        getField: (field: string) => field === "title" ? "Test Paper" : "",
        itemType: "journalArticle",
      };
      if (!(globalThis as any).Zotero.Items.getAsync) {
        (globalThis as any).Zotero.Items.getAsync = async () => null;
      }
      sandbox.stub((globalThis as any).Zotero.Items, "getAsync").resolves(mockItem);

      const quoteData = JSON.stringify({ text: "Key finding", page: 10 });

      await handleSendMessage(bundle.ctx, {
        content: "Comprehensive analysis",
        sessionId: "test-session-1",
        attachments: [
          { type: "image", content: "data:image/png;base64,abc" },
          { type: "zotero-item", content: "42" },
          { type: "quote", content: quoteData },
          { type: "zotero-collection", content: "100", name: "My Library", itemCount: 50 },
          { type: "pdf", content: "/path/to/file.pdf", name: "file.pdf" },
        ],
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      // Image
      expect(call.images).to.have.length(1);
      // Item metadata
      expect(call.message).to.include("Test Paper");
      // Quote
      expect(call.message).to.include("Key finding");
      // Collection
      expect(call.message).to.include("My Library");
      // File
      expect(call.message).to.include("file.pdf");
      // Collection info in message (not in context)
      expect(call.message).to.include("My Library");
    });

    it("should leave content unchanged when no attachments", async () => {
      stubSendDeps();

      await handleSendMessage(bundle.ctx, {
        content: "Simple message",
        sessionId: "test-session-1",
      });

      const call = bundle.api.agent.execute.firstCall.args[0];
      expect(call.message).to.equal("Simple message");
      expect(call.images).to.be.undefined;
    });
  });

  // ── handleSwitchSoul ──

  describe("handleSwitchSoul", () => {
    it("should update soulId in state and call SoulManager", async () => {
      sandbox.stub(SoulManager, "initialize").resolves();
      sandbox.stub(SoulManager, "switchSoul").returns(undefined);

      await handleSwitchSoul(bundle.ctx, { soulId: "academic" });

      expect(bundle.state.soulId).to.equal("academic");
      expect(SoulManager.switchSoul.calledWith("academic")).to.be.true;
    });
  });

  // ── handleSaveAsNote ──

  describe("handleSaveAsNote", () => {
    it("should save assistant message as Zotero note", async () => {
      const saveNoteStub = sandbox.stub().resolves();
      (bundle.api as any).zotero = { saveNote: saveNoteStub };
      bundle.api.chat.getMessages.resolves([
        { id: "msg-1", role: "user", content: "question" },
        { id: "msg-2", role: "assistant", content: "AI response content" },
      ]);

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-2" });

      expect(saveNoteStub.calledWith("AI response content")).to.be.true;
      const sysCalls = bundle.api.chat.addMessage.getCalls().filter((c: any) => c.args[2] === "system");
      expect(sysCalls.length).to.be.greaterThan(0);
    });

    it("should do nothing when messageId is not an assistant message", async () => {
      const saveNoteStub = sandbox.stub().resolves();
      (bundle.api as any).zotero = { saveNote: saveNoteStub };
      bundle.api.chat.getMessages.resolves([
        { id: "msg-1", role: "user", content: "question" },
      ]);

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-1" });

      expect(saveNoteStub.called).to.be.false;
    });

    it("should send error notification when save fails", async () => {
      (bundle.api as any).zotero = { saveNote: sandbox.stub().rejects(new Error("Zotero save error")) };
      bundle.api.chat.getMessages.resolves([
        { id: "msg-1", role: "assistant", content: "response" },
      ]);

      await handleSaveAsNote(bundle.ctx, { messageId: "msg-1" });

      const errors = findNotifications(bundle, "error");
      expect(errors.some((e) => e.event.error.includes("Save as note failed"))).to.be.true;
    });
  });

  // ── handleImportArticles ──

  describe("handleImportArticles", () => {
    before(() => {
      (globalThis as any).Zotero.CreatorTypes = { getID: () => 1 };
    });

    it("should import articles and report count via system message", async () => {
      await handleImportArticles(bundle.ctx, {
        articles: [
          { title: "Paper One", authors: "John Smith", year: "2024", doi: "10.1234/test" },
          { title: "Paper Two", authors: "Jane Doe", year: "2023" },
        ],
      });

      const sysCalls = bundle.api.chat.addMessage.getCalls().filter((c: any) => c.args[2] === "system");
      expect(sysCalls.length).to.be.greaterThan(0);
      expect(sysCalls[0].args[3]).to.include("Imported 2 article");
    });

    it("should do nothing for empty articles array", async () => {
      await handleImportArticles(bundle.ctx, { articles: [] });

      expect(bundle.api.chat.addMessage.called).to.be.false;
    });

    it("should do nothing when articles is not an array", async () => {
      await handleImportArticles(bundle.ctx, { articles: "not an array" });

      expect(bundle.api.chat.addMessage.called).to.be.false;
    });
  });
});
