/**
 * BrainContextBuilder — Quality-gated Brain knowledge context injection.
 *
 * Builds a context string from Academic Brain concepts relevant to a query.
 * Used by both Discovery (domain mining) and Research (exploration phase)
 * to inject Brain knowledge as baseline guidance.
 *
 * Follows LibraryContextBuilder quality-gate pattern:
 *   - Search brain knowledge by query keywords
 *   - Only activate if >= MIN_CONCEPTS relevant concepts found
 *   - Return INVALID_CONTEXT when gate not met
 *
 * @module core/brain/BrainContextBuilder
 */

import { getPref } from '../../utils/prefs';

const MIN_CONCEPTS = 10;
const MAX_CONCEPTS = 30;
const DECAY_HALF_LIFE_DAYS = 180;

export interface BrainContext {
  valid: boolean;
  concepts: Array<{
    name: string;
    domain: string;
    confidence: number;
    keywords: string[];
  }>;
  formattedText: string;
}

/** Sentinel value when quality gate is not met */
export const INVALID_BRAIN_CONTEXT: BrainContext = {
  valid: false,
  concepts: [],
  formattedText: '',
};

export class BrainContextBuilder {
  /**
   * Build Brain context for a given query.
   * Returns INVALID_BRAIN_CONTEXT if:
   *   - Brain is not enabled
   *   - Fewer than MIN_CONCEPTS relevant concepts found
   */
  async build(query: string): Promise<BrainContext> {
    try {
      // Gate 1: Brain must be enabled
      if (!getPref('brain.enabled')) {
        return INVALID_BRAIN_CONTEXT;
      }

      const { default: brainStore } = await import('./AcademicBrainStore');

      // Gate 2: Search Brain for relevant concepts
      const searchResult = await brainStore.searchKnowledge(query, {
        showHidden: false,
      }, 1, MAX_CONCEPTS);

      if (!searchResult || !searchResult.items || searchResult.items.length === 0) {
        return INVALID_BRAIN_CONTEXT;
      }

      // Gate 3: Must have enough relevant concepts
      if (searchResult.total < MIN_CONCEPTS) {
        return INVALID_BRAIN_CONTEXT;
      }

      // Extract concepts from search results with temporal decay weighting
      const concepts = searchResult.items.map(c => {
        let keywords: string[] = [];
        if (typeof c.keywords === 'string') {
          try { keywords = JSON.parse(c.keywords); } catch (e) { Zotero.debug("[Leadero] BrainContextBuilder: keyword JSON parse failed: " + e); /* empty */ }
        } else if (Array.isArray(c.keywords)) {
          keywords = c.keywords;
        }

        // Compute temporal decay weight (linear: 1.0 → 0.5 over DECAY_HALF_LIFE_DAYS, floor at 0.5)
        const lastVerified = c.lastVerifiedAt ?? c.createdAt ?? 0;
        const daysSinceVerified = (Date.now() - lastVerified) / (1000 * 60 * 60 * 24);
        const decay = Math.max(0.5, 1.0 - (0.5 * Math.min(daysSinceVerified / DECAY_HALF_LIFE_DAYS, 1)));
        const effectiveConfidence = c.confidence * decay;

        return {
          name: c.concept,
          domain: c.domain || 'general',
          confidence: c.confidence,
          effectiveConfidence,
          keywords,
        };
      });

      // Sort by effective confidence (decay-weighted) descending
      concepts.sort((a, b) => (b.effectiveConfidence ?? 0) - (a.effectiveConfidence ?? 0));

      // Build formatted text for injection into prompt
      const lines = concepts.map(c =>
        `- **${c.name}** (${c.domain}, confidence: ${(c.confidence * 100).toFixed(0)}%)` +
        (c.keywords.length > 0 ? ` — keywords: ${c.keywords.slice(0, 5).join(', ')}` : ''),
      );

      const formattedText = `### Existing Knowledge (from Academic Brain)\n\n` +
        `The following ${concepts.length} concepts are already known in the user's Academic Brain ` +
        `and are relevant to this domain. Use them as context to guide your search and ` +
        `avoid rediscovering known information:\n\n${lines.join('\n')}`;

      return { valid: true, concepts, formattedText };
    } catch (e) {
      Zotero.debug("[Leadero] BrainContextBuilder.buildContextForItem failed: " + e);
      return INVALID_BRAIN_CONTEXT;
    }
  }
}

export default new BrainContextBuilder();
