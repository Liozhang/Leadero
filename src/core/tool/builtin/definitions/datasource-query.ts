/**
 * Datasource query tool definitions (4 tools).
 *
 * Shared between the main Agent (added to its phase whitelist) and the
 * datasource-manager sub-agent. Read-only — no audit/snapshot.
 * Handlers live in ../atomic/datasource/query.ts and are registered in
 * ../registry.ts by Task 9 of Plan 3.
 *
 * @module core/tool/builtin/definitions/datasource-query
 */

import type { ToolConfig, ToolParameter } from "../../../../types/tool";

const now = Date.now();

type Target = "jcr" | "cass" | "bealls" | "warning";

function enumFor(target: Target): string[] {
  if (target === "bealls") return ["name", "url"];
  if (target === "warning") return ["name"];
  return ["issn", "name", "year"];
}

function byDescription(target: Target): string {
  if (target === "bealls") return "Lookup dimension (name / url)";
  if (target === "warning") return "Lookup dimension (name only)";
  return "Lookup dimension (issn / name / year)";
}

/**
 * Build a ToolConfig for one of the 4 datasource query tools.
 *
 * Parameters:
 *  - `by`: lookup dimension (enum varies by target)
 *  - `value`: lookup value (always required)
 *  - `year`: optional year filter (jcr / cass only)
 *  - `table`: optional Bealls table selector (bealls only)
 *  - `limit`: optional row cap (jcr year-listing only)
 */
function base(
  id: string,
  name: string,
  description: string,
  handler: string,
  target: Target,
): ToolConfig {
  const parameters: ToolParameter[] = [
    {
      name: "by",
      type: "string",
      description: byDescription(target),
      required: true,
      enum: enumFor(target),
    },
    {
      name: "value",
      type: "string",
      description: "Lookup value (ISSN / journal name / URL / year as a string)",
      required: true,
    },
  ];

  // Year filter applies to JCR / CASS only.
  if (target === "jcr" || target === "cass") {
    parameters.push({
      name: "year",
      type: "number",
      description: `Optional year filter (defaults to latest ${target === "jcr" ? "JCR" : "CASS"} year)`,
      required: false,
    });
  }

  // Bealls: optional table selector + journals-by-default.
  if (target === "bealls") {
    parameters.push({
      name: "table",
      type: "string",
      description:
        "Bealls table to query: journals (default, runs full checkItem), publishers, or metrics",
      required: false,
      enum: ["journals", "publishers", "metrics"],
    });
  }

  // JCR year-listing: optional limit.
  if (target === "jcr") {
    parameters.push({
      name: "limit",
      type: "number",
      description: "Max rows when by=year (default 50)",
      required: false,
      minimum: 1,
      maximum: 500,
    });
  }

  return {
    id,
    name,
    description,
    category: "datasource",
    parameters,
    handler,
    isPreset: true,
    createdAt: now,
    updatedAt: now,
  };
}

const definitions: ToolConfig[] = [
  base(
    "jcr-query",
    "Query JCR",
    "Look up JCR impact factor data by ISSN, journal name, or list records by year. Read-only.",
    "jcrQuery",
    "jcr",
  ),
  base(
    "cass-query",
    "Query CASS",
    "Look up Chinese Academy of Sciences journal quartile by ISSN, journal name, or year. Read-only.",
    "cassQuery",
    "cass",
  ),
  base(
    "bealls-query",
    "Query Bealls List",
    "Check whether a journal / publisher / metric is on Beall's predatory list. Uses full checkItem for journals. Read-only.",
    "beallsQuery",
    "bealls",
  ),
  base(
    "warning-query",
    "Query Warning List",
    "Look up the international journal warning list by journal name. Read-only.",
    "warningQuery",
    "warning",
  ),
];

export default definitions;
