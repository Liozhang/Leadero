/**
 * TrackFromItemService — "Track this item" from the Zotero item context menu.
 *
 * Given a Zotero item, derive tracking candidates and add them via the SAME
 * trackableTypes registry the Add dialog uses (one behavior everywhere):
 *   - paper   : item DOI → citation monitoring (confidence 1.0 via registry id)
 *   - authors : creators (primary-field, capped) → OpenAlex resolve; only
 *               confidence ≥ AUTO_TRACK_THRESHOLD are added — uncertain names
 *               are skipped and reported, never silently tracked
 *   - journal : publicationTitle → OpenAlex venue resolve (ISSN hint wins)
 *
 * One toast/notification summarizes: N added, M skipped (+ why). This flow is
 * deliberately auto-add (no Hub round-trip): the iframe load race makes
 * "open the Hub pre-filled" fragile, and the confidence gate keeps wrong-match
 * risk low. Everything added is visible/removable in the Following page.
 *
 * @module core/tracking/TrackFromItemService
 */

import type { TrackingStrategy, EntityKind } from './types';
import { getTrackableType } from './registry/trackableTypes';
import { AUTO_TRACK_THRESHOLD } from './registry/resolvers/SourceResolver';
import openAlexAuthorResolver from './registry/resolvers/OpenAlexAuthorResolver';
import openAlexVenueResolver from './registry/resolvers/OpenAlexVenueResolver';
import type { ResolvedId } from './registry/resolvers/SourceResolver';

export interface TrackFromItemResult {
  added: { kind: string; name: string }[];
  skipped: { name: string; reason: string }[];
}

/** Authors considered per item — cap noise on 20-author consortium papers. */
const MAX_AUTHORS = 5;

export async function trackFromItem(
  itemId: number,
): Promise<TrackFromItemResult> {
  const result: TrackFromItemResult = { added: [], skipped: [] };
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    result.skipped.push({ name: `item ${itemId}`, reason: 'not found' });
    return result;
  }

  // ── Paper: citation monitoring via DOI ──
  const doi = String(item.getField('DOI') ?? '').trim();
  if (doi) {
    const def = getTrackableType('work')!;
    const resolved = await def.resolveInput({
      candidate: {
        identifier: doi,
        name: String(item.getField('title') ?? doi),
        confidence: 1,
        source: 'semantic_scholar_citations',
        meta: { doi },
      },
    });
    if (await commit(def.kind, resolved.name, resolved.metadata, resolved.strategies)) {
      result.added.push({ kind: 'work', name: resolved.name });
    } else {
      result.skipped.push({ name: resolved.name, reason: 'already tracked' });
    }
  }

  // ── Authors: OpenAlex resolve with confidence gate ──
  const creators: any[] = item.getCreators() ?? [];
  const primary = creators
    .filter(c => c.fieldMode === 1 || (c.firstName && c.lastName))
    .slice(0, MAX_AUTHORS);
  for (const creator of primary) {
    const name = [creator.firstName, creator.lastName].filter(Boolean).join(' ').trim();
    if (!name) continue;
    const resolved: ResolvedId | null = await openAlexAuthorResolver.resolve(name);
    if (!resolved) {
      result.skipped.push({ name, reason: 'no match' });
      continue;
    }
    if (resolved.confidence < AUTO_TRACK_THRESHOLD) {
      result.skipped.push({
        name,
        reason: `uncertain match (${Math.round(resolved.confidence * 100)}%)`,
      });
      continue;
    }
    const def = getTrackableType('person')!;
    const payload = await def.resolveInput({
      candidate: {
        identifier: resolved.identifier,
        name,
        confidence: resolved.confidence,
        source: 'openalex_author',
        meta: resolved.secondary?.find(s => s.source === 'orcid')
          ? { orcid: resolved.secondary.find(s => s.source === 'orcid')!.identifier }
          : undefined,
      },
    });
    if (await commit(def.kind, payload.name, payload.metadata, payload.strategies)) {
      result.added.push({ kind: 'person', name });
    } else {
      result.skipped.push({ name, reason: 'already tracked' });
    }
  }

  // ── Journal: publicationTitle → venue ──
  const pubTitle = String(item.getField('publicationTitle') ?? '').trim();
  if (pubTitle) {
    const resolved = await openAlexVenueResolver.resolve(pubTitle);
    if (resolved && resolved.confidence >= AUTO_TRACK_THRESHOLD) {
      const def = getTrackableType('venue')!;
      const payload = await def.resolveInput({
        candidate: {
          identifier: resolved.identifier,
          name: pubTitle,
          confidence: resolved.confidence,
          source: 'openalex_venue',
        },
      });
      if (await commit(def.kind, payload.name, payload.metadata, payload.strategies)) {
        result.added.push({ kind: 'venue', name: pubTitle });
      }
    } else if (!resolved) {
      result.skipped.push({ name: pubTitle, reason: 'no journal match' });
    }
  }

  return result;
}

/**
 * Upsert + track. Returns false when the entity already carries every proposed
 * strategy (dedupe key = source+identifier) — used only for reporting;
 * re-tracking is always safe (addStrategy dedupes, track re-seeds baseline).
 */
async function commit(
  kind: EntityKind,
  name: string,
  metadata: Record<string, any>,
  strategies: TrackingStrategy[],
): Promise<boolean> {
  const { default: entityStore } = await import('./EntityStore');
  const { default: scheduler } = await import('./TrackingScheduler');

  const existing = await entityStore.getByName(kind, name);
  if (existing) {
    const existingKeys = new Set(
      (existing.strategies ?? []).map(s => `${s.source}|${s.identifier}`),
    );
    const allKnown = strategies.every(s =>
      existingKeys.has(`${s.source}|${s.identifier}`),
    );
    if (allKnown) return false;
  }

  const entity = await entityStore.upsert({ kind, name, metadata, source: 'manual' });
  for (const strat of strategies) {
    await scheduler.track(entity.id, strat);
  }
  return true;
}
