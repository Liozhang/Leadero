/**
 * KnowledgeSystem — unified entry point for querying knowledge across
 * MemoryManager, ProfileManager, AcademicBrainStore, ExperienceStore,
 * and SemanticMemoryRetriever.
 *
 * Basic version (P3-#13): thin proxy. Only delegates to existing managers —
 * introduces no new data structures, caches, or persistence. Callers that
 * already use the underlying managers directly continue to work unchanged.
 *
 * Primary method: {@link KnowledgeSystem.injectSessionContext} stores the
 * current session context so future queries can be scoped to it. The
 * accompanying {@link KnowledgeSystem.queryRelevantKnowledge} wraps
 * SemanticMemoryRetriever.search() to provide a single entry point for
 * "what do I know relevant to this query?".
 *
 * Rationale: callers currently need to know which manager handles which
 * knowledge type (facts vs. profile vs. brain vs. experience). This class
 * is the gradual-migration path — adoption is opt-in, no breaking changes.
 *
 * @module core/knowledge/KnowledgeSystem
 */

import SemanticMemoryRetriever from "../memory/SemanticMemoryRetriever";

/**
 * Context for the current session, used to scope subsequent queries.
 *
 * All fields optional — callers populate what they know.
 */
export interface SessionContext {
  /** Research question or user intent. */
  question?: string;
  /** Currently active domain (e.g. "machine learning", "genomics"). */
  domain?: string;
  /** Key topics being explored in this session. */
  topics?: string[];
  /** Item IDs relevant to the current session. */
  relevantItemIds?: number[];
}

/**
 * A single knowledge item returned from a query.
 *
 * Thin projection of SemanticMemoryRetriever's result — drops internal
 * fields (id, key, dimension, semantic) that callers of a unified
 * interface should not need to inspect.
 */
export interface KnowledgeHit {
  /** Originating store: "fact" | "profile" | "summary" | "evidence". */
  source: string;
  /** Human-readable content of the knowledge entry. */
  content: string;
  /** Relevance score in [0, 1]. Higher is more relevant. */
  score: number;
}

class KnowledgeSystem {
  private sessionContext: SessionContext | null = null;

  /**
   * Inject session context so subsequent queries can be scoped.
   *
   * Basic version: stores the context for future use. Does not pre-warm
   * caches or push data into underlying managers.
   *
   * Safe to call multiple times — each call replaces the previous context.
   */
  async injectSessionContext(context: SessionContext): Promise<void> {
    this.sessionContext = context;
    Zotero.debug(
      `[Leadero] KnowledgeSystem: session context injected (${context.topics?.length ?? 0} topics)`,
    );
  }

  /**
   * Read the currently injected session context, if any.
   *
   * Useful for callers that want to inspect what was previously scoped
   * without re-querying the user.
   */
  getSessionContext(): SessionContext | null {
    return this.sessionContext;
  }

  /**
   * Query relevant knowledge across all stores.
   *
   * Basic version: delegates to {@link SemanticMemoryRetriever.search},
   * which itself searches facts, profile observations, session summaries,
   * and (optionally) pipeline evidence entries. Brain concepts and
   * experience entries are not yet wired in here — they remain accessible
   * via AcademicBrainStore and ExperienceStore directly. This keeps the
   * basic proxy truthful about its current coverage.
   *
   * @returns Array of {@link KnowledgeHit}, sorted by score descending.
   *          Empty array on error or no matches — never throws.
   */
  async queryRelevantKnowledge(
    query: string,
    options?: {
      limit?: number;
    },
  ): Promise<KnowledgeHit[]> {
    try {
      const results = await SemanticMemoryRetriever.search(query, {
        limit: options?.limit,
      });
      return results.map((r) => ({
        source: r.source,
        content: r.content,
        score: r.score,
      }));
    } catch (e) {
      Zotero.debug(`[Leadero] KnowledgeSystem.queryRelevantKnowledge failed: ${e}`);
      return [];
    }
  }
}

/**
 * Singleton instance. Import this — do not construct your own.
 *
 * Example:
 * ```ts
 * import { knowledgeSystem } from "core/knowledge/KnowledgeSystem";
 * await knowledgeSystem.injectSessionContext({ question: "...", topics: [...] });
 * const hits = await knowledgeSystem.queryRelevantKnowledge("transformer attention");
 * ```
 */
export const knowledgeSystem = new KnowledgeSystem();

export default knowledgeSystem;
