/**
 * Versioned preferences migration (Requirement 7 — smooth config upgrade).
 *
 * The DB layer has a mature versioned-schema migration system (VersionedStore,
 * schemaBase), but `addon/prefs.js` only sets defaults for *missing* keys — it
 * cannot transform an *existing* pref's shape when the config structure changes
 * across releases. This module fills that gap.
 *
 * Design:
 *   - A `prefSchemaVersion` pref records the highest migration step already run.
 *   - On startup, migratePrefs() walks the ordered MIGRATIONS array, running
 *     every step whose `from` version is >= the stored version. Each step bumps
 *     the stored version after it succeeds, so a failure mid-way resumes cleanly
 *     on the next launch without re-running completed steps.
 *   - Migrations must be idempotent-ish and defensive: they read the current
 *     pref value, transform it, and write it back, never throwing on malformed
 *     input (log + skip instead).
 *
 * Add a new migration by appending to MIGRATIONS with the next version number.
 * CURRENT_VERSION must equal the last migration's `to`.
 */
import { getPrefDynamic, setPrefDynamic } from "./prefs";

const VERSION_KEY = "prefSchemaVersion";

/** Current pref schema version. Bump when adding a migration. */
export const CURRENT_PREF_VERSION = 1;

/**
 * A single migration step. `from` is the version BEFORE this step runs;
 * `to` is the version AFTER. Steps run in array order.
 */
interface PrefMigration {
  from: number;
  to: number;
  description: string;
  run: () => void;
}

/**
 * Ordered migration steps. Each transforms prefs from `from` shape to `to`.
 * Keep migrations additive and non-destructive where possible.
 */
const MIGRATIONS: PrefMigration[] = [
  // ── v0 → v1 (initial baseline) ──────────────────────────────────────
  // No structural change — this is the baseline version marker. Existing
  // installs (which have no prefSchemaVersion at all) are stamped v1. Future
  // pref-shape changes append a real transform below, e.g.:
  //
  //   {
  //     from: 1, to: 2,
  //     description: "Rename ai.selection.chat → ai.routing.chat",
  //     run: () => {
  //       const old = getPrefDynamic("ai.selection.chat");
  //       if (old !== undefined) {
  //         setPrefDynamic("ai.routing.chat", old);
  //         // NOTE: do not clear the old key here to allow rollback; clear in
  //         // a later step once the new key is confirmed stable.
  //       }
  //     },
  //   },
  {
    from: 0,
    to: 1,
    description: "Baseline: stamp prefSchemaVersion on pre-existing installs",
    run: () => {
      /* no-op baseline marker */
    },
  },
];

/**
 * Run all pending pref migrations. Safe to call on every startup — it is a
 * no-op once the stored version matches CURRENT_PREF_VERSION. Must be called
 * AFTER Zotero has applied prefs.js defaults (i.e. from servicesInit, which
 * runs after bootstrap startup).
 */
export function migratePrefs(): void {
  try {
    const stored = readStoredVersion();
    if (stored >= CURRENT_PREF_VERSION) return;

    Zotero.debug(
      `[Leadero] Pref migration: ${stored} → ${CURRENT_PREF_VERSION}`,
    );

    for (const m of MIGRATIONS) {
      if (m.from < stored) continue; // already applied
      if (m.from >= m.to) continue; // malformed step, skip
      try {
        Zotero.debug(`[Leadero] Pref migration step ${m.from}→${m.to}: ${m.description}`);
        m.run();
        setPrefDynamic(VERSION_KEY, m.to);
      } catch (e) {
        // A failing step must NOT abort later-independent steps nor corrupt
        // state: log and stop here so the next launch retries from the same
        // version (the failing step is not marked applied).
        Zotero.debug(
          `[Leadero] Pref migration step ${m.from}→${m.to} FAILED: ${e} — will retry next launch`,
        );
        return;
      }
    }

    Zotero.debug(`[Leadero] Pref migration complete at v${CURRENT_PREF_VERSION}`);
  } catch (e) {
    // Migration must never break startup — the host stays healthy even if a
    // pref is in an unexpected state.
    Zotero.debug(`[Leadero] Pref migration aborted (non-fatal): ${e}`);
  }
}

function readStoredVersion(): number {
  const raw = getPrefDynamic(VERSION_KEY);
  if (raw === undefined || raw === null) return 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}
