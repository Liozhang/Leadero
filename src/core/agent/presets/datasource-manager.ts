/**
 * datasource-manager preset agent.
 *
 * Domain-level agent for managing JCR / CASS / Bealls / Warning data sources.
 * Has exclusive access to 47 write/audit tools (which include the 4 shared query
 * tools: jcr-query / cass-query / bealls-query / warning-query). Triggered by the main agent via the `agent` tool with
 * `subagent_type: "datasource-manager"`.
 *
 * Tool whitelist (47 total):
 *   - 4 query (shared with main agent): jcr-query / cass-query /
 *     bealls-query / warning-query
 *   - 4 file (Plan 2 parse pipeline): read-file / parse-csv / parse-json /
 *     validate-data
 *   - 7 JCR write: insert / update / delete / clear / export /
 *     import-rows / dry-run
 *   - 7 CASS write (same shape)
 *   - 7 Warning write (same shape)
 *   - 16 Bealls write: per-table CRUD for journals / publishers / metrics
 *     (4 each) + clear-all + export + dry-run + import-rows
 *   - 2 audit: list-audit-log / restore-snapshot
 *
 * @module core/agent/presets/datasource-manager
 */

import type { AgentConfig } from "../../routing/types";

/** Query tools — auto-approved (read-only, shared with main agent). */
const QUERY_TOOLS = [
  "jcr-query",
  "cass-query",
  "bealls-query",
  "warning-query",
] as const;

/** File / parse tools (Plan 2 pipeline). */
const FILE_TOOLS = [
  "read-file",
  "parse-csv",
  "parse-json",
  "validate-data",
] as const;

/** JCR write tools (6 CRUD + dry-run). */
const JCR_TOOLS = [
  "jcr-insert",
  "jcr-update",
  "jcr-delete",
  "jcr-clear",
  "jcr-export",
  "jcr-import-rows",
  "jcr-dry-run",
] as const;

/** CASS write tools (mirrors JCR shape). */
const CASS_TOOLS = [
  "cass-insert",
  "cass-update",
  "cass-delete",
  "cass-clear",
  "cass-export",
  "cass-import-rows",
  "cass-dry-run",
] as const;

/** Warning list write tools (mirrors JCR shape). */
const WARNING_TOOLS = [
  "warning-insert",
  "warning-update",
  "warning-delete",
  "warning-clear",
  "warning-export",
  "warning-import-rows",
  "warning-dry-run",
] as const;

/** Bealls write tools — 3 tables × 4 CRUD + clear-all + export + dry-run + import. */
const BEALLS_TOOLS = [
  "bealls-journals-insert",
  "bealls-journals-update",
  "bealls-journals-delete",
  "bealls-journals-clear",
  "bealls-publishers-insert",
  "bealls-publishers-update",
  "bealls-publishers-delete",
  "bealls-publishers-clear",
  "bealls-metrics-insert",
  "bealls-metrics-update",
  "bealls-metrics-delete",
  "bealls-metrics-clear",
  "bealls-clear-all",
  "bealls-export",
  "bealls-dry-run",
  "bealls-import-rows",
] as const;

/** Audit / restore tools. */
const AUDIT_TOOLS = [
  "list-audit-log",
  "restore-snapshot",
] as const;

/**
 * Destructive clear-class operations that must ALWAYS prompt the user, even
 * after a session-scoped approval has been granted for insert/update/delete.
 * Clear / clear-all are irreversible without a snapshot, so they bypass the
 * DatasourceManagerSession exemption matrix entirely.
 */
const ALWAYS_CONFIRM_TOOLS = [
  "jcr-clear",
  "cass-clear",
  "warning-clear",
  "bealls-journals-clear",
  "bealls-publishers-clear",
  "bealls-metrics-clear",
  "bealls-clear-all",
] as const;

const TOOL_IDS = [
  ...QUERY_TOOLS,
  ...FILE_TOOLS,
  ...JCR_TOOLS,
  ...CASS_TOOLS,
  ...WARNING_TOOLS,
  ...BEALLS_TOOLS,
  ...AUDIT_TOOLS,
];

/**
 * AgentConfig for the datasource-manager preset agent.
 *
 * `soulId` points at the preset soul registered in SoulManager.loadPresetSouls
 * (`addon/content/souls/datasource-manager.md`, frontmatter id =
 * "datasource-manager-soul").
 *
 * `temperature` 0.2 — low temperature for deterministic write planning.
 *
 * `permissions.autoApprove` = the 4 read-only query tools. Every other tool
 * flows through the DatasourceManagerSession approval matrix (caller side);
 * `permissions.alwaysConfirm` forces a user prompt for the 7 clear-class
 * operations regardless of session exemption state.
 */
export const datasourceManagerPreset: AgentConfig = {
  id: "datasource-manager",
  name: "Datasource Manager",
  description:
    "文献质量数据源管理专家。独占 JCR / CASS / Bealls / Warning 四个数据源的写入操作，" +
    "包含 dryRun + 审批 + 审计 + 快照机制，保证权威数据安全。",
  soulId: "datasource-manager-soul",
  level: "preset",
  temperature: 0.2,
  tools: TOOL_IDS,
  permissions: {
    autoApprove: [...QUERY_TOOLS],
    alwaysConfirm: [...ALWAYS_CONFIRM_TOOLS],
  },
};

/** Set form for O(1) membership checks (e.g. SUB_AGENT_DISALLOWED_TOOLS-style guards). */
export const DATASOURCE_MANAGER_TOOL_IDS: Set<string> = new Set(TOOL_IDS);
