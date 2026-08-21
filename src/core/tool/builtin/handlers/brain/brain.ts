/** brain skill handlers — academic knowledge extraction, search, and management. */

import { getPrefDynamic } from "../../../../../utils/prefs";
import { toErrorMessage } from "../../../../../utils/error";

/**
 * Check if the Academic Brain feature is enabled via preferences.
 * AI-consuming operations (extraction, network expansion, gap analysis)
 * require brain.enabled to be true. Pure read operations (search, explain)
 * work regardless to allow querying existing knowledge.
 */
function isBrainEnabled(): boolean {
  return !!getPrefDynamic("brain.enabled");
}

const handlers = {

  // ── MVP: Extract concepts from papers ──────────────────────────

  async brainExtractConcepts(args: {
    itemIds?: number[];
    collectionId?: number;
    skipProcessed?: boolean;
    forceReindex?: boolean;
    maxItems?: number;
  }): Promise<{
    success: boolean;
    processedItems: number;
    newConcepts: number;
    newRelations: number;
    tokensUsed: number;
    errors?: string[];
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, processedItems: 0, newConcepts: 0, newRelations: 0, tokensUsed: 0, disabled: true };
    }

    // Resolve item IDs
    let itemIds = args.itemIds || [];
    if (args.collectionId) {
      try {
        const collection = await Zotero.Collections.getAsync(args.collectionId);
        if (!collection) {
          return { success: false, processedItems: 0, newConcepts: 0, newRelations: 0, tokensUsed: 0, errors: [`Collection ${args.collectionId} not found`] };
        }
        const childIds = collection.getChildItems().map((item: any) => item.id || item);
        itemIds = [...itemIds, ...childIds];
      } catch (e: any) {
        return { success: false, processedItems: 0, newConcepts: 0, newRelations: 0, tokensUsed: 0, errors: [`Failed to load collection: ${toErrorMessage(e)}`] };
      }
    }

    // Deduplicate, then apply the optional maxItems cap (documented param —
    // previously parsed but never applied, so large batches ran unbounded).
    itemIds = [...new Set(itemIds)];
    if (args.maxItems !== undefined && args.maxItems > 0) {
      itemIds = itemIds.slice(0, args.maxItems);
    }
    if (itemIds.length === 0) {
      return { success: false, processedItems: 0, newConcepts: 0, newRelations: 0, tokensUsed: 0, errors: ["No item IDs provided"] };
    }

    try {
      const { default: conceptExtractor } = await import("../../../../brain/ConceptExtractor");
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      const { default: relationBuilder } = await import("../../../../brain/RelationBuilder");

      await academicBrainStore.initialize();

      let processedItems = 0;
      let totalNewConcepts = 0;
      let totalNewRelations = 0;
      let totalTokensUsed = 0;
      const errors: string[] = [];
      const conceptIdsPerItem: number[][] = [];

      for (const itemId of itemIds) {
        try {
          // Skip already-processed items if requested (unless forceReindex)
          if (args.skipProcessed && !args.forceReindex) {
            const alreadyProcessed = await academicBrainStore.isProcessed(itemId, 'paper');
            if (alreadyProcessed) continue;
          }

          // Extract concepts from paper
          const result = await conceptExtractor.extractFromPaper(itemId);

          if (result.concepts.length === 0) {
            // Still log the processing to avoid reprocessing empty items
            await academicBrainStore.logProcessing(itemId, 'paper', 0, 0, result.tokensUsed, 'success');
            processedItems++;
            totalTokensUsed += result.tokensUsed;
            continue;
          }

          // Store extracted concepts
          let newConcepts = 0;
          const itemConceptIds: number[] = [];
          for (const concept of result.concepts) {
            const id = await academicBrainStore.storeKnowledge({
              concept: concept.concept,
              description: concept.description,
              level: concept.level,
              knowledgeType: concept.type,
              domain: concept.domain,
              confidence: concept.confidence,
              keywords: concept.keywords,
              metadata: { sourceType: 'paper', sourceItemId: itemId },
            });
            if (id > 0) {
              newConcepts++;
              itemConceptIds.push(id);
            }
          }
          totalNewConcepts += newConcepts;

          // Store extracted relations
          const storedRelations = await relationBuilder.storeExtractedRelations(result.relations);
          totalNewRelations += storedRelations;

          // Log processing
          await academicBrainStore.logProcessing(itemId, 'paper', newConcepts, storedRelations, result.tokensUsed, 'success');

          // Collect concept IDs for relation inference after the loop
          if (itemConceptIds.length >= 2) {
            conceptIdsPerItem.push(itemConceptIds);
          }

          processedItems++;
          totalTokensUsed += result.tokensUsed;
        } catch (e: any) {
          errors.push(`Item ${itemId}: ${toErrorMessage(e)}`);
          try {
            await academicBrainStore.logProcessing(itemId, 'paper', 0, 0, 0, 'failed', toErrorMessage(e));
          } catch (e) {
            Zotero.debug("[Leadero] src\core\tool\builtin\handlers\brain\brain: " + e);
            // Logging failure should not interrupt the loop
          }
        }
      }

      // Infer additional relations between concepts (same as BrainTriggers.processItemCore)
      for (const conceptIds of conceptIdsPerItem) {
        try {
          const inferred = await relationBuilder.inferRelations(conceptIds);
          totalNewRelations += inferred;
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\handlers\brain\brain: " + e);
          // Non-critical: relation inference failure should not affect the result
        }
      }

      return {
        success: processedItems > 0,
        processedItems,
        newConcepts: totalNewConcepts,
        newRelations: totalNewRelations,
        tokensUsed: totalTokensUsed,
        errors: errors.length > 0 ? errors : undefined,
      };
    } catch (e: any) {
      return { success: false, processedItems: 0, newConcepts: 0, newRelations: 0, tokensUsed: 0, errors: [toErrorMessage(e)] };
    }
  },

  // ── MVP: Search concepts ───────────────────────────────────────

  async brainSearchConcepts(args: {
    query: string;
    level?: string;
    knowledgeType?: string;
    domain?: string;
    limit?: number;
    filters?: {
      level?: string;
      knowledgeType?: string;
      domain?: string;
      sourceType?: string;
      minConfidence?: number;
      dateFrom?: number;
      dateTo?: number;
    };
    page?: number;
    pageSize?: number;
  }): Promise<{
    success: boolean;
    results: {
      items: Array<{
        id: number;
        concept: string;
        description: string;
        level: string;
        domain: string | null;
        confidence: number;
        keywords: string[] | null;
        createdAt: number;
        updatedAt: number;
      }>;
      total: number;
      page: number;
      pageSize: number;
    };
    error?: string;
  }> {
    if (!args.query || !args.query.trim()) {
      return { success: false, results: { items: [], total: 0, page: 1, pageSize: 20 } };
    }

    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      await academicBrainStore.initialize();

      const page = args.page || 1;
      const pageSize = Math.min(args.pageSize ?? args.limit ?? 20, 100);
      // Top-level filter params (as documented in the tool definition) are
      // merged into the filters object — they were previously silently
      // ignored because the handler only read the nested `filters` arg.
      const filters: Record<string, any> = { ...(args.filters || {}) };
      if (args.level !== undefined) filters.level = args.level;
      if (args.knowledgeType !== undefined) filters.knowledgeType = args.knowledgeType;
      if (args.domain !== undefined) filters.domain = args.domain;

      const result = await academicBrainStore.searchKnowledge(
        args.query,
        filters as any,
        page,
        pageSize,
      );

      return {
        success: true,
        results: {
          items: result.items.map((item) => ({
            id: item.id,
            concept: item.concept,
            description: item.description,
            level: item.level,
            domain: item.domain,
            confidence: item.confidence,
            keywords: item.keywords,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
          })),
          total: result.total,
          page: result.page,
          pageSize: result.pageSize,
        },
      };
    } catch (e: any) {
      return { success: false, results: { items: [], total: 0, page: 1, pageSize: 20 }, error: toErrorMessage(e) };
    }
  },

  // ── Get concept network ────────────────────────────────────────

  async brainGetNetwork(args: {
    seedConcepts: string[];
    depth?: number;
    maxNodes?: number;
  }): Promise<{
    success: boolean;
    nodes: Array<{ id: number; label: string; level: string; domain: string | null; confidence: number }>;
    edges: Array<{ source: number; target: number; type: string; strength: number }>;
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, nodes: [], edges: [], disabled: true };
    }

    if (!args.seedConcepts || args.seedConcepts.length === 0) {
      return { success: false, nodes: [], edges: [] };
    }

    try {
      const { default: relationBuilder } = await import("../../../../brain/RelationBuilder");
      const graph = await relationBuilder.expandNetwork(
        args.seedConcepts,
        args.depth ?? 2,
        args.maxNodes ?? 30,
      );

      return {
        success: true,
        nodes: graph.nodes.map((n) => ({
          id: n.id,
          label: n.label,
          level: n.level,
          domain: n.domain,
          confidence: n.confidence,
        })),
        edges: graph.edges.map((e) => ({
          source: e.source,
          target: e.target,
          type: e.type,
          strength: e.strength,
        })),
      };
    } catch (e: any) {
      return { success: false, nodes: [], edges: [], error: toErrorMessage(e) };
    }
  },

  // ── Extract from conversation ──────────────────────────────────

  async brainExtractFromConversation(args: {
    context: string;
    focus?: string;
  }): Promise<{
    success: boolean;
    concepts: Array<{
      concept: string;
      description: string;
      level: string;
      domain: string;
      confidence: number;
      keywords: string[];
    }>;
    relations: Array<{
      sourceConcept: string;
      targetConcept: string;
      relationType: string;
      strength: number;
      description?: string;
    }>;
    tokensUsed: number;
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, concepts: [], relations: [], tokensUsed: 0, disabled: true };
    }

    if (!args.context || args.context.trim().length < 50) {
      return { success: false, concepts: [], relations: [], tokensUsed: 0, error: "Context text is too short for meaningful extraction (minimum 50 characters)" };
    }

    try {
      const { default: conceptExtractor } = await import("../../../../brain/ConceptExtractor");
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      const { default: relationBuilder } = await import("../../../../brain/RelationBuilder");

      await academicBrainStore.initialize();

      const result = await conceptExtractor.extractFromConversation(
        args.context,
        args.focus,
      );

      // Store extracted concepts
      for (const concept of result.concepts) {
        await academicBrainStore.storeKnowledge({
          concept: concept.concept,
          description: concept.description,
          level: concept.level,
          knowledgeType: concept.type,
          domain: concept.domain,
          confidence: concept.confidence,
          keywords: concept.keywords,
          metadata: { sourceType: 'conversation' },
        });
      }

      // Store relations
      await relationBuilder.storeExtractedRelations(result.relations);

      // Log processing
      await academicBrainStore.logProcessing(
        null,
        'conversation',
        result.concepts.length,
        result.relations.length,
        result.tokensUsed,
        'success',
      );

      return {
        success: true,
        concepts: result.concepts,
        relations: result.relations,
        tokensUsed: result.tokensUsed,
      };
    } catch (e: any) {
      return { success: false, concepts: [], relations: [], tokensUsed: 0, error: toErrorMessage(e) };
    }
  },

  // ── Explain a concept ──────────────────────────────────────────

  async brainExplainConcept(args: {
    concept: string;
    depth?: string;
    includeRelated?: boolean;
  }): Promise<{
    success: boolean;
    concept?: {
      id: number;
      concept: string;
      description: string;
      level: string;
      domain: string | null;
      confidence: number;
      keywords: string[] | null;
    };
    related?: Array<{
      concept: string;
      relationType: string;
      strength: number;
      description: string | null;
    }>;
    error?: string;
  }> {
    if (!args.concept || !args.concept.trim()) {
      return { success: false, error: "Concept name is required" };
    }

    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      await academicBrainStore.initialize();

      // Search for the concept
      const searchResult = await academicBrainStore.searchKnowledge(
        args.concept,
        {},
        1,
        1,
      );

      if (searchResult.items.length === 0) {
        return { success: false, error: `Concept "${args.concept}" not found in the knowledge base` };
      }

      const match = searchResult.items[0];

      const result: any = {
        success: true,
        concept: {
          id: match.id,
          concept: match.concept,
          description: match.description,
          level: match.level,
          domain: match.domain,
          confidence: match.confidence,
          keywords: match.keywords,
        },
      };

      // Fetch related concepts for standard/comprehensive depth
      const depth = args.depth || 'standard';
      if (depth === 'standard' || depth === 'comprehensive' || args.includeRelated) {
        const relations = await academicBrainStore.getRelationsForConcept(match.id);
        const relatedWithNames = await Promise.all(relations.map(async (r) => {
          const isSource = r.sourceId === match.id;
          const relatedId = isSource ? r.targetId : r.sourceId;
          const relatedConcept = await academicBrainStore.getKnowledge(relatedId);
          return {
            concept: relatedConcept?.concept || `ID:${relatedId}`,
            relationType: r.relationType,
            strength: r.strength,
            description: r.description,
          };
        }));
        result.related = relatedWithNames;
      }

      return result;
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Forget (delete) a concept ──────────────────────────────────

  async brainForgetConcept(args: {
    conceptId?: number;
    conceptIds?: number[];
    deleteAll?: boolean;
    addToExclusionList?: boolean;
  }): Promise<{
    success: boolean;
    deletedCount: number;
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, deletedCount: 0, disabled: true };
    }

    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      const { getPrefDynamic, setPrefDynamic } = await import("../../../../../utils/prefs");
      await academicBrainStore.initialize();

      // Resolve target IDs: deleteAll takes precedence
      let uniqueIds: number[];

      if (args.deleteAll) {
        // Query all concept IDs from the knowledge table
        const rows = await Zotero.DB.queryAsync(
          `SELECT id FROM leadero_academic_knowledge`,
        ) as Array<{ id: number }>;
        uniqueIds = (rows || []).map((r) => r.id);
        if (uniqueIds.length === 0) {
          return { success: true, deletedCount: 0 };
        }
      } else {
        // Accept both single conceptId and array conceptIds
        const ids: number[] = [];
        if (args.conceptId != null) ids.push(args.conceptId);
        if (args.conceptIds?.length) ids.push(...args.conceptIds);
        uniqueIds = [...new Set(ids)];

        if (uniqueIds.length === 0) {
          return { success: false, deletedCount: 0, error: "No concept IDs provided. Use conceptId, conceptIds, or deleteAll=true." };
        }
      }

      // Optionally add to exclusion list before deleting
      if (args.addToExclusionList !== false) {
        for (const id of uniqueIds) {
          try {
            const concept = await academicBrainStore.getKnowledge(id);
            if (concept?.concept) {
              const existing = getPrefDynamic('brain.excludedTags') as string || '';
              const tags = existing ? existing.split('\n') : [];
              if (!tags.includes(concept.concept)) {
                tags.push(concept.concept);
                setPrefDynamic('brain.excludedTags', tags.join('\n'));
              }
            }
          } catch (e) {             Zotero.debug("[Leadero] src\core\tool\builtin\handlers\brain\brain: " + e);  /* continue even if exclusion fails */ }
        }
      }

      await academicBrainStore.deleteKnowledge(uniqueIds);

      return { success: true, deletedCount: uniqueIds.length };
    } catch (e: any) {
      return { success: false, deletedCount: 0, error: toErrorMessage(e) };
    }
  },

  // ── Find knowledge gaps ────────────────────────────────────────

  async brainFindGaps(args?: {
    domain?: string;
    minConfidence?: number;
  }): Promise<{
    success: boolean;
    gaps: Array<{
      type: string;
      description: string;
      suggestedAction: string;
      relevantItemIds?: number[];
    }>;
    stats?: {
      totalKnowledge: number;
      totalRelations: number;
      processedItems: number;
      totalLibraryItems: number;
    };
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, gaps: [], disabled: true };
    }

    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      await academicBrainStore.initialize();

      const stats = await academicBrainStore.getStats();
      const gaps: Array<{ type: string; description: string; suggestedAction: string; relevantItemIds?: number[] }> = [];

      // Gap: unprocessed papers
      if (stats.totalLibraryItems > 0 && stats.processedItems < stats.totalLibraryItems * 0.3) {
        const unprocessed = stats.totalLibraryItems - stats.processedItems;
        // 采样若干未处理论文 ID，供前端"去处理"跳转溯源（采样失败不影响 gap 本身）
        let sampleUnprocessedIds: number[] = [];
        try {
          const [allPaperIds, processedIds] = await Promise.all([
            academicBrainStore.getAllLibraryPaperIds(),
            academicBrainStore.getAllProcessedItemIds(),
          ]);
          const processedSet = new Set(processedIds);
          sampleUnprocessedIds = allPaperIds
            .filter((id) => !processedSet.has(id))
            .slice(0, 12);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\handlers\brain\brain: " + e);
          /* 溯源采样失败不影响 gap 本身 */
        }
        gaps.push({
          type: "unprocessed_paper",
          description: `${unprocessed} papers in your library have not been processed for knowledge extraction (${Math.round(stats.processedItems / stats.totalLibraryItems * 100)}% coverage)`,
          suggestedAction: "Run brain-extract-concepts on your most important collections to build a comprehensive knowledge base",
          relevantItemIds: sampleUnprocessedIds.length > 0 ? sampleUnprocessedIds : undefined,
        });
      }

      // Gap: sparse relations
      if (stats.totalKnowledge > 5 && stats.totalRelations < stats.totalKnowledge * 0.3) {
        gaps.push({
          type: "weak_relation",
          description: `Only ${stats.totalRelations} relations between ${stats.totalKnowledge} concepts — the knowledge graph is sparse`,
          suggestedAction: "Use brain-get-network to explore concepts and brain-extract-concepts with skipProcessed=false to infer additional relations",
        });
      }

      // Gap: domain coverage
      const domainCount = Object.keys(stats.byDomain).length;
      if (domainCount > 0 && args?.domain) {
        const domainItems = stats.byDomain[args.domain] ?? 0;
        if (domainItems === 0) {
          gaps.push({
            type: "missing_concept",
            description: `No concepts found for domain "${args.domain}"`,
            suggestedAction: `Process papers in the "${args.domain}" domain using brain-extract-concepts`,
          });
        }
      }

      // Gap: low confidence concepts
      const confidenceThreshold = args?.minConfidence ?? 50;
      if (stats.totalKnowledge > 10) {
        const searchResult = await academicBrainStore.searchKnowledge(
          "",
          { minConfidence: 0, level: undefined },
          1,
          100,
        );
        const lowConfidence = searchResult.items.filter(
          (item) => item.confidence * 100 < confidenceThreshold,
        );
        if (lowConfidence.length > stats.totalKnowledge * 0.4) {
          // 收集低置信度概念的来源论文 ID（去重、限量），供前端溯源跳转
          const lowConfidenceIds = new Set<number>();
          for (const item of lowConfidence) {
            for (const id of item.sourceItemIds ?? []) {
              lowConfidenceIds.add(id);
              if (lowConfidenceIds.size >= 12) break;
            }
            if (lowConfidenceIds.size >= 12) break;
          }
          gaps.push({
            type: "low_confidence",
            description: `${lowConfidence.length} out of ${stats.totalKnowledge} concepts have confidence below ${confidenceThreshold}%`,
            suggestedAction: "Re-extract concepts from the source papers to improve confidence scores, or review and manually curate low-confidence entries",
            relevantItemIds: lowConfidenceIds.size > 0 ? Array.from(lowConfidenceIds) : undefined,
          });
        }
      }

      return {
        success: true,
        gaps,
        stats: {
          totalKnowledge: stats.totalKnowledge,
          totalRelations: stats.totalRelations,
          processedItems: stats.processedItems,
          totalLibraryItems: stats.totalLibraryItems,
        },
      };
    } catch (e: any) {
      return { success: false, gaps: [], error: toErrorMessage(e) };
    }
  },

  // ── Cleanup brain & related data ─────────────────────────────

  async resetData(args: {
    scope: 'all' | 'brain' | 'knowledge' | 'token' | 'usage' | 'research' | 'sessions' | 'orphans';
  }): Promise<{
    success: boolean;
    results: Array<{ scope: string; success: boolean; detail: string }>;
    error?: string;
  }> {
    const raw = (args.scope || 'all').toLowerCase().trim();

    // Normalize aliases → canonical scopes
    let scopes: string[];
    if (raw === 'all') {
      scopes = ['brain', 'token', 'research', 'orphans'];
    } else if (raw === 'brain' || raw === 'knowledge') {
      scopes = ['brain'];
    } else if (raw === 'token' || raw === 'usage') {
      scopes = ['token'];
    } else if (raw === 'research' || raw === 'sessions') {
      scopes = ['research'];
    } else if (raw === 'orphans') {
      scopes = ['orphans'];
    } else {
      return { success: false, results: [], error: `Unknown scope "${raw}". Use: all, brain, token, research, or orphans.` };
    }

    const results: Array<{ scope: string; success: boolean; detail: string }> = [];

    for (const s of scopes) {
      try {
        if (s === 'brain') {
          const { default: store } = await import("../../../../brain/AcademicBrainStore");
          await store.initialize();
          await store.clearAll();
          results.push({ scope: 'brain', success: true, detail: 'Cleared all brain data (concepts, relations, processing logs, embeddings)' });
        } else if (s === 'token') {
          const { default: tokenStore } = await import("../../../../ai/TokenUsageStore");
          await tokenStore.clearAll();
          results.push({ scope: 'token', success: true, detail: 'Cleared all token usage records' });
        } else if (s === 'research') {
          const { clearAllSessions } = await import("../../../../pipeline/PipelinePersistence");
          const count = await clearAllSessions('research-task');
          results.push({ scope: 'research', success: true, detail: `Cleared ${count} research sessions` });
        } else if (s === 'orphans') {
          const { default: store } = await import("../../../../brain/AcademicBrainStore");
          await store.initialize();
          const removed = await store.cleanupOrphans(0);
          results.push({ scope: 'orphans', success: true, detail: `Removed ${removed} orphan concepts` });
        }
      } catch (e: any) {
        results.push({ scope: s, success: false, detail: toErrorMessage(e) });
      }
    }

    return { success: results.every(r => r.success), results };
  },

  // ── Generate digest ────────────────────────────────────────────

  async brainGenerateDigest(args?: {
    type?: string;
    domain?: string;
    since?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{
    success: boolean;
    type: string;
    stats?: {
      totalKnowledge: number;
      totalRelations: number;
      processedItems: number;
      recentNew: number;
      byDomain: Record<string, number>;
      byLevel: Record<string, number>;
    };
    topDomains?: Array<{ domain: string; count: number }>;
    concepts?: any[];
    total?: number;
    page?: number;
    pageSize?: number;
    graph?: any;
    gaps?: any[];
    instruction?: string;
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, disabled: true, type: args?.type || 'weekly' };
    }

    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      await academicBrainStore.initialize();

      const stats = await academicBrainStore.getStats();

      if (stats.totalKnowledge === 0) {
        return { success: false, error: "Knowledge base is empty. Extract concepts from your papers first.", type: args?.type || 'weekly' };
      }

      const topDomains = Object.entries(stats.byDomain)
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10);

      const digestType = args?.type || "weekly";
      const page = args?.page || 1;
      const pageSize = args?.pageSize || 50;

      const baseStats = {
        totalKnowledge: stats.totalKnowledge,
        totalRelations: stats.totalRelations,
        processedItems: stats.processedItems,
        recentNew: stats.recentNew,
        byDomain: stats.byDomain,
        byLevel: stats.byLevel as Record<string, number>,
      };

      // ── Weekly: recent concepts, optionally scoped by `since` ──
      if (digestType === "weekly") {
        const sinceMs = args?.since
          ? new Date(args.since).getTime()
          : Date.now() - 7 * 24 * 60 * 60 * 1000;
        const filters: any = { dateFrom: sinceMs };
        if (args?.domain) filters.domain = args.domain;
        const result = await academicBrainStore.searchKnowledge(
          "",
          filters,
          page,
          pageSize,
        );
        return {
          success: true,
          type: digestType,
          stats: baseStats,
          topDomains,
          concepts: result.items,
          total: result.total,
          page,
          pageSize,
        };
      }

      // ── Domain Overview: filter by domain or show all ──
      if (digestType === "domain_overview") {
        const filters: any = {};
        if (args?.domain) {
          filters.domain = args.domain;
        }
        const result = await academicBrainStore.searchKnowledge(
          "",
          filters,
          page,
          pageSize,
        );
        return {
          success: true,
          type: digestType,
          stats: baseStats,
          topDomains,
          concepts: result.items,
          total: result.total,
          page,
          pageSize,
        };
      }

      // ── Concept Map: top concepts as seeds + network graph ──
      if (digestType === "concept_map") {
        const topConcepts = await academicBrainStore.getTopConcepts(5);
        const seedIds = topConcepts.map((c) => c.id);
        let graph: any = null;
        if (seedIds.length > 0) {
          const { default: relationBuilder } = await import("../../../../brain/RelationBuilder");
          graph = await relationBuilder.expandNetwork(
            seedIds.map(String),
            3,
            50,
          );
        }
        return {
          success: true,
          type: digestType,
          stats: baseStats,
          topDomains,
          concepts: topConcepts,
          total: topConcepts.length,
          graph,
          page: 1,
          pageSize: 50,
        };
      }

      // ── Reading Guide: gap-driven reading suggestions ──
      if (digestType === "reading_guide") {
        const gapsResult = await (handlers as any).brainFindGaps(
          args?.domain ? { domain: args.domain } : undefined,
        );
        return {
          success: true,
          type: digestType,
          stats: baseStats,
          topDomains,
          gaps: gapsResult?.gaps || [],
          concepts: [],
          total: 0,
          page: 1,
          pageSize,
          instruction: "Turn these knowledge gaps into a prioritized reading plan: for each gap, recommend what to read or extract next.",
        };
      }

      // ── Fallback: return stats only ──
      return {
        success: true,
        type: digestType,
        stats: baseStats,
        topDomains,
        concepts: [],
        total: 0,
        page: 1,
        pageSize,
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e), type: args?.type || 'weekly' };
    }
  },

  /**
   * Coverage matrix (C18 metacognitive heatmap data).
   * Returns domain × level grid of concept counts + avg confidence.
   * Sparse/zero cells = knowledge boundaries.
   */
  async brainGetCoverageMatrix(): Promise<{
    success: boolean;
    matrix?: import("../../../../../types/brain").CoverageMatrix;
    error?: string;
    disabled?: boolean;
  }> {
    if (!isBrainEnabled()) {
      return { success: false, disabled: true };
    }
    try {
      const { default: academicBrainStore } = await import("../../../../brain/AcademicBrainStore");
      await academicBrainStore.initialize();
      const matrix = await academicBrainStore.getCoverageMatrix();
      return { success: true, matrix };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Paper Anatomy: Argument / PMR / Uncertainty handlers ────────

  async brainExtractArguments(args: {
    itemIds: number[];
  }): Promise<{
    success: boolean;
    arguments?: number;
    signals?: number;
    pmr?: number;
    processedItems?: number;
    skippedItems?: number;
    note?: string;
    error?: string;
  }> {
    try {
      if (!isBrainEnabled()) {
        return { success: false, error: "Brain feature is not enabled" };
      }
      if (!args.itemIds || args.itemIds.length === 0) {
        return { success: false, error: "itemIds is required" };
      }
      const { default: paperAnalyzer } = await import(
        "../../../../brain/PaperAnalyzer"
      );
      let totalArgs = 0;
      let totalSigs = 0;
      let pmrCount = 0;
      // Cap at 10 papers per call (long LLM-bound extraction) and report the
      // cap honestly so the agent knows to issue follow-up calls.
      const batch = args.itemIds.slice(0, 10);
      for (const itemId of batch) {
        const result = await paperAnalyzer.extractFromPaper(itemId);
        totalArgs += result.arguments;
        totalSigs += result.signals;
        if (result.pmrStored) pmrCount++;
      }
      const skipped = args.itemIds.length - batch.length;
      return {
        success: true,
        arguments: totalArgs,
        signals: totalSigs,
        pmr: pmrCount,
        processedItems: batch.length,
        ...(skipped > 0
          ? { skippedItems: skipped, note: `Processed the first ${batch.length} of ${args.itemIds.length} items — call again with the remaining itemIds.` }
          : {}),
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainGetArguments(args: {
    claimId?: string;
    itemId?: number;
  }): Promise<{ success: boolean; arguments?: any[]; error?: string }> {
    try {
      const { default: argumentStore } = await import(
        "../../../../brain/ArgumentStore"
      );
      if (args.claimId) {
        const arguments_ = await argumentStore.getArgumentsForClaim(args.claimId);
        return { success: true, arguments: arguments_ };
      }
      if (args.itemId) {
        const arguments_ = await argumentStore.getArgumentsForItem(args.itemId);
        return { success: true, arguments: arguments_ };
      }
      return { success: false, error: "Either claimId or itemId is required" };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainGetPaperStructure(args: {
    itemId: number;
  }): Promise<{ success: boolean; structure?: any; error?: string }> {
    try {
      const { default: paperStructureStore } = await import(
        "../../../../brain/PaperStructureStore"
      );
      const structure = await paperStructureStore.getStructure(args.itemId);
      if (!structure) {
        return {
          success: false,
          error: "No structure extracted for this item. Run brain-extract-arguments on it first — structure (PMR) extraction happens there, not in brain-extract-concepts.",
        };
      }
      return { success: true, structure };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainCompareMethods(args: {
    itemIds: number[];
    metricName?: string;
  }): Promise<{ success: boolean; comparison?: any; error?: string }> {
    try {
      const { default: paperStructureStore } = await import(
        "../../../../brain/PaperStructureStore"
      );
      const structures = await paperStructureStore.getStructuresBatch(args.itemIds);
      const comparison: any[] = [];
      for (const [itemId, s] of structures) {
        comparison.push({
          itemId,
          methodType: s.methodType,
          method: s.method?.slice(0, 300),
          designType: s.designType,
        });
      }
      let metricComparison: any[] | undefined;
      if (args.metricName) {
        metricComparison = await paperStructureStore.compareMetricsAcrossPapers(
          args.itemIds,
          args.metricName,
        );
      }
      return { success: true, comparison: { papers: comparison, metrics: metricComparison } };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainGetUncertainty(args: {
    claimId?: string;
    conceptId?: number;
  }): Promise<{ success: boolean; signals?: any[]; error?: string }> {
    try {
      const { default: uncertaintyStore } = await import(
        "../../../../brain/UncertaintyStore"
      );
      if (args.claimId) {
        const signals = await uncertaintyStore.getSignalsForTarget("claim", args.claimId);
        return { success: true, signals };
      }
      if (args.conceptId !== undefined) {
        const summary = await uncertaintyStore.aggregateForConcept(args.conceptId);
        return { success: true, signals: summary.signals };
      }
      return { success: false, error: "Either claimId or conceptId is required" };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainGetArgumentChain(args: {
    claimId: string;
  }): Promise<{ success: boolean; chain?: any; error?: string }> {
    try {
      const { default: argumentStore } = await import(
        "../../../../brain/ArgumentStore"
      );
      const { default: uncertaintyStore } = await import(
        "../../../../brain/UncertaintyStore"
      );
      const argChain = await argumentStore.getArgumentChain(args.claimId);
      const uncertainty = await uncertaintyStore.aggregateForClaim(args.claimId);
      if (!argChain && uncertainty.signals.length === 0) {
        return { success: false, error: "No argument or uncertainty data found for this claim" };
      }
      return {
        success: true,
        chain: {
          claimId: args.claimId,
          argument: argChain?.argument || null,
          relatedClaims: argChain?.relatedClaims || [],
          evidenceStrength: argChain?.evidenceStrength ?? 0,
          modality: uncertainty.modality,
          netConfidence: uncertainty.netConfidence,
          uncertaintySignals: uncertainty.signals,
        },
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Evidence governance: claim-evidence, contradictions, source tier ──

  async brainGetClaimEvidence(args: {
    claimId?: string;
    claimText?: string;
  }): Promise<{ success: boolean; evidence?: any[]; error?: string }> {
    try {
      // Resolve claimId from claimText if needed
      let claimId = args.claimId;
      if (!claimId && args.claimText) {
        const { hashClaim } = await import("../../../../research/claimIdHash");
        claimId = hashClaim(args.claimText);
      }
      if (!claimId) return { success: false, error: "Either claimId or claimText is required" };

      // Query uncertainty aggregation for this claim
      const { default: uncertaintyStore } = await import("../../../../brain/UncertaintyStore");
      const summary = await uncertaintyStore.aggregateForClaim(claimId);

      // Query arguments for this claim
      const { default: argumentStore } = await import("../../../../brain/ArgumentStore");
      const arguments_ = await argumentStore.getArgumentsForClaim(claimId);

      return {
        success: true,
        evidence: [
          {
            claimId,
            modality: summary.modality,
            netConfidence: summary.netConfidence,
            signals: summary.signals.map((s: any) => ({
              signalType: s.signalType,
              reason: s.reason,
              confidence: s.confidence,
            })),
            arguments: arguments_.map((a: any) => ({
              modality: a.modality,
              confidence: a.confidence,
              datum: a.datum,
              warrant: a.warrant,
              rebuttal: a.rebuttal,
            })),
          },
        ],
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainGetContradictions(args: {
    inquiryId?: number;
  }): Promise<{ success: boolean; contradictions?: any[]; error?: string }> {
    try {
      // Query contradictions from the Lens aggregator
      const { default: lensAggregator } = await import("../../../../brain/domainLens/LensAggregator");
      // getContradictions(inquiryId) returns that inquiry's + global ones.
      // For agent queries, use 0 (no specific inquiry) to get all global contradictions.
      const contradictions = await lensAggregator.getContradictions(args.inquiryId ?? 0);

      return {
        success: true,
        contradictions: contradictions.map((c: any) => ({
          id: c.id,
          type: c.type,
          severity: c.severity,
          stanceA: c.stanceA,
          stanceB: c.stanceB,
          status: c.status,
          detectedAt: c.detectedAt,
        })),
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  async brainCheckSource(args: {
    itemId: number;
  }): Promise<{ success: boolean; sourceTier?: string; retracted?: boolean; retractionReason?: string; error?: string }> {
    try {
      const item = await Zotero.Items.getAsync(args.itemId);
      if (!item) return { success: false, error: "Item not found" };

      // Classify source tier
      const { classifySourceTier } = await import("../../../../research/SourceProvenance");
      const tags = (item.getTags?.() || []).map((t: any) => t.tag || "");
      const sourceTier = classifySourceTier(item.itemType, tags);

      // Check retraction status
      let retracted = false;
      let retractionReason: string | undefined;
      try {
        const { default: retractionAdapter } = await import("../../../../zotero/retractionAdapter");
        const status = await retractionAdapter.checkItem(item);
        retracted = status.isRetracted;
        retractionReason = status.reason || undefined;
      } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\brain\brain: " + e);  /* non-blocking */ }

      return { success: true, sourceTier, retracted, retractionReason };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

};

export default handlers;
