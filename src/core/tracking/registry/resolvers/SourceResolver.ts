/**
 * SourceResolver — resolves an entity name to a stable external ID.
 *
 * The bridge between "discovery" (which produces named entities from library
 * text) and "tracking" (which needs a stable identifier to poll). When Domain
 * Discovery extracts "Geoffrey Hinton", a resolver turns that name into an
 * OpenAlex author id / ORCID iD, so the entity can be tracked.
 *
 * Resolvers are the hardest part of phase 2: name disambiguation. They return a
 * confidence score; below the auto-track threshold the caller must ask the user
 * to confirm rather than silently tracking the wrong person.
 *
 * @module core/tracking/registry/resolvers/SourceResolver
 */

import type { EntityKind, TrackingSource } from '../../types';

export interface ResolvedId {
  /** Stable identifier within the source (OpenAlex id, ORCID iD, URL, ...). */
  identifier: string;
  /** 0-1 confidence. ≥ AUTO_TRACK_THRESHOLD → safe to track automatically. */
  confidence: number;
  /** Optional secondary identifiers discovered alongside (e.g. orcid from OpenAlex). */
  secondary?: { source: TrackingSource; identifier: string }[];
}

export interface ResolveHints {
  /** Entity type, so a resolver can bail early on incompatible kinds. */
  type: EntityKind;
  /** Known aliases / alternative spellings to aid matching. */
  aliases?: string[];
  /** URLs already associated with the entity (homepage, profile, ...). */
  urls?: string[];
  /** Institution / affiliation hint for disambiguation. */
  affiliation?: string;
}

/** Below this confidence, the caller must not auto-track — prompt the user. */
export const AUTO_TRACK_THRESHOLD = 0.7;

/**
 * Picker candidate for interactive add flows (AddTrackerDialog /
 * TrackFromItemService). Unlike ResolvedId this keeps the full display
 * context so a human can disambiguate same-name matches.
 */
export interface TrackerCandidate {
  /** Stable identifier within `source`. */
  identifier: string;
  /** Entity display name (becomes the entity's name when confirmed). */
  name: string;
  /** Disambiguation subtitle: affiliation / works count / publisher ... */
  subtitle?: string;
  /** 0-1 resolver confidence (UI may badge low-confidence rows). */
  confidence: number;
  source: TrackingSource;
  /** Extra identifiers to carry along (orcid, issnL, repoFullName, ...). */
  meta?: Record<string, any>;
}

export interface SourceResolver {
  /** Which tracking source this resolver produces identifiers for. */
  readonly source: TrackingSource;
  /** Which entity kinds this resolver can handle (e.g. ['person']). */
  readonly supportedKinds: readonly EntityKind[];
  /**
   * Resolve a name to a stable id. Returns null if no candidate found at all.
   * Low-confidence matches still return (with low confidence) so the caller can
   * surface them for manual confirmation.
   */
  resolve(name: string, hints?: ResolveHints): Promise<ResolvedId | null>;
  /**
   * Interactive mode: return ranked candidates for a picker UI.
   * Resolvers without a search surface (e.g. pure URL parsers) omit this.
   */
  search?(name: string, hints?: ResolveHints): Promise<TrackerCandidate[]>;
  /**
   * Authority ranking (0-1) for multi-source conflict resolution. Higher = more
   * trusted when sources disagree. E.g. OpenAlex author-id (0.9) > name-only
   * heuristic (0.5).
   */
  readonly authority: number;
}

// ── Shared name-similarity helpers (used by all name→id resolvers) ──

/** Lowercase, strip non-alphanumerics, collapse whitespace. */
export function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, ' ').trim();
}

/** Token-overlap ratio between query name and candidate (Jaccard-ish). */
export function nameOverlap(query: string, candidate: string): number {
  const q = new Set(normalizeName(query).split(' ').filter(w => w.length > 1));
  const c = new Set(normalizeName(candidate).split(' ').filter(w => w.length > 1));
  if (q.size === 0 || c.size === 0) return 0;
  let common = 0;
  for (const w of q) if (c.has(w)) common++;
  return common / Math.max(q.size, c.size);
}

/**
 * Title similarity: exact = 1.0, case-insensitive exact = 0.95 (implicit),
 * substring = 0.85, token overlap otherwise (×0.8). Below 0.5 = likely wrong.
 */
export function titleSimilarity(query: string, candidate: string): number {
  const q = query.toLowerCase().trim();
  const c = candidate.toLowerCase().trim();
  if (q === c) return 1.0;
  if (q.includes(c) || c.includes(q)) return 0.85;
  const qTokens = new Set(q.split(/\s+/).filter(w => w.length > 2));
  const cTokens = new Set(c.split(/\s+/).filter(w => w.length > 2));
  if (qTokens.size === 0 || cTokens.size === 0) return 0;
  let common = 0;
  for (const t of qTokens) if (cTokens.has(t)) common++;
  return (common / Math.max(qTokens.size, cTokens.size)) * 0.8;
}
