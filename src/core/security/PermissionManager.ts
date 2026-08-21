/**
 * Permission manager for code execution.
 *
 * Security model:
 * 1. Settings whitelist (persistent, editable in preferences)
 * 2. Runtime confirmation dialog (3 options: block / allow once / allow for session)
 * 3. Session-level cache (cleared on new conversation)
 */

import { getPref, setPref } from "../../utils/prefs";
import { truncate } from "../../utils/truncate";

// ── Types ────────────────────────────────────────────────

export type PermissionDecision = "block" | "allow_once" | "allow_session";

export interface WhitelistEntry {
  pattern: string; // e.g. "python:*", "powershell:Get-*"
}

// ── PermissionManager ────────────────────────────────────

export class PermissionManager {
  private static instance: PermissionManager;
  /** Session-scoped permission cache: sessionId → set of allowed patterns */
  private sessionAllowCacheBySession: Map<string, Set<string>> = new Map();
  /** The active session ID for cache scoping */
  private activeSessionId: string = "";
  /**
   * Agent-specific permission overrides, stored as a stack so parent and child
   * agent executions (sub-agents) don't clobber each other. Each setAgentPermissions
   * call pushes a layer; clearAgentPermissions pops it, restoring the previous layer.
   * This is necessary because AgentEngine (parent) and AgentOrchestrator (sub-agent)
   * share the same PermissionManager singleton.
   */
  private agentPermissionStack: Array<{
    autoApprove: Set<string> | null;
    alwaysConfirm: Set<string> | null;
  }> = [];

  /** Read-only tool patterns that are safe to auto-approve. */
  private static readonly AUTO_APPROVE_PATTERNS: RegExp[] = [
    /^get-(item|collection|tag|annotation|all-tags|item-count|user-memory|recent-summaries|pdf-text)$/,
    /^search-(papers|online-papers|user-memory)$/,
    /^list-(collections|items|sessions)$/,
    /^extract-(user-profile)$/,
    /^qa-cross-papers$/,
    /^cluster-annotations$/,
    /^remember-fact$/,
    /^record-profile-dimension$/,
    /^get-recent-summaries$/,
    /^get-user-memory$/,
    /^search-user-memory$/,
  ];

  /** High-risk patterns that always require confirmation. */
  private static readonly ALWAYS_CONFIRM_PATTERNS: RegExp[] = [
    /^delete-(item|collection|annotation|note|message)$/,
    /^move-(item|collection)$/,
    /^remove-(user-fact|user-rule)$/,
    /^forget-fact$/,
    /^delete-rule$/,
    /^clear-(session|all|soul|user-profile)$/,
    // C-1: datasource bulk-clear operations are destructive table wipes —
    // they must always confirm even if the user allowed another datasource
    // write this session (per-tool cache would otherwise silence them).
    /^(jcr|cass|warning)-clear$/,
    /^bealls-(journals|publishers|metrics)-clear$/,
    /^bealls-clear-all$/,
    /^brain-forget-concept$/,
    /^reset-data$/,
  ];

  /**
   * Action-aware always-confirm for MERGED action-dispatch tools. The tool id
   * alone no longer tells whether a call is destructive: only specific actions
   * are (e.g. manage-duplicates find is read-only, merge is irreversible).
   * Replaces the former /^merge-duplicate/ and /^merge-tags$/ patterns, which
   * would otherwise either over-confirm reads or under-confirm writes of the
   * merged tools. Predicates receive the parsed tool-call arguments.
   */
  private static readonly ALWAYS_CONFIRM_ACTIONS: Record<
    string,
    (args: any) => boolean
  > = {
    // Batch-1 hole fix: emptying the trash is irreversible and must always confirm
    "trash": (a) => a?.action === "empty",
    "manage-tags": (a) =>
      a?.action === "merge" || a?.action === "rename" || a?.action === "delete",
    "manage-duplicates": (a) => !!a?.action && a.action !== "find",
    // convert moves files on disk; deduplicate trashes PDFs when executed
    "manage-attachments": (a) =>
      a?.action === "convert" || (a?.action === "deduplicate" && a?.dryRun === false),
  };

  /** Evaluate ALWAYS_CONFIRM_ACTIONS for a tool call. Never throws. */
  private static isAlwaysConfirmAction(skillId: string, argsJson: string): boolean {
    const predicate = PermissionManager.ALWAYS_CONFIRM_ACTIONS[skillId];
    if (!predicate) return false;
    try {
      return predicate(typeof argsJson === "string" ? JSON.parse(argsJson) : argsJson);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
      // Malformed args → be safe and confirm
      return true;
    }
  }

  static getInstance(): PermissionManager {
    if (!PermissionManager.instance) {
      PermissionManager.instance = new PermissionManager();
    }
    return PermissionManager.instance;
  }

  /**
   * Check whether a code execution is permitted.
   * Returns { allowed, decision }.
   */
  async checkPermission(
    language: string,
    command: string,
    displayCommand: string,
  ): Promise<{ allowed: boolean; decision: PermissionDecision }> {
    // 1. Whitelist check
    if (this.isWhitelisted(language, command)) {
      return { allowed: true, decision: "allow_once" };
    }

    // 2. Session cache check
    if (this.isSessionAllowed(language, command)) {
      return { allowed: true, decision: "allow_session" };
    }

    // 3. Show confirmation dialog
    const decision = this.showConfirmDialog(language, displayCommand);

    if (decision === "allow_session") {
      // Cache the pattern for this session
      this.getSessionCache().add(`${language}:*`);
    }

    return { allowed: decision !== "block", decision };
  }

  /** Check against persistent whitelist from preferences */
  isWhitelisted(language: string, command: string): boolean {
    const rules = this.getWhitelist();
    for (const entry of rules) {
      const pattern = entry.pattern;
      if (this.matchRule(pattern, language, command)) {
        return true;
      }
    }
    return false;
  }

  /** Check against session-allowed patterns */
  isSessionAllowed(language: string, command: string): boolean {
    const cache = this.getSessionCache();
    for (const cached of cache) {
      if (this.matchRule(cached, language, command)) {
        return true;
      }
    }
    return false;
  }

  /** Get (or create) the cache set for the active session. */
  private getSessionCache(): Set<string> {
    if (!this.activeSessionId) return new Set();
    let cache = this.sessionAllowCacheBySession.get(this.activeSessionId);
    if (!cache) {
      cache = new Set();
      this.sessionAllowCacheBySession.set(this.activeSessionId, cache);
    }
    return cache;
  }

  /** Set the active session for per-session cache scoping. */
  setActiveSession(sessionId: string): void {
    this.activeSessionId = sessionId;
  }

  /** Clear session-level cache. If sessionId provided, only clear that session. */
  clearSessionCache(sessionId?: string): void {
    if (sessionId) {
      this.sessionAllowCacheBySession.delete(sessionId);
    } else {
      this.sessionAllowCacheBySession.clear();
    }
  }

  // ── Tool-call approval ──────────────────────────────

  /** Skills that have their own permission flow and should not trigger tool approval */
  static readonly TOOL_APPROVAL_EXCLUDED = new Set<string>([
    // Sub-agent dispatch: the agent tool itself is a routing decision, not a
    // destructive op — per-call approval would block every delegation. The
    // sub-agent's own tool calls still go through normal approval.
    "agent",
  ]);

  /**
   * Check whether an agent tool-call (write operation) is approved by the user.
   * Used by AgentEngine before executing write skills.
   *
   * Flow:
   * 0. Bypass mode (user-configured global override)
   * 1. ALWAYS_CONFIRM enforcement (global + agent) — bypasses session cache
   * 2. Session cache (exact match)
   * 3. Code execution whitelist
   * 4. Global AUTO_APPROVE_PATTERNS
   * 5. Agent-specific autoApprove
   * 6. UI confirmation dialog
   *
   * @param uiCallback Optional in-chat UI callback for visual approval card.
   *                   When provided, renders an approval card in the chat window
   *                   instead of a native dialog. Falls back to native dialog if
   *                   the callback is not provided (e.g., AutoAnalyzer).
   */
  async checkToolApproval(
    skillId: string,
    argsJson: string,
    uiCallback?: (
      skillId: string,
      argsSummary: string,
    ) => Promise<PermissionDecision>,
  ): Promise<boolean> {
    // 0. Bypass mode — user-configured, skips all subsequent checks.
    // Semantics is driven by security.bypassModeKind:
    //   - "all":       bypass every tool (whitelist is irrelevant, kept empty)
    //   - "whitelist": bypass only tools listed in security.bypassWhitelist
    // An empty whitelist under "whitelist" mode means NOTHING is bypassed
    // (it must NOT silently upgrade to "bypass all" — that would be a security drift).
    if (getPref("security.bypassMode") === true) {
      const kind =
        getPref("security.bypassModeKind") === "all" ? "all" : "whitelist";
      if (kind === "all") {
        Zotero.debug(
          `[Leadero Security] bypass active (mode=all) for tool: ${skillId}`,
        );
        return true;
      }
      const whitelistRaw = getPref("security.bypassWhitelist") ?? "[]";
      let parsed: string[] | undefined;
      try {
        parsed = JSON.parse(whitelistRaw);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
        // Corrupted whitelist — skip bypass, continue to normal decision chain
      }
      if (parsed?.includes(skillId)) {
        Zotero.debug(
          `[Leadero Security] bypass active (mode=whitelist) for tool: ${skillId}`,
        );
        return true;
      }
      // bypass ON but kind=whitelist and tool not listed → fall through to normal decision chain
    }

    const cacheKey = `tool:${skillId}`;

    // 1. ALWAYS_CONFIRM enforcement — these bypass session cache
    const isAlwaysConfirm =
      PermissionManager.ALWAYS_CONFIRM_PATTERNS.some((re) =>
        re.test(skillId),
      ) ||
      PermissionManager.isAlwaysConfirmAction(skillId, argsJson) ||
      this.agentAlwaysConfirm?.has(skillId) === true;

    // 2. Session cache (exact match) — skip if always-confirm
    if (!isAlwaysConfirm && this.getSessionCache().has(cacheKey)) {
      return true;
    }

    // 3. Code execution whitelist check (persistent rules from preferences)
    if (skillId === "execute-code") {
      try {
        const args = JSON.parse(argsJson);
        if (this.isWhitelisted(args.language || "", args.code || "")) {
          return true;
        }
        if (this.isSessionAllowed(args.language || "", args.code || "")) {
          return true;
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
        // args parse failed, proceed to UI confirmation
      }
    }

    // 4. Global rule-based auto-approve for read operations
    const autoApprove = getPref("security.autoApproveReadOps") !== false;
    if (autoApprove !== false) {
      const isAutoApproved = PermissionManager.AUTO_APPROVE_PATTERNS.some(
        (re) => re.test(skillId),
      );
      if (isAutoApproved) {
        return true;
      }
    }

    // 5. Agent-specific auto-approve (from AgentConfig.permissions.autoApprove)
    if (this.agentAutoApprove?.has(skillId)) {
      return true;
    }

    // 6. Show confirmation — use in-chat UI or native dialog
    let decision: PermissionDecision;
    if (uiCallback) {
      decision = await uiCallback(
        skillId,
        this.summarizeArgs(skillId, argsJson),
      );
    } else {
      decision = this.showToolApprovalDialog(skillId, argsJson);
    }

    if (decision === "allow_session") {
      this.getSessionCache().add(cacheKey);
      // For execute-code, also cache by language pattern so all code of that language is allowed
      if (skillId === "execute-code") {
        try {
          const args = JSON.parse(argsJson);
          this.getSessionCache().add(`${args.language}:*`);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
          /* ignore */
        }
      }
    }

    return decision !== "block";
  }

  /** Set agent-specific permission overrides for the current execution.
   *  Pushes onto a stack so nested executions (parent → sub-agent) each have
   *  their own layer. clearAgentPermissions pops the top, restoring the parent's. */
  setAgentPermissions(autoApprove?: string[], alwaysConfirm?: string[]): void {
    this.agentPermissionStack.push({
      autoApprove: autoApprove?.length ? new Set(autoApprove) : null,
      alwaysConfirm: alwaysConfirm?.length ? new Set(alwaysConfirm) : null,
    });
  }

  /** Pop the top agent permission layer, restoring the parent execution's
   *  permissions. Safe to call when the stack is empty (no-op). */
  clearAgentPermissions(): void {
    this.agentPermissionStack.pop();
  }

  /** The current (top-of-stack) agent auto-approve set, or null if stack is empty. */
  private get agentAutoApprove(): Set<string> | null {
    return this.agentPermissionStack.length > 0
      ? this.agentPermissionStack[this.agentPermissionStack.length - 1]
          .autoApprove
      : null;
  }

  /** The current (top-of-stack) agent always-confirm set, or null if stack is empty. */
  private get agentAlwaysConfirm(): Set<string> | null {
    return this.agentPermissionStack.length > 0
      ? this.agentPermissionStack[this.agentPermissionStack.length - 1]
          .alwaysConfirm
      : null;
  }

  /** Whether a skill should be excluded from tool approval (has its own permission flow) */
  static isToolApprovalExcluded(skillId: string): boolean {
    return PermissionManager.TOOL_APPROVAL_EXCLUDED.has(skillId);
  }

  /**
   * Human-readable descriptions for write skills.
   */
  private static readonly TOOL_DESCRIPTIONS: Record<string, string> = {
    "write-note": "Write / edit a note",
    "trash": "Delete / restore / empty trash",
    "modify-items": "Batch-modify items (fields / tags / collections / reading status)",
    "manage-tags": "Merge / rename / delete tags",
    "manage-duplicates": "Merge duplicate items",
    "manage-collections": "Create / rename / move collections",
    "export-notes": "Export notes",
    "create-item": "Create / import items",
    "download-and-attach-pdf": "Find and attach a PDF",
    "manage-attachments": "Rename / relink / convert / deduplicate attachments",
    "synthesize-notes": "Synthesize multiple notes",
    "manage-feeds": "Subscribe / update / delete RSS feeds",
    "manage-saved-searches": "Create / rename / delete saved searches",
    "relate-items": "Link / unlink related items",
    "task-create": "Create a task",
    "task-update": "Update a task",
    "task-delete": "Delete a task",
    "execute-code": "Execute code",
  };

  /**
   * Build a human-readable summary of the tool arguments.
   */
  private summarizeArgs(skillId: string, argsJson: string): string {
    try {
      const args = JSON.parse(argsJson);
      const parts: string[] = [];

      // Extract item IDs / item counts for display
      if (args.itemId) parts.push(`Item: ${args.itemId}`);
      if (args.itemIds && Array.isArray(args.itemIds)) {
        parts.push(`${args.itemIds.length} item(s)`);
      }
      // Action-dispatch tools (trash / manage-collections / manage-feeds):
      // the action decides what happens, so surface it first.
      if (args.action) parts.push(`Action: ${args.action}`);
      if (args.ids && Array.isArray(args.ids)) {
        parts.push(`${args.ids.length} object(s): ${args.ids.slice(0, 10).join(", ")}${args.ids.length > 10 ? "…" : ""}`);
      }
      if (args.noteId) parts.push(`Note: ${args.noteId}`);
      if (args.collectionId) parts.push(`Collection: ${args.collectionId}`);
      if (args.collectionName)
        parts.push(`Collection: "${args.collectionName}"`);
      if (args.feedKey) parts.push(`Feed: ${args.feedKey}`);
      if (args.tag) parts.push(`Tag: ${args.tag}`);
      if (args.tags && Array.isArray(args.tags)) {
        parts.push(`Tags: ${args.tags.join(", ")}`);
      }
      if (args.field) parts.push(`Field: ${args.field}`);
      if (args.value !== undefined)
        parts.push(`Value: "${String(args.value).slice(0, 80)}"`);
      if (args.url) parts.push(`URL: ${args.url}`);
      if (args.query) parts.push(`Query: "${String(args.query).slice(0, 80)}"`);
      if (args.name) parts.push(`Name: "${String(args.name).slice(0, 80)}"`);
      if (args.heading)
        parts.push(`Heading: "${String(args.heading).slice(0, 80)}"`);

      // Content / text fields — the most important thing for write approvals.
      // Users need to see WHAT will be written/annotated/replaced, not just
      // which item it targets.
      const stripHtml = (s: string) => s.replace(/<[^>]+>/g, "").trim();
      const trunc = (s: string, max = 200) =>
        s.length > max ? s.slice(0, max) + "…" : s;

      if (args.content && typeof args.content === "string") {
        parts.push(`Content:\n${trunc(stripHtml(args.content))}`);
      }
      if (
        args.text &&
        typeof args.text === "string" &&
        args.text !== args.content
      ) {
        parts.push(`Text: "${trunc(stripHtml(args.text), 150)}"`);
      }
      // replace-in-note / batch-replace-field: show before → after
      if (args.search && typeof args.search === "string") {
        parts.push(`Find: "${trunc(stripHtml(args.search), 100)}"`);
      }
      if (args.replace && typeof args.replace === "string") {
        parts.push(`Replace with: "${trunc(stripHtml(args.replace), 100)}"`);
      }
      if (args.comment && typeof args.comment === "string") {
        parts.push(`Comment: "${trunc(stripHtml(args.comment), 150)}"`);
      }

      if (skillId === "execute-code") {
        if (args.language) parts.push(`Language: ${args.language}`);
        if (args.code) {
          // Show more of the payload (up to 500 chars) and preserve newlines
          // so users can meaningfully review multi-line scripts before approval.
          const codeText = String(args.code).trim();
          const truncated = truncate(codeText, 500, {
            suffix: "\n... [truncated]",
          });
          parts.push(`Code:\n${truncated}`);
        }
      }

      // H-8: file reads — the path IS the security-relevant bit; without it
      // the approval card is a blind box.
      if (skillId === "read-file" || skillId === "parse-csv" || skillId === "parse-json") {
        if (args.path) parts.push(`Path: ${args.path}`);
      }
      // C-1: datasource filters — show the structured filter so the user
      // can see the blast radius of a clear/export.
      if (
        Array.isArray(args.filters) &&
        args.filters.length > 0
      ) {
        const desc = args.filters
          .slice(0, 5)
          .map((f: any) => `${f.field} ${f.op} ${JSON.stringify(f.value)}`)
          .join(
            args.filterLogic === "or" ? " OR " : " AND ",
          );
        parts.push(`Filters: ${desc}${args.filters.length > 5 ? " …" : ""}`);
      }

      return parts.length > 0 ? parts.join("\n") : argsJson.slice(0, 200);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
      return argsJson.slice(0, 200);
    }
  }

  /**
   * Show a native confirmation dialog for tool-call approval.
   */
  private showToolApprovalDialog(
    skillId: string,
    argsJson: string,
  ): PermissionDecision {
    const Ci = Components.interfaces as any;
    const Services = (globalThis as any).Services as any;

    const flags =
      Ci.nsIPrompt.BUTTON_POS_0 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING +
      Ci.nsIPrompt.BUTTON_POS_1 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING +
      Ci.nsIPrompt.BUTTON_POS_2 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING;

    const description = PermissionManager.TOOL_DESCRIPTIONS[skillId] || skillId;
    const argsSummary = this.summarizeArgs(skillId, argsJson);

    // Security warning for code execution — surfaces the elevated-risk nature
    // of the operation so users make an informed decision.
    const securityWarning =
      skillId === "execute-code"
        ? `\n\n⚠ WARNING: This code will run with your operating system permissions. ` +
          `It can access, modify, or delete your files. Only approve if you understand ` +
          `what the code does and trust the agent.\n`
        : "";

    const message =
      `The AI agent wants to perform a write operation:\n\n` +
      `${description}\n\n` +
      `Details:\n${argsSummary}${securityWarning}\n\n` +
      `Block = deny this operation (the agent will be notified and can try an alternative)\n` +
      `Allow Once = run this one time\n` +
      `Allow for Session = allow "${skillId}" for the rest of this conversation`;

    const result = Services.prompt.confirmEx(
      null,
      `Leadero — Tool Approval (${skillId})`,
      message,
      flags,
      "Block",
      "Allow Once",
      "Allow for Session",
      null,
      {},
    );

    const decisions: PermissionDecision[] = [
      "block",
      "allow_once",
      "allow_session",
    ];
    return decisions[result] || "block";
  }

  // ── Whitelist CRUD ────────────────────────────────────

  getWhitelist(): WhitelistEntry[] {
    try {
      const raw = (getPref("security.codeExec.whitelist") as string) || "[]";
      return JSON.parse(raw);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\security\PermissionManager: " + e);
      return [];
    }
  }

  setWhitelist(rules: WhitelistEntry[]): void {
    setPref("security.codeExec.whitelist", JSON.stringify(rules));
  }

  addWhitelistPattern(pattern: string): void {
    const rules = this.getWhitelist();
    if (!rules.some((r) => r.pattern === pattern)) {
      rules.push({ pattern });
      this.setWhitelist(rules);
    }
  }

  removeWhitelistPattern(pattern: string): void {
    const rules = this.getWhitelist().filter((r) => r.pattern !== pattern);
    this.setWhitelist(rules);
  }

  // ── Pattern matching ──────────────────────────────────

  /**
   * Match a rule against a language + command.
   * Rule format: "{language}:{glob-pattern}"
   * Examples: "python:*", "powershell:Get-*", "node:test_*"
   */
  private matchRule(rule: string, language: string, command: string): boolean {
    const colonIdx = rule.indexOf(":");
    if (colonIdx === -1) return false;

    const ruleLang = rule.substring(0, colonIdx);
    const rulePattern = rule.substring(colonIdx + 1);

    if (ruleLang !== language) return false;

    // M-34: EVERY non-empty line must match the rule. Matching only the first
    // line let a payload like "Get-Date\nRemove-Item -Recurse C:\Users" pass
    // a "Get-*" read-only whitelist — the continuation lines ran unreviewed.
    const lines = command
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length === 0) return false;
    return lines.every((line) => this.matchGlob(rulePattern, line));
  }

  /**
   * Simple glob matching supporting only trailing wildcard (*).
   * "Get-*" matches "Get-Process", "Get-ChildItem"
   * "*" matches everything
   * "test_*" matches "test_run", "test_data"
   */
  private matchGlob(pattern: string, value: string): boolean {
    if (pattern === "*") return true;

    if (pattern.endsWith("*")) {
      const prefix = pattern.slice(0, -1);
      return value.startsWith(prefix);
    }

    return pattern === value;
  }

  // ── Confirmation dialog ───────────────────────────────

  /**
   * Show a native confirmation dialog using Services.prompt.confirmEx().
   * Returns the user's decision.
   */
  private showConfirmDialog(
    language: string,
    displayCommand: string,
  ): PermissionDecision {
    const Ci = Components.interfaces as any;
    const Services = (globalThis as any).Services as any;

    // Build button flags: 3 custom string buttons
    const flags =
      Ci.nsIPrompt.BUTTON_POS_0 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING +
      Ci.nsIPrompt.BUTTON_POS_1 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING +
      Ci.nsIPrompt.BUTTON_POS_2 * Ci.nsIPrompt.BUTTON_TITLE_IS_STRING;

    // Truncate display command for readability
    const truncated = truncate(displayCommand, 500, { suffix: "\n..." });

    const message =
      `Allow execution of the following ${language} code?\n\n` +
      `${truncated}\n\n` +
      `⚠ WARNING: This code will run with your operating system permissions. ` +
      `It can access, modify, or delete your files. Only approve if you understand ` +
      `what the code does and trust the source.\n\n` +
      `Block = permanently deny this execution\n` +
      `Allow Once = run this one time\n` +
      `Allow for Session = allow all ${language} in this conversation`;

    const result = Services.prompt.confirmEx(
      null,
      `Leadero — Code Execution (${language})`,
      message,
      flags,
      "Block",
      "Allow Once",
      "Allow for Session",
      null, // no checkbox
      {},
    );

    // result: 0 = Block, 1 = Allow Once, 2 = Allow for Session
    const decisions: PermissionDecision[] = [
      "block",
      "allow_once",
      "allow_session",
    ];
    return decisions[result] || "block";
  }
}

export default PermissionManager.getInstance();
