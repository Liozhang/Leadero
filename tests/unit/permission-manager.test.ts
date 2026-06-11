/**
 * Unit tests for PermissionManager
 *
 * Covers: matchGlob, matchRule, whitelist CRUD, isWhitelisted,
 * session cache, setAgentPermissions, checkToolApproval flow.
 */

import { expect } from "chai";
import { PermissionManager } from "../../src/core/security/PermissionManager";

const WHITELIST_PREF = "extensions.zotero.leadero.security.codeExec.whitelist";
const AUTO_APPROVE_PREF = "extensions.zotero.leadero.security.autoApproveReadOps";

describe("PermissionManager", () => {
  let pm: PermissionManager;

  beforeEach(() => {
    pm = PermissionManager.getInstance();
    pm.clearSessionCache();
    pm.clearAgentPermissions();
    pm.setActiveSession('test-session');
    // Explicitly set to empty to prevent stale state from other test files
    (globalThis as any).Zotero.Prefs.set(WHITELIST_PREF, "[]");
    (globalThis as any).Zotero.Prefs.clear(AUTO_APPROVE_PREF);
  });

  // ── matchGlob ────────────────────────────────────────

  describe("matchGlob", () => {
    it("should match exact value", () => {
      expect((pm as any).matchGlob("exact-match", "exact-match")).to.be.true;
    });

    it("should not match different exact value", () => {
      expect((pm as any).matchGlob("exact-match", "other")).to.be.false;
    });

    it("should match trailing wildcard", () => {
      expect((pm as any).matchGlob("Get-*", "Get-Process")).to.be.true;
      expect((pm as any).matchGlob("Get-*", "Get-ChildItem")).to.be.true;
    });

    it("should not match partial prefix without wildcard", () => {
      expect((pm as any).matchGlob("Get-", "Get-Process")).to.be.false;
    });

    it("should match star against anything", () => {
      expect((pm as any).matchGlob("*", "anything")).to.be.true;
      expect((pm as any).matchGlob("*", "")).to.be.true;
    });
  });

  // ── matchRule ─────────────────────────────────────────

  describe("matchRule", () => {
    it("should parse language:pattern format", () => {
      expect((pm as any).matchRule("python:print*", "python", "print('hello')")).to.be.true;
    });

    it("should use first line of command for matching", () => {
      expect((pm as any).matchRule("powershell:Get-*", "powershell", "Get-Process\n$extra")).to.be.true;
    });

    it("should reject mismatched language (case-sensitive)", () => {
      expect((pm as any).matchRule("Python:*", "python", "print('hello')")).to.be.false;
    });

    it("should return false when no colon in rule", () => {
      expect((pm as any).matchRule("nocolon", "python", "code")).to.be.false;
    });
  });

  // ── Whitelist CRUD ───────────────────────────────────

  describe("whitelist CRUD", () => {
    it("should add a pattern", () => {
      pm.addWhitelistPattern("python:*");
      const rules = pm.getWhitelist();
      expect(rules).to.deep.equal([{ pattern: "python:*" }]);
    });

    it("should deduplicate patterns", () => {
      pm.addWhitelistPattern("python:*");
      pm.addWhitelistPattern("python:*");
      expect(pm.getWhitelist()).to.have.lengthOf(1);
    });

    it("should remove a pattern", () => {
      pm.addWhitelistPattern("python:*");
      pm.addWhitelistPattern("node:test_*");
      pm.removeWhitelistPattern("python:*");
      expect(pm.getWhitelist()).to.deep.equal([{ pattern: "node:test_*" }]);
    });

    it("should handle removing non-existent pattern gracefully", () => {
      pm.addWhitelistPattern("python:*");
      pm.removeWhitelistPattern("nonexistent");
      expect(pm.getWhitelist()).to.have.lengthOf(1);
    });
  });

  // ── isWhitelisted ─────────────────────────────────────

  describe("isWhitelisted", () => {
    it("should match against whitelist rules", () => {
      pm.addWhitelistPattern("python:import_*");
      expect(pm.isWhitelisted("python", "import_os")).to.be.true;
    });

    it("should return false when no rule matches", () => {
      pm.addWhitelistPattern("node:test_*");
      expect(pm.isWhitelisted("python", "import_os")).to.be.false;
    });

    it("should return false for empty whitelist", () => {
      expect(pm.isWhitelisted("python", "code")).to.be.false;
    });
  });

  // ── Session cache ────────────────────────────────────

  describe("session cache", () => {
    it("should allow session-cached entries", () => {
      (pm as any).getSessionCache().add("python:*");
      expect(pm.isSessionAllowed("python", "anything")).to.be.true;
    });

    it("should not match uncached entries", () => {
      expect(pm.isSessionAllowed("python", "anything")).to.be.false;
    });

    it("should clear session cache for specific session", () => {
      (pm as any).getSessionCache().add("python:*");
      pm.clearSessionCache('test-session');
      expect(pm.isSessionAllowed("python", "anything")).to.be.false;
    });

    it("should not clear other sessions when clearing specific session", () => {
      (pm as any).getSessionCache().add("python:*");
      // Switch to another session and add entry
      pm.setActiveSession('other-session');
      (pm as any).getSessionCache().add("node:*");
      // Clear test-session
      pm.clearSessionCache('test-session');
      // other-session should still have node:*
      pm.setActiveSession('other-session');
      expect(pm.isSessionAllowed("node", "anything")).to.be.true;
    });

    it("should clear all sessions when no sessionId provided", () => {
      pm.setActiveSession('test-session');
      (pm as any).getSessionCache().add("python:*");
      pm.setActiveSession('other-session');
      (pm as any).getSessionCache().add("node:*");
      pm.clearSessionCache();
      pm.setActiveSession('test-session');
      expect(pm.isSessionAllowed("python", "anything")).to.be.false;
      pm.setActiveSession('other-session');
      expect(pm.isSessionAllowed("node", "anything")).to.be.false;
    });
  });

  // ── Agent permissions ────────────────────────────────

  describe("agent permissions", () => {
    it("should set and use agent autoApprove", () => {
      pm.setAgentPermissions(["custom-tool"]);
      expect((pm as any).agentAutoApprove).to.be.instanceOf(Set);
      expect((pm as any).agentAutoApprove.has("custom-tool")).to.be.true;
    });

    it("should set null for empty array", () => {
      pm.setAgentPermissions([]);
      expect((pm as any).agentAutoApprove).to.be.null;
    });

    it("should clear agent permissions", () => {
      pm.setAgentPermissions(["custom-tool"], ["dangerous-tool"]);
      pm.clearAgentPermissions();
      expect((pm as any).agentAutoApprove).to.be.null;
      expect((pm as any).agentAlwaysConfirm).to.be.null;
    });
  });

  // ── checkToolApproval ───────────────────────────────

  describe("checkToolApproval", () => {
    it("should auto-approve read operations when pref is true", async () => {
      (globalThis as any).Zotero.Prefs.set(AUTO_APPROVE_PREF, true);
      const result = await pm.checkToolApproval("get-item", '{"itemId": 123}');
      expect(result).to.be.true;
    });

    it("should hit session cache for previously allowed tools", async () => {
      (pm as any).getSessionCache().add("tool:replace-note-content");
      const result = await pm.checkToolApproval("replace-note-content", '{"noteId": "n1"}');
      expect(result).to.be.true;
    });

    it("should skip session cache for always-confirm patterns", async () => {
      (pm as any).getSessionCache().add("tool:delete-item");
      const callback = async () => "block" as any;
      const result = await pm.checkToolApproval("delete-item", '{"itemId": 123}', callback);
      // Should reach step 6 (callback) instead of step 2 (cache), returning block
      expect(result).to.be.false;
    });

    it("should invoke uiCallback for write operations", async () => {
      (globalThis as any).Zotero.Prefs.set(AUTO_APPROVE_PREF, false);
      let callbackInvoked = false;
      const callback = async () => {
        callbackInvoked = true;
        return "allow_once" as any;
      };
      const result = await pm.checkToolApproval("replace-note-content", '{"noteId": "n1"}', callback);
      expect(callbackInvoked).to.be.true;
      expect(result).to.be.true;
    });

    it("should use agent autoApprove for custom skills", async () => {
      (globalThis as any).Zotero.Prefs.set(AUTO_APPROVE_PREF, false);
      pm.setAgentPermissions(["custom-write"]);
      const result = await pm.checkToolApproval("custom-write", '{"data": 1}');
      expect(result).to.be.true;
    });
  });
});
