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
      // Verify the window was registered via internal map
      const windows = (chatWindowManager as any).windows;
      expect(windows.size).to.equal(1);
      const win = windows.values().next().value;
      expect(win.id).to.be.a("string");
      expect(win.sessionId).to.be.a("string");
      expect(win.soulId).to.be.a("string");
    });

    it("should open a chat window with specific soul", async () => {
      const options: ChatWindowOptions = {
        soulId: "academic",
      };
      const bridge = await chatWindowManager.openChat(options);

      // Verify soul via internal map
      const windows = (chatWindowManager as any).windows;
      const win = windows.values().next().value;
      expect(win.soulId).to.equal("academic");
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
      // Get window ID from internal map since openChat returns ChatWindowBridge (no .id)
      const windows = (chatWindowManager as any).windows;
      const windowId = windows.keys().next().value;

      chatWindowManager.closeChat(windowId);

      const active = chatWindowManager.getActiveChat();
      expect(active).to.be.null;
    });

    it("should clear active window ID on close", async () => {
      await chatWindowManager.openChat();
      expect(chatWindowManager.getActiveChat()).to.exist;

      const windows = (chatWindowManager as any).windows;
      const windowId = windows.keys().next().value;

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
      // Get window ID and session from internal map
      const windows = (chatWindowManager as any).windows;
      const windowId = windows.keys().next().value;
      const originalSessionId = windows.get(windowId).sessionId;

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

      // Get window1 ID from internal map (bridge has no .id)
      const windows = (chatWindowManager as any).windows;
      const ids = Array.from(windows.keys());
      const window1Id = ids[0];

      chatWindowManager.focusWindow(window1Id);

      expect(chatWindowManager.getActiveChat()).to.equal(bridge1);
    });

    it("should handle focusing non-existent window", () => {
      expect(() => chatWindowManager.focusWindow("non-existent")).to.not.throw();
    });

    it("should handle focusing window without native window", async () => {
      await chatWindowManager.openChat();
      const windows = (chatWindowManager as any).windows;
      const windowId = windows.keys().next().value;

      // The ManagedChatWindow already has nativeWindow set by openIndependentWindow
      // Setting it to null simulates a closed/destroyed native window
      const managedWin = windows.get(windowId);
      managedWin.nativeWindow = null;

      expect(() => chatWindowManager.focusWindow(windowId)).to.not.throw();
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
      const windows = (chatWindowManager as any).windows;
      expect(windows.size).to.equal(3);

      const ids = Array.from(windows.keys());
      expect(ids[0]).to.not.equal(ids[1]);
      expect(ids[1]).to.not.equal(ids[2]);
      expect(ids[0]).to.not.equal(ids[2]);
    });

    it("should track all open windows", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const windows = (chatWindowManager as any).windows;

      expect(windows.size).to.equal(3);
    });

    it("should maintain separate sessions per window", async () => {
      await chatWindowManager.openChat();
      await chatWindowManager.openChat();

      const windows = (chatWindowManager as any).windows;
      const sessions = Array.from(windows.values()).map((w: any) => w.sessionId);
      expect(sessions[0]).to.not.equal(sessions[1]);
    });
  });

  describe("Window Options", () => {
    beforeEach(async () => {
      await chatWindowManager.initialize();
      (chatWindowManager as any).fallbackMode = true;
    });

    it("should handle combined options", async () => {
      const options: ChatWindowOptions = {
        soulId: "academic",
        sessionId: "test-session",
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
