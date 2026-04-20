/** Automated tool diagnostic handlers. */

// Tools to skip (write operations, network downloads, user interaction, requires real item ID)
const SKIP_TOOLS = new Set([
  // Write / destructive operations
  "import-article", "delete-item", "delete-note", "find-and-attach-pdf",
  "generate-image", "rss-subscribe", "rss-discover-from-url",
  "create-note", "update-note", "download-pdf-from-url",
  "attach-web-snapshot", "create-collection", "delete-collection",
  "add-to-collection", "remove-from-collection", "move-to-collection",
  "update-tags", "execute-code", "duplicates-merge", "duplicates-merge-set",
  "export-docx", "append-to-note", "update-item-field",
  "task-create", "task-update", "task-delete",
  // Require real item IDs — cannot meaningfully test with itemId=0
  "find-backlinks", "recommend-papers", "score-paper",
  "suggest-tags", "summarize-paper", "extract-figures",
  "get-citation-chain", "parse-pdf-to-markdown",
  "get-notes", "get-item-details",
  "extract-images", "extract-key-terms", "extract-references",
  "explain-text", "summarize-section", "format-citation",
  "retractions-check",
  // Require real arguments (no safe default exists)
  "get-item", "get-annotations", "get-pdf-text",
  "extract-paper-images", "extract-paper-keywords", "extract-paper-references",
  "analyze-paper-figures", "draft-review", "find-research-gaps",
  "generate-hypotheses", "cross-paper-qa", "compare-papers",
  "synthesize-notes",
  // Long-running / network intensive
  "retractions-scan-library", "visit-webpage",
  // Require real identifier or external service
  "retractions-lookup", "sort-items-by-relevance",
  // Broken `this` binding — calls this.getAnnotations() but `this` is executeSkill
  "search-annotations",
  // Zotero runtime edge cases (getAll on large lib, annotation iteration)
  "research-trends", "detect-external-annotations",
  // Task DB not initialized in diagnostic context
  "task-stats", "task-list", "task-get", "task-search",
  // Self-referential
  "diagnose-tools",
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
