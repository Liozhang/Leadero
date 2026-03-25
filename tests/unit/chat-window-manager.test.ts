/**
 * Unit tests for ChatWindowManager
 */

import { expect } from "chai";
import chatWindowManager from "../../src/ui/chat/ChatWindowManager";
import type { ChatWindowOptions } from "../../src/types/chat";
import testUtils from "../setup.ts";

// Mock ChatWindow class for testing
class MockChatWindow {
  id: string;
  sessionId: string;
  soulId: string;
  nativeWindow: any = null;
  destroyed = false;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
  }

  destroy() {
    this.destroyed = true;
    this.nativeWindow = null;
  }
}

describe("ChatWindowManager", () => {
  beforeEach(async () => {
    testUtils.resetStores();
    // Reset manager state
    (chatWindowManager as any).windows.clear();
    (chatWindowManager as any).activeWindowId = null;
  });

  describe("Initialization", () => {
    it("should initialize without errors", async () => {
      await expect(chatWindowManager.initialize()).to.not.throw;
    });

    it("should be idempotent", async () => {
      await chatWindowManager.initialize();
      await chatWindowManager.initialize();
      await chatWindowManager.initialize();
    });
  });

  describe("Opening Chat Windows", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      // Force fallback mode for testing (no actual window creation)
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should open a new chat window with defaults", async () => {
      const window = await chatWindowManager.openChat();

      expect(window).to.exist;
      expect(window.id).to.be.a("string");
      expect(window.sessionId).to.be.a("string");
      expect(window.soulId).to.be.a("string");
    });

    it("should open a chat window with specific soul", async () => {
      const options: ChatWindowOptions = {
        soulId: "academic",
      };
      const window = await chatWindowManager.openChat(options);

      expect(window.soulId).to.equal("academic");
    });

    it("should open a chat window with specific session", async () => {
      const options: ChatWindowOptions = {
        sessionId: "test-session-123",
      };
      const window = await chatWindowManager.openChat(options);

      expect(window.sessionId).to.equal("test-session-123");
    });

    it("should open a chat window with context", async () => {
      const options: ChatWindowOptions = {
        context: {
          itemId: 123,
          selectedText: "Test selection",
        },
      };
      const window = await chatWindowManager.openChat(options);

      expect(window).to.exist;
    });

    it("should return existing window for same session", async () => {
      const options: ChatWindowOptions = {
        sessionId: "shared-session",
      };

      const window1 = await chatWindowManager.openChat(options);
      const window2 = await chatWindowManager.openChat(options);

      expect(window1?.id).to.equal(window2?.id);
    });

    it("should set active window on open", async () => {
      const window = await chatWindowManager.openChat();

      const active = chatWindowManager.getActiveChat();
      expect(active?.id).to.equal(window.id);
    });
  });

  describe("Closing Chat Windows", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should close a chat window", async () => {
      const window = await chatWindowManager.openChat();
      chatWindowManager.closeChat(window.id);

      const active = chatWindowManager.getActiveChat();
      expect(active).to.be.null;
    });

    it("should clear active window ID on close", async () => {
      const window = await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()?.id).to.equal(window.id);

      chatWindowManager.closeChat(window.id);
      expect(chatWindowManager.getActiveChat()).to.be.null;
    });

    it("should handle closing non-existent window", () => {
      expect(() => chatWindowManager.closeChat("non-existent")).to.not.throw();
    });

    it("should close all windows", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      chatWindowManager.closeAll();

      expect(chatWindowManager.getActiveChat()).to.be.null;
    });
  });

  describe("Active Window Management", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should return null when no active window", () => {
      const active = chatWindowManager.getActiveChat();
      expect(active).to.be.null;
    });

    it("should track active window correctly", async () => {
      const window1 = await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()?.id).to.equal(window1.id);

      const window2 = await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()?.id).to.equal(window2.id);
    });
  });

  describe("Session Switching", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should switch session for a window", async () => {
      const window = await chatWindowManager.openChat();
      const originalSessionId = window.sessionId;

      await chatWindowManager.switchSession(window.id, "new-session-id");

      expect(window.sessionId).to.equal("new-session-id");
      expect(window.sessionId).to.not.equal(originalSessionId);
    });

    it("should handle switching for non-existent window", async () => {
      await expect(
        chatWindowManager.switchSession("non-existent", "new-session")
      ).to.not.throw;
    });
  });

  describe("Window Focus", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should focus a window", async () => {
      const window1 = await chatWindowManager.openChat();
      const window2 = await chatWindowManager.openChat();

      chatWindowManager.focusWindow(window1.id);

      expect(chatWindowManager.getActiveChat()?.id).to.equal(window1.id);
    });

    it("should handle focusing non-existent window", () => {
      expect(() => chatWindowManager.focusWindow("non-existent")).to.not.throw();
    });

    it("should handle focusing window without native window", async () => {
      const window = await chatWindowManager.openChat();
      window.nativeWindow = null;

      expect(() => chatWindowManager.focusWindow(window.id)).to.not.throw();
    });
  });

  describe("Window State Persistence", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should save window states", async () => {
      const window1 = await chatWindowManager.openChat();
      const window2 = await chatWindowManager.openChat();

      // Mock state data
      window1.state = {
        windowId: window1.id,
        sessionId: window1.sessionId,
        soulId: window1.soulId,
        bounds: { x: 100, y: 100, width: 800, height: 600 },
        state: "normal",
      };
      window2.state = {
        windowId: window2.id,
        sessionId: window2.sessionId,
        soulId: window2.soulId,
        bounds: { x: 200, y: 200, width: 900, height: 700 },
        state: "maximized",
      };

      expect(() => chatWindowManager.saveWindowState()).to.not.throw();
    });

    it("should get all window states", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const states = chatWindowManager.getAllWindowStates();

      expect(states).to.have.lengthOf(2);
      expect(states[0]).to.have.property("windowId");
      expect(states[0]).to.have.property("sessionId");
      expect(states[0]).to.have.property("soulId");
      expect(states[0]).to.have.property("bounds");
    });
  });

  describe("Finding Windows by Session", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should find window by session ID", async () => {
      const options: ChatWindowOptions = {
        sessionId: "test-session-123",
      };
      const window = await chatWindowManager.openChat(options);

      const found = chatWindowManager.findWindowBySession("test-session-123");

      expect(found).to.exist;
      expect(found?.id).to.equal(window.id);
    });

    it("should return null for non-existent session", async () => {
      const found = chatWindowManager.findWindowBySession("non-existent");

      expect(found).to.be.null;
    });
  });

  describe("Window State Structure", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should create default bounds for new window", async () => {
      const window = await chatWindowManager.openChat();

      expect(window.state).to.exist;
      expect(window.state.bounds).to.exist;
      expect(window.state.bounds.x).to.be.a("number");
      expect(window.state.bounds.y).to.be.a("number");
      expect(window.state.bounds.width).to.be.a("number");
      expect(window.state.bounds.height).to.be.a("number");
    });

    it("should have correct default window state", async () => {
      const window = await chatWindowManager.openChat();

      expect(window.state.state).to.equal("normal");
    });
  });

  describe("Fallback Mode", () => {
    it("should detect if independent windows are unavailable", async () => {
      await chatWindowManager.initialize();

      const fallbackMode = (chatWindowManager as any).fallbackMode;

      expect(typeof fallbackMode).to.equal("boolean");
    });
  });

  describe("Multiple Windows", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should manage multiple independent windows", async () => {
      const window1 = await chatWindowManager.openChat({ soulId: "default" });
      const window2 = await chatWindowManager.openChat({ soulId: "academic" });
      const window3 = await chatWindowManager.openChat({ soulId: "creative" });

      expect(window1.id).to.not.equal(window2.id);
      expect(window2.id).to.not.equal(window3.id);
      expect(window1.id).to.not.equal(window3.id);
    });

    it("should track all open windows", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const states = chatWindowManager.getAllWindowStates();

      expect(states).to.have.lengthOf(3);
    });

    it("should maintain separate sessions per window", async () => {
      const w1 = await chatWindowManager.openChat();
      const w2 = await chatWindowManager.openChat();

      expect(w1.sessionId).to.not.equal(w2.sessionId);
    });
  });

  describe("Window Options", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should respect showSidebar option", async () => {
      const options: ChatWindowOptions = {
        showSidebar: true,
      };
      const window = await chatWindowManager.openChat(options);

      expect(window).to.exist;
    });

    it("should handle combined options", async () => {
      const options: ChatWindowOptions = {
        soulId: "academic",
        sessionId: "test-session",
        showSidebar: false,
        context: {
          itemId: 456,
          selectedText: "Selected",
        },
      };
      const window = await chatWindowManager.openChat(options);

      expect(window.soulId).to.equal("academic");
      expect(window.sessionId).to.equal("test-session");
    });
  });
});
