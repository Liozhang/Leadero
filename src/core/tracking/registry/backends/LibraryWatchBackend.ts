/**
 * LibraryWatchBackend — local-library watchers inside the unified tracker.
 *
 * strategy.identifier selects the watcher:
 *   - 'retractions'  : full-library retraction scan via Zotero's built-in
 *                      Retraction Watch database (RetractionAdapter). Cursor =
 *                      JSON array of known-retracted item keys; a check reports
 *                      papers newly retracted since the last scan.
 *   - 'group-digest' : new items added to any group library since the cursor
 *                      (ISO timestamp). Reports counts + titles per library.
 *
 * Zero network (retraction DB is local), so these are cheap weekly checks.
 * Events flow through the normal EventStore pipeline — pausable, digestible,
 * rendered in the Following events feed like any other tracker.
 *
 * @module core/tracking/registry/backends/LibraryWatchBackend
 */

import type { UnifiedBackend, CheckResult } from '../TrackingSourceRegistry';
import type { TrackingStrategy, TrackedEntity } from '../../types';

/** Papers carried into the event detail (render bound). */
const PAPERS_IN_DETAIL = 5;
/** Group-digest: cap items inspected per library per check. */
const GROUP_ITEMS_CAP = 200;

export class LibraryWatchBackend implements UnifiedBackend {
  async check(
    strategy: TrackingStrategy,
    entity: TrackedEntity,
    oldCursor: string,
  ): Promise<CheckResult | null> {
    try {
      if (strategy.identifier === 'retractions') {
        return checkRetractions(oldCursor);
      }
      if (strategy.identifier === 'group-digest') {
        return checkGroupDigest(oldCursor);
      }
      return null;
    } catch (e) {
      Zotero.debug("[Leadero] LibraryWatchBackend: " + e);
      return null;
    }
  }
}

// ── Retraction watcher ──────────────────────────────────────────────

interface RetractedItemLite {
  key: string;
  title: string;
  doi?: string | null;
  reason?: string;
}

async function checkRetractions(oldCursor: string): Promise<CheckResult> {
  const { default: RetractionAdapter } = await import(
    '../../../zotero/retractionAdapter'
  );
  const result = await RetractionAdapter.scanLibrary();
  const current: RetractedItemLite[] = (result?.items ?? []).map((r: any) => ({
    key: String(r.key),
    title: String(r.title || ''),
    doi: r.doi ?? undefined,
    reason: r.reason,
  }));

  const currentKeys = new Set(current.map(r => r.key));
  const cursorJson = JSON.stringify([...currentKeys].sort());

  // First check = baseline seed (scheduler also suppresses isInitial events).
  if (!oldCursor) {
    return { changed: false, changeType: 'retraction', summary: '', newCursor: cursorJson };
  }

  let prevKeys: Set<string>;
  try {
    prevKeys = new Set(JSON.parse(oldCursor) as string[]);
  } catch (e) {
    Zotero.debug("[Leadero] LibraryWatchBackend: " + e);
    prevKeys = new Set();
  }

  // New = currently retracted but not previously known. A paper LEAVING the
  // retraction list (un-retraction) is not worth an alert.
  const fresh = current.filter(r => !prevKeys.has(r.key));
  if (!fresh.length) {
    return { changed: false, changeType: 'retraction', summary: '', newCursor: cursorJson };
  }

  return {
    changed: true,
    changeType: 'retraction',
    summary: `${fresh.length} paper${fresh.length > 1 ? 's' : ''} in your library ${fresh.length > 1 ? 'were' : 'was'} retracted`,
    detail: {
      papers: fresh.slice(0, PAPERS_IN_DETAIL).map(r => ({
        title: r.title,
        doi: r.doi ?? undefined,
      })),
    } as any,
    newCursor: cursorJson,
    importance: 'high',
  };
}

// ── Group library digest ────────────────────────────────────────────

/**
 * Normalize a cursor timestamp to Zotero's item.dateAdded format so both
 * sides of the comparison share one lexicographic ordering.
 *
 * The cursor is written with toISOString() ("2026-08-17T04:00:00.123Z"),
 * while item.dateAdded is "2026-08-17 04:00:00" (UTC, space separator, no
 * ms/Z). Comparing them raw made ' ' (0x20) < 'T' (0x54), so every item
 * added on the same UTC date as the cursor sorted "older" and was silently
 * dropped — up to 24h of increments lost per check.
 *
 * Truncating the cursor's milliseconds is conservative for the strict '>'
 * comparison: Zotero timestamps have second precision, so an item within
 * the dropped sub-second range compares equal-to (not greater-than) the
 * truncated cursor and is correctly excluded. Idempotent for values that
 * are already in Zotero format.
 */
function toZoteroDateAddedFormat(iso: string): string {
  return iso.replace('T', ' ').replace(/\.\d+Z$/, '');
}

async function checkGroupDigest(oldCursor: string): Promise<CheckResult> {
  // Cursor semantics: strictly later than the previous cursor counts as new.
  // First run (empty cursor) is a baseline seed — no events, cursor = now.
  const since = oldCursor ? toZoteroDateAddedFormat(oldCursor) : '';

  const libraries: any[] = (Zotero as any).Libraries.getAll() ?? [];
  const groups = libraries.filter(l => l.libraryType === 'group');
  if (!groups.length) {
    return { changed: false, changeType: 'new_publication', summary: '', newCursor: new Date().toISOString() };
  }

  const papers: { title: string }[] = [];
  let totalNew = 0;
  const perLibrary: string[] = [];

  for (const lib of groups) {
    let ids: number[] = [];
    try {
      ids = (await (Zotero as any).Items.getAll(lib.libraryID, false, false, true)) ?? [];
    } catch (e) {
      Zotero.debug("[Leadero] LibraryWatchBackend: " + e);
      continue;
    }
    // Loaded-item cheap pass: .dateAdded reads are in-memory; unloaded items
    // (rare in synced groups) are skipped and picked up once loaded.
    let added = 0;
    let scanned = 0;
    for (const id of ids) {
      if (scanned >= GROUP_ITEMS_CAP && added === 0) break; // bound cold scans
      let item: any;
      try {
        item = (Zotero as any).Items.get(id);
      } catch (e) {
        Zotero.debug("[Leadero] LibraryWatchBackend: " + e);
        continue;
      }
      if (!item) continue;
      const dateAdded: string | undefined = item.dateAdded;
      if (!dateAdded) {
        scanned++;
        continue;
      }
      if (!since || dateAdded > since) {
        added++;
        if (papers.length < PAPERS_IN_DETAIL) {
          papers.push({ title: item.getDisplayTitle?.() ?? '' });
        }
      }
      scanned++;
    }
    if (added > 0) {
      totalNew += added;
      perLibrary.push(`${lib.name}: ${added}`);
    }
  }

  // Stamp the cursor AFTER the scan: an item added mid-scan has dateAdded ≤
  // this value, so it is reported this check and excluded by the next —
  // a start-of-scan cursor would re-report it (double event).
  const newCursor = new Date().toISOString();
  if (!since) {
    return { changed: false, changeType: 'new_publication', summary: '', newCursor };
  }
  if (totalNew === 0) {
    return { changed: false, changeType: 'new_publication', summary: '', newCursor };
  }

  return {
    changed: true,
    changeType: 'new_publication',
    summary: `${totalNew} new item${totalNew > 1 ? 's' : ''} in group libraries (${perLibrary.join('; ')})`,
    detail: papers.length ? ({ papers } as any) : undefined,
    newCursor,
  };
}
