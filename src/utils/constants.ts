/**
 * Shared constants used across multiple modules.
 * Single source of truth to avoid duplicated definitions.
 */

/** Default soul ID for global (non-entity-specific) conversations */
export const GLOBAL_SOUL_ID = "__global__";

/** Zotero preference prefix for this add-on */
export const PREF_PREFIX = "extensions.zotero.leadero";

/**
 * Safe batch size for SQLite IN-clauses.
 * SQLite's SQLITE_MAX_VARIABLE_NUMBER defaults to 999;
 * 900 leaves room for other parameters in the same query.
 */
export const SAFE_BATCH_SIZE = 900;

/** SQLite's maximum number of host parameters per statement */
export const SQLITE_MAX_VARIABLES = 999;

/** Default AI weight for score fusion (0 = heuristic only, 1 = AI only) */
export const DEFAULT_AI_WEIGHT = 0.7;
