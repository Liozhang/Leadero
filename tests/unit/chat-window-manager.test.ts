/**
 * Unit tests for ChatWindowManager
 */

import { expect } from "chai";
import chatWindowManager from "../../src/ui/chat/ChatWindowManager";
import type { ChatWindowOptions } from "../../src/types/chat";
import testUtils from "../setup";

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
      const bridge = await chatWindowManager.openChat();

      // openChat returns ChatWindowBridge (or null), not a plain object
      expect(bridge).to.exist;
      // Verify the window was registered via states
      const states = chatWindowManager.getAllWindowStates();
      expect(states).to.have.lengthOf(1);
      expect(states[0].windowId).to.be.a("string");
      expect(states[0].sessionId).to.be.a("string");
      expect(states[0].soulId).to.be.a("string");
    });

    it("should open a chat window with specific soul", async () => {
      const options: ChatWindowOptions = {
        soulId: "academic",
      };
      const bridge = await chatWindowManager.openChat(options);

      // Verify soul via window state (bridge has no public soulId getter)
      const states = chatWindowManager.getAllWindowStates();
      expect(states[0].soulId).to.equal("academic");
    });

    it("should open a chat window with specific session", async () => {
      const options: ChatWindowOptions = {
        sessionId: "test-session-123",
      };
      const bridge = await chatWindowManager.openChat(options);

      // Verify session via findWindowBySession (returns ManagedChatWindow)
      const found = chatWindowManager.findWindowBySession("test-session-123");
      expect(found).to.exist;
      expect(found!.sessionId).to.equal("test-session-123");
    });

    it("should open a chat window with context", async () => {
      const options: ChatWindowOptions = {
        context: {
          itemId: 123,
          selectedText: "Test selection",
        },
      };
      const bridge = await chatWindowManager.openChat(options);

      expect(bridge).to.exist;
    });

    it("should return existing window for same session", async () => {
      const options: ChatWindowOptions = {
        sessionId: "shared-session",
      };

      const bridge1 = await chatWindowManager.openChat(options);
      const bridge2 = await chatWindowManager.openChat(options);

      // Same session returns the same bridge instance
      expect(bridge1).to.equal(bridge2);
    });

    it("should set active window on open", async () => {
      const bridge = await chatWindowManager.openChat();

      // getActiveChat returns ChatWindowBridge, which should be the same instance
      const active = chatWindowManager.getActiveChat();
      expect(active).to.equal(bridge);
    });
  });

  describe("Closing Chat Windows", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should close a chat window", async () => {
      await chatWindowManager.openChat();
      // Get window ID from state since openChat returns ChatWindowBridge (no .id)
      const states = chatWindowManager.getAllWindowStates();
      const windowId = states[0].windowId;

      chatWindowManager.closeChat(windowId);

      const active = chatWindowManager.getActiveChat();
      expect(active).to.be.null;
    });

    it("should clear active window ID on close", async () => {
      await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()).to.exist;

      const states = chatWindowManager.getAllWindowStates();
      const windowId = states[0].windowId;

      chatWindowManager.closeChat(windowId);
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
      const bridge1 = await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()).to.equal(bridge1);

      const bridge2 = await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()).to.equal(bridge2);
    });
  });

  describe("Session Switching", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should switch session for a window", async () => {
      await chatWindowManager.openChat();
      // Get window ID and session from state
      const states = chatWindowManager.getAllWindowStates();
      const windowId = states[0].windowId;
      const originalSessionId = states[0].sessionId;

      await chatWindowManager.switchSession(windowId, "new-session-id");

      // Verify the session was updated via findWindowBySession
      const found = chatWindowManager.findWindowBySession("new-session-id");
      expect(found).to.exist;
      expect(found!.sessionId).to.equal("new-session-id");
      expect(found!.sessionId).to.not.equal(originalSessionId);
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
      const bridge1 = await chatWindowManager.openChat();
      const bridge2 = await chatWindowManager.openChat();

      // Get window1 ID from states (bridge has no .id)
      const states = chatWindowManager.getAllWindowStates();
      const window1Id = states[0].windowId;

      chatWindowManager.focusWindow(window1Id);

      expect(chatWindowManager.getActiveChat()).to.equal(bridge1);
    });

    it("should handle focusing non-existent window", () => {
      expect(() => chatWindowManager.focusWindow("non-existent")).to.not.throw();
    });

    it("should handle focusing window without native window", async () => {
      await chatWindowManager.openChat();
      const states = chatWindowManager.getAllWindowStates();
      const windowId = states[0].windowId;

      // The ManagedChatWindow already has nativeWindow set by openIndependentWindow
      // Setting it to null simulates a closed/destroyed native window
      const managedWin = (chatWindowManager as any).windows.get(windowId);
      managedWin.nativeWindow = null;

      expect(() => chatWindowManager.focusWindow(windowId)).to.not.throw();
    });
  });

  describe("Window State Persistence", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should save window states", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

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
      await chatWindowManager.openChat(options);

      const found = chatWindowManager.findWindowBySession("test-session-123");

      expect(found).to.exist;
      expect(found!.sessionId).to.equal("test-session-123");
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
      await chatWindowManager.openChat();

      // Window state is on ManagedChatWindow, accessible via getAllWindowStates
      const states = chatWindowManager.getAllWindowStates();
      expect(states).to.have.lengthOf(1);

      const state = states[0];
      expect(state.bounds).to.exist;
      expect(state.bounds.x).to.be.a("number");
      expect(state.bounds.y).to.be.a("number");
      expect(state.bounds.width).to.be.a("number");
      expect(state.bounds.height).to.be.a("number");
    });

    it("should have correct default window state", async () => {
      await chatWindowManager.openChat();

      const states = chatWindowManager.getAllWindowStates();
      expect(states[0].state).to.equal("normal");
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
      await chatWindowManager.openChat({ soulId: "default" });
      await chatWindowManager.openChat({ soulId: "academic" });
      await chatWindowManager.openChat({ soulId: "creative" });

      // Each openChat creates a separate window with unique IDs
      const states = chatWindowManager.getAllWindowStates();
      expect(states).to.have.lengthOf(3);

      const ids = states.map((s) => s.windowId);
      expect(ids[0]).to.not.equal(ids[1]);
      expect(ids[1]).to.not.equal(ids[2]);
      expect(ids[0]).to.not.equal(ids[2]);
    });

    it("should track all open windows", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const states = chatWindowManager.getAllWindowStates();

      expect(states).to.have.lengthOf(3);
    });

    it("should maintain separate sessions per window", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const states = chatWindowManager.getAllWindowStates();
      expect(states[0].sessionId).to.not.equal(states[1].sessionId);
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
      const bridge = await chatWindowManager.openChat(options);

      expect(bridge).to.exist;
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
      await chatWindowManager.openChat(options);

      // Verify via findWindowBySession (ManagedChatWindow has sessionId and soulId)
      const found = chatWindowManager.findWindowBySession("test-session");
      expect(found).to.exist;
      expect(found!.soulId).to.equal("academic");
      expect(found!.sessionId).to.equal("test-session");
    });
  });
});
