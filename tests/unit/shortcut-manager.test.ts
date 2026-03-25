/**
 * Unit tests for ShortcutManager
 */

import { expect } from "chai";
import shortcutManager, {
  defaultShortcuts,
  registerDefaultShortcuts,
  type ShortcutConfig,
  type ShortcutContext,
} from "../../src/ui/shortcuts/ShortcutManager";

describe("ShortcutManager", () => {
  describe("Initialization", () => {
    it("should initialize without errors", () => {
      expect(() => shortcutManager.initialize()).to.not.throw();
    });

    it("should be idempotent", () => {
      shortcutManager.initialize();
      shortcutManager.initialize();
      shortcutManager.initialize();
      // Should not throw
    });
  });

  describe("Shortcut Registration", () => {
    beforeEach(() => {
      // Clean up any existing shortcuts
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should register a new shortcut", () => {
      const config: ShortcutConfig = {
        id: "test.shortcut",
        name: "Test Shortcut",
        description: "A test shortcut",
        defaultKey: "control,shift,t",
        action: () => console.log("Test action"),
        customizable: true,
        category: "Test",
      };

      shortcutManager.register(config);

      const shortcut = shortcutManager.getShortcut("test.shortcut");
      expect(shortcut).to.exist;
      expect(shortcut?.id).to.equal("test.shortcut");
    });

    it("should register multiple shortcuts", () => {
      const configs: ShortcutConfig[] = [
        {
          id: "test.1",
          name: "Test 1",
          description: "First test",
          defaultKey: "control,1",
          action: () => {},
        },
        {
          id: "test.2",
          name: "Test 2",
          description: "Second test",
          defaultKey: "control,2",
          action: () => {},
        },
        {
          id: "test.3",
          name: "Test 3",
          description: "Third test",
          defaultKey: "control,3",
          action: () => {},
        },
      ];

      for (const config of configs) {
        shortcutManager.register(config);
      }

      const all = shortcutManager.getAllShortcuts();
      expect(all).to.have.lengthOf(3);
    });

    it("should unregister a shortcut", () => {
      const config: ShortcutConfig = {
        id: "test.temp",
        name: "Temp",
        description: "Temporary",
        defaultKey: "control,t",
        action: () => {},
      };

      shortcutManager.register(config);
      expect(shortcutManager.getShortcut("test.temp")).to.exist;

      shortcutManager.unregister("test.temp");
      expect(shortcutManager.getShortcut("test.temp")).to.not.exist;
    });
  });

  describe("Default Shortcuts", () => {
    beforeEach(() => {
      shortcutManager.initialize();
    });

    it("should have all default shortcuts registered", () => {
      registerDefaultShortcuts();

      const all = shortcutManager.getAllShortcuts();
      expect(all.length).to.be.at.least(9); // Minimum 9 default shortcuts
    });

    it("should have chat.open shortcut", () => {
      registerDefaultShortcuts();

      const openChat = shortcutManager.getShortcut("chat.open");
      expect(openChat).to.exist;
      expect(openChat?.name).to.equal("Open Chat Window");
      expect(openChat?.defaultKey).to.equal("control,shift,c");
      expect(openChat?.context).to.equal("global");
    });

    it("should have chat.newSession shortcut", () => {
      registerDefaultShortcuts();

      const newSession = shortcutManager.getShortcut("chat.newSession");
      expect(newSession).to.exist;
      expect(newSession?.context).to.equal("chat");
    });

    it("should have chat.clear shortcut", () => {
      registerDefaultShortcuts();

      const clear = shortcutManager.getShortcut("chat.clear");
      expect(clear).to.exist;
      expect(clear?.defaultKey).to.equal("control,l");
    });

    it("should have chat.toggleSidebar shortcut", () => {
      registerDefaultShortcuts();

      const toggle = shortcutManager.getShortcut("chat.toggleSidebar");
      expect(toggle).to.exist;
      expect(toggle?.defaultKey).to.equal("control,b");
    });

    it("should have app.showHelp shortcut", () => {
      registerDefaultShortcuts();

      const help = shortcutManager.getShortcut("app.showHelp");
      expect(help).to.exist;
      expect(help?.defaultKey).to.equal("control,shift,/");
      expect(help?.customizable).to.be.false; // Help shortcut is not customizable
    });
  });

  describe("Shortcut Triggering", () => {
    beforeEach(() => {
      shortcutManager.initialize();
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should trigger a synchronous action", async () => {
      let called = false;
      const config: ShortcutConfig = {
        id: "test.sync",
        name: "Sync Test",
        description: "Test sync action",
        defaultKey: "control,s",
        action: () => {
          called = true;
        },
      };

      shortcutManager.register(config);
      await shortcutManager.trigger("test.sync");

      expect(called).to.be.true;
    });

    it("should trigger an async action", async () => {
      let result = "";
      const config: ShortcutConfig = {
        id: "test.async",
        name: "Async Test",
        description: "Test async action",
        defaultKey: "control,a",
        action: async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          result = "async-done";
        },
      };

      shortcutManager.register(config);
      await shortcutManager.trigger("test.async");

      expect(result).to.equal("async-done");
    });

    it("should handle action errors gracefully", async () => {
      const config: ShortcutConfig = {
        id: "test.error",
        name: "Error Test",
        description: "Test error handling",
        defaultKey: "control,e",
        action: () => {
          throw new Error("Test error");
        },
      };

      shortcutManager.register(config);
      // Should not throw - errors are caught internally
      await shortcutManager.trigger("test.error");
      // If we get here without throwing, the test passes
      expect(true).to.be.true;
    });

    it("should do nothing for non-existent shortcut", async () => {
      // Should not throw for non-existent shortcut
      await shortcutManager.trigger("nonexistent");
      // If we get here without throwing, the test passes
      expect(true).to.be.true;
    });

    it("should not trigger disabled shortcuts", async () => {
      let called = false;
      const config: ShortcutConfig = {
        id: "test.disabled",
        name: "Disabled Test",
        description: "Test disabled shortcut",
        defaultKey: "control,d",
        action: () => {
          called = true;
        },
      };

      shortcutManager.register(config);
      shortcutManager.setEnabled("test.disabled", false);
      await shortcutManager.trigger("test.disabled");

      expect(called).to.be.false;
    });
  });

  describe("Key Management", () => {
    beforeEach(() => {
      shortcutManager.initialize();
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should update shortcut key", () => {
      const config: ShortcutConfig = {
        id: "test.update",
        name: "Update Test",
        description: "Test key update",
        defaultKey: "control,u",
        customizable: true,
        action: () => {},
      };

      shortcutManager.register(config);
      const success = shortcutManager.updateKey("test.update", "alt,shift,u");

      expect(success).to.be.true;

      const shortcut = shortcutManager.getShortcut("test.update");
      expect(shortcut?.currentKey).to.equal("alt,shift,u");
    });

    it("should not update key for non-customizable shortcut", () => {
      const config: ShortcutConfig = {
        id: "test.fixed",
        name: "Fixed Test",
        description: "Test fixed shortcut",
        defaultKey: "control,f",
        customizable: false,
        action: () => {},
      };

      shortcutManager.register(config);
      const success = shortcutManager.updateKey("test.fixed", "alt,f");

      expect(success).to.be.false;

      const shortcut = shortcutManager.getShortcut("test.fixed");
      expect(shortcut?.currentKey).to.equal("control,f");
    });

    it("should fail to update non-existent shortcut", () => {
      const success = shortcutManager.updateKey("nonexistent", "alt,x");
      expect(success).to.be.false;
    });

    it("should reset shortcut to default key", () => {
      const config: ShortcutConfig = {
        id: "test.reset",
        name: "Reset Test",
        description: "Test key reset",
        defaultKey: "control,r",
        customizable: true,
        action: () => {},
      };

      shortcutManager.register(config);
      shortcutManager.updateKey("test.reset", "alt,r");
      shortcutManager.resetToDefault("test.reset");

      const shortcut = shortcutManager.getShortcut("test.reset");
      expect(shortcut?.currentKey).to.equal("control,r");
    });

    it("should reset all shortcuts to defaults", () => {
      const configs: ShortcutConfig[] = [
        {
          id: "test.reset1",
          name: "Reset 1",
          defaultKey: "control,1",
          customizable: true,
          action: () => {},
        },
        {
          id: "test.reset2",
          name: "Reset 2",
          defaultKey: "control,2",
          customizable: true,
          action: () => {},
        },
      ];

      for (const config of configs) {
        shortcutManager.register(config);
      }

      shortcutManager.updateKey("test.reset1", "alt,1");
      shortcutManager.updateKey("test.reset2", "alt,2");

      shortcutManager.resetAllToDefaults();

      expect(shortcutManager.getShortcut("test.reset1")?.currentKey).to.equal(
        "control,1"
      );
      expect(shortcutManager.getShortcut("test.reset2")?.currentKey).to.equal(
        "control,2"
      );
    });
  });

  describe("Context Filtering", () => {
    beforeEach(() => {
      shortcutManager.initialize();
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should get shortcuts by context", () => {
      const configs: ShortcutConfig[] = [
        {
          id: "test.global",
          name: "Global",
          description: "Global shortcut",
          defaultKey: "control,g",
          context: "global",
          action: () => {},
        },
        {
          id: "test.chat",
          name: "Chat",
          description: "Chat shortcut",
          defaultKey: "control,c",
          context: "chat",
          action: () => {},
        },
        {
          id: "test.reader",
          name: "Reader",
          description: "Reader shortcut",
          defaultKey: "control,r",
          context: "reader",
          action: () => {},
        },
        {
          id: "test.library",
          name: "Library",
          description: "Library shortcut",
          defaultKey: "control,l",
          context: "library",
          action: () => {},
        },
      ];

      for (const config of configs) {
        shortcutManager.register(config);
      }

      const chatShortcuts = shortcutManager.getShortcutsByContext("chat");
      expect(chatShortcuts).to.have.lengthOf(2); // chat + global (undefined context treated as global)
      expect(chatShortcuts.some((s) => s.id === "test.chat")).to.be.true;

      const readerShortcuts = shortcutManager.getShortcutsByContext("reader");
      expect(readerShortcuts.some((s) => s.id === "test.reader")).to.be.true;
    });

    it("should include global shortcuts in all contexts", () => {
      const configs: ShortcutConfig[] = [
        {
          id: "test.global",
          name: "Global",
          description: "Global shortcut",
          defaultKey: "control,g",
          context: "global",
          action: () => {},
        },
        {
          id: "test.chat",
          name: "Chat",
          description: "Chat shortcut",
          defaultKey: "control,c",
          context: "chat",
          action: () => {},
        },
      ];

      for (const config of configs) {
        shortcutManager.register(config);
      }

      const chat = shortcutManager.getShortcutsByContext("chat");
      expect(chat.some((s) => s.id === "test.global")).to.be.true;
      expect(chat.some((s) => s.id === "test.chat")).to.be.true;
    });
  });

  describe("Enable/Disable", () => {
    beforeEach(() => {
      shortcutManager.initialize();
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should enable and disable shortcuts", () => {
      const config: ShortcutConfig = {
        id: "test.toggle",
        name: "Toggle Test",
        description: "Test enable/disable",
        defaultKey: "control,t",
        action: () => {},
      };

      shortcutManager.register(config);

      shortcutManager.setEnabled("test.toggle", false);
      expect(shortcutManager.getShortcut("test.toggle")?.enabled).to.be.false;

      shortcutManager.setEnabled("test.toggle", true);
      expect(shortcutManager.getShortcut("test.toggle")?.enabled).to.be.true;
    });

    it("should handle enabling non-existent shortcut", () => {
      expect(() =>
        shortcutManager.setEnabled("nonexistent", true)
      ).to.not.throw();
    });
  });

  describe("Category Grouping", () => {
    beforeEach(() => {
      shortcutManager.initialize();
      const all = shortcutManager.getAllShortcuts();
      for (const s of all) {
        shortcutManager.unregister(s.id);
      }
    });

    it("should group shortcuts by category", () => {
      const configs: ShortcutConfig[] = [
        {
          id: "cat.chat1",
          name: "Chat 1",
          description: "First chat",
          defaultKey: "control,1",
          category: "Chat",
          action: () => {},
        },
        {
          id: "cat.chat2",
          name: "Chat 2",
          description: "Second chat",
          defaultKey: "control,2",
          category: "Chat",
          action: () => {},
        },
        {
          id: "cat.soul1",
          name: "Soul 1",
          description: "First soul",
          defaultKey: "control,3",
          category: "Soul",
          action: () => {},
        },
        {
          id: "cat.other1",
          name: "Other 1",
          description: "First other",
          defaultKey: "control,4",
          action: () => {}, // No category = "Other"
        },
      ];

      for (const config of configs) {
        shortcutManager.register(config);
      }

      const all = shortcutManager.getAllShortcuts();
      const chat = all.filter((s) => s.category === "Chat");
      const soul = all.filter((s) => s.category === "Soul");
      const other = all.filter((s) => s.category === "Other");

      expect(chat).to.have.lengthOf(2);
      expect(soul).to.have.lengthOf(1);
      expect(other).to.have.lengthOf(1);
    });
  });

  describe("Destruction", () => {
    it("should destroy without errors", () => {
      shortcutManager.initialize();
      expect(() => shortcutManager.destroy()).to.not.throw();
    });

    it("should clear all shortcuts on destroy", () => {
      shortcutManager.initialize();
      registerDefaultShortcuts();

      shortcutManager.destroy();

      const all = shortcutManager.getAllShortcuts();
      expect(all).to.have.lengthOf(0);
    });
  });

  describe("Key Formatting", () => {
    it("should format keys correctly", () => {
      shortcutManager.initialize();
      registerDefaultShortcuts();

      const openChat = shortcutManager.getShortcut("chat.open");
      expect(openChat).to.exist;

      // The internal currentKey is "control,shift,c"
      // We can't directly test formatKey, but we can verify the shortcut is stored
      expect(openChat?.currentKey).to.equal("control,shift,c");
    });
  });
});
