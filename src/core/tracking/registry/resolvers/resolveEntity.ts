/**
 * resolveEntity — orchestrate ID resolution + strategy suggestion for an entity.
 *
 * Given a tracked entity (just created by discovery, with a name but no
 * external id), this finds the best resolver, resolves the name to an id, and
 * suggests TrackingStrategy entries that the caller can attach (after optional
 * user confirmation when confidence is low).
 *
 * This is the function T15 (discoverAddEntity) calls after creating an entity.
 *
 * @module core/tracking/registry/resolvers/resolveEntity
 */

import type { TrackedEntity, TrackingStrategy } from '../../types';
import openAlexAuthorResolver from './OpenAlexAuthorResolver';
import paperResolver from './PaperResolver';
import openAlexInstitutionResolver from './OpenAlexInstitutionResolver';
import openAlexVenueResolver from './OpenAlexVenueResolver';
import type { SourceResolver, ResolveHints } from './SourceResolver';
import { AUTO_TRACK_THRESHOLD } from './SourceResolver';

/** All registered resolvers, ordered by authority (highest first). */
const RESOLVERS: SourceResolver[] = [
  openAlexAuthorResolver,
  paperResolver,
  openAlexInstitutionResolver,
  openAlexVenueResolver,
];

export interface ResolveResult {
  /** Suggested strategies (empty if nothing resolved). */
  strategies: TrackingStrategy[];
  /** Whether the resolution is confident enough to auto-enable tracking. */
  autoEnable: boolean;
  /** The highest-confidence resolved id, for UI display / manual confirm. */
  bestMatch?: { source: string; identifier: string; confidence: number };
}

/**
 * Resolve an entity's name to external ids and suggest tracking strategies.
 * Never throws — returns an empty result on failure so discovery is unaffected.
 */
export async function resolveEntity(entity: TrackedEntity): Promise<ResolveResult> {
  const result: ResolveResult = { strategies: [], autoEnable: false };
  if (!entity.name?.trim()) return result;

  const hints: ResolveHints = {
    type: entity.kind,
    aliases: entity.aliases,
    urls: entity.metadata?.sourceUrls,
    affiliation: entity.metadata?.affiliation,
  };

  let bestConfidence = 0;
  let bestMatch: ResolveResult['bestMatch'];

  for (const resolver of RESOLVERS) {
    if (!resolver.supportedKinds.includes(entity.kind)) continue;
    try {
      const resolved = await resolver.resolve(entity.name, hints);
      if (!resolved) continue;

      const enabled = resolved.confidence >= AUTO_TRACK_THRESHOLD;
      // PaperResolver returns source='semantic_scholar' but citation monitoring
      // needs the 'semantic_scholar_citations' source (maps to CitationBackend).
      const strategySource = resolver.source === 'semantic_scholar'
        ? 'semantic_scholar_citations' as TrackingStrategy['source']
        : resolver.source;
      result.strategies.push(buildStrategy(strategySource, resolved.identifier, enabled));
      if (resolved.confidence > bestConfidence) {
        bestConfidence = resolved.confidence;
        bestMatch = { source: resolver.source, identifier: resolved.identifier, confidence: resolved.confidence };
      }

      // Secondary identifiers (e.g. ORCID discovered via OpenAlex).
      if (resolved.secondary) {
        for (const sec of resolved.secondary) {
          result.strategies.push(buildStrategy(sec.source, sec.identifier, enabled));
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] resolveEntity: ${resolver.source} failed: ${e}`);
    }
  }

  result.bestMatch = bestMatch;
  result.autoEnable = bestConfidence >= AUTO_TRACK_THRESHOLD;
  return result;
}

let _strategySeq = 0;
function buildStrategy(source: TrackingStrategy['source'], identifier: string, enabled: boolean): TrackingStrategy {
  return {
    id: `resolved_${Date.now()}_${_strategySeq++}`,
    source,
    identifier,
    detector: source === 'url' || source === 'github' ? 'content_hash' : 'incremental',
    schedule: 'daily',
    priority: 0,
    enabled,
    isCustom: false,
  };
}
