/** Automated tool diagnostic handlers. */

// Tools to skip — categorized by reason.
// Only tools that can produce a meaningful result with safe/default args are tested.
const SKIP_TOOLS = new Set([
  // ── Write / destructive operations ──────────────────────────────
  "import-article", "delete-item", "delete-note", "download-and-attach-pdf",
  "generate-image", "rss-subscribe", "discover-rss-feeds",
  "create-note", "update-note", "download-pdf-from-url",
  "attach-web-snapshot", "create-collection", "delete-collection",
  "add-to-collection", "remove-from-collection", "move-to-collection",
  "modify-tags", "execute-code", "merge-duplicates", "merge-duplicate-sets",
  "export-docx", "append-to-note", "update-item-field",
  "task-create", "task-update", "task-delete",
  // Memory writes
  "record-profile-dimension", "remember-fact", "forget-fact",
  "save-rule", "delete-rule",
  // Skill writes
  "create-skill", "update-skill", "delete-skill",
  // Note writes (need real noteId)
  "replace-in-note", "insert-at-heading",
  // Annotation writes (need real annotationId/attachmentId)
  "create-annotation", "update-annotation", "delete-annotation",
  // Batch writes (need real itemIds, some rename/move files on disk)
  "batch-update-item-fields", "batch-replace-field", "batch-format-creators",
  "batch-normalize-metadata", "batch-rename-attachments", "batch-move-attachments",
  "batch-merge-duplicates",

  // ── Require real item IDs ───────────────────────────────────────
  "list-citing-papers", "recommend-papers", "score-paper",
  "suggest-tags", "summarize-paper", "extract-figures",
  "trace-citation-chain", "parse-pdf-to-markdown",
  "list-item-notes", "get-item-details",
  "extract-images", "extract-key-terms", "extract-references",
  "explain-text", "summarize-section", "format-citation",
  "check-retraction",
  "get-item", "get-annotations", "get-pdf-text",
  "extract-paper-images", "extract-paper-keywords", "extract-paper-references",
  "analyze-paper-figures", "draft-review", "find-research-gaps",
  "generate-hypotheses", "qa-cross-papers", "compare-papers",
  "synthesize-notes",
  // Annotation operations (need real item IDs)
  "sync-annotation-tags",
  "export-annotations-plain", "export-annotations-grouped",
  "export-annotations-structured", "export-annotated-images",
  // Export (need real itemIds)
  "generate-bibliography", "export-bibtex",
  // Read ops needing real IDs
  "get-note-sections",
  // Analysis needing paper context
  "build-relationship-graph", "qa-paper-fulltext",
  "recommend-journals", "analyze-journal-fit",
  "suggest-citations", "check-citations",
  "cluster-annotations",
  // Chat history needing sessionId
  "chat-get-session", "chat-get-messages",

  // ── Long-running / network intensive ────────────────────────────
  "scan-retractions", "visit-webpage",
  "search-online-papers", "search-web",

  // ── Require real identifier or external service ──────────────────
  "retractions-lookup", "rank-items-by-relevance",
  // Broken `this` binding
  "search-annotations",
  // Zotero runtime edge cases
  "analyze-domain-trends", "detect-external-annotations",
  // Task DB not initialized in diagnostic context
  "task-stats", "task-list", "task-get", "task-search",
  // Feeds needing real feedKey
  "rss-update-feed", "rss-list-items", "rss-score-relevance",
  // Clipboard / AI provider dependent
  "read-clipboard", "translate-text",
  // Self-referential
  "diagnose-tools",
  // Legacy experience/memory diagnostics (need session context)
  "diagnose-tool-health",
]);

function buildSafeArgs(params: Array<{ name: string; type: string; required?: boolean; default?: any }>): Record<string, any> {
  const args: Record<string, any> = {};
  for (const p of params) {
    if (p.default !== undefined) {
      args[p.name] = p.default;
    } else if (p.required !== true) {
      continue;
    } else {
      switch (p.type) {
        case "string": args[p.name] = "test"; break;
        case "number": args[p.name] = 0; break;
        case "boolean": args[p.name] = false; break;
        case "array": args[p.name] = []; break;
        default: args[p.name] = "test";
      }
    }
  }
  return args;
}

const handlers = {

  async diagnoseTools(_args: Record<string, never>): Promise<any> {
    const { builtinToolDefinitions } = await import("../definitions");
    const { executeSkill } = await import("../registry");
    const startTime = Date.now();

    const results: Array<{
      id: string;
      handler: string;
      status: "ok" | "skip" | "missing-handler" | "runtime-error";
      error?: string;
      duration?: number;
    }> = [];

    for (const skill of builtinToolDefinitions) {
      if (!skill.handler) {
        results.push({ id: skill.id, handler: "(none)", status: "skip" });
        continue;
      }

      if (SKIP_TOOLS.has(skill.id)) {
        results.push({ id: skill.id, handler: skill.handler, status: "skip" });
        continue;
      }

      const args = buildSafeArgs(skill.parameters || []);
      const handler = (executeSkill as any)[skill.handler];

      if (typeof handler !== "function") {
        results.push({
          id: skill.id, handler: skill.handler,
          status: "missing-handler",
          error: `Handler "${skill.handler}" not found on executeSkill`,
        });
        continue;
      }

      const t0 = Date.now();
      try {
        const result = await handler.call(executeSkill, args);
        const duration = Date.now() - t0;

        if (result === null || result === undefined) {
          results.push({
            id: skill.id, handler: skill.handler,
            status: "runtime-error",
            error: "Handler returned null/undefined",
            duration,
          });
        } else {
          results.push({
            id: skill.id, handler: skill.handler,
            status: "ok",
            duration,
          });
        }
      } catch (e: any) {
        const duration = Date.now() - t0;
        const msg = (e.message || String(e)).substring(0, 120);
        results.push({
          id: skill.id, handler: skill.handler,
          status: "runtime-error",
          error: msg,
          duration,
        });
      }
    }

    const totalDuration = Date.now() - startTime;
    const ok = results.filter(r => r.status === "ok").length;
    const errors = results.filter(r => r.status === "runtime-error").length;
    const skipped = results.filter(r => r.status === "skip").length;
    const missing = results.filter(r => r.status === "missing-handler").length;

    const failed = results.filter(r => r.status !== "ok" && r.status !== "skip");

    return {
      summary: { total: results.length, ok, errors, skipped, missing, durationMs: totalDuration },
      failed,
      results,
    };
  },

};

export default handlers;
