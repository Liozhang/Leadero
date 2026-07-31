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
   * Authority ranking (0-1) for multi-source conflict resolution. Higher = more
   * trusted when sources disagree. E.g. OpenAlex author-id (0.9) > name-only
   * heuristic (0.5).
   */
  readonly authority: number;
}
