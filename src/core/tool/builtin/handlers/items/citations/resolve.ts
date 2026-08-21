/** Citation/reference handlers — resolve and link extracted references. */

const handlers = {
  /**
   * Resolve references: parse PDF → extract citations → DOI match → create leadero:cites relations.
   * Automatically bridges to Zotero native Related (dc:relation) so matches appear in the Related tab.
   * Set autoLink=false to skip the bridge step.
   */
  async resolveReferences(args: {
    itemIds: number[];
    force?: boolean;
    autoLink?: boolean;
  }): Promise<any> {
    const { default: doiIndex } = await import("../../../../../citation/DOIIndex");
    const { default: resolver } = await import("../../../../../citation/CitationResolver");
    const relMgr = (await import("../../../../../relations/RelationManager")).default;
    const { RelationType } = await import("../../../../../relations/RelationManager");
    const { default: referenceExtractor } = await import("../../../../../citation/ReferenceExtractor");

    if (!doiIndex.isBuilt()) {
      await doiIndex.build();
    }

    const results: any[] = [];
    let totalReferences = 0;

    for (const itemId of args.itemIds) {
      try {
        const summary = await resolver.resolveFromPDF(itemId, args.force);
        totalReferences += summary.totalReferences;

        const cites = await relMgr.getRelationsByType(itemId, RelationType.LEADERO_CITES);
        const sourceItem = Zotero.Items.get(itemId);
        const matched: any[] = [];
        for (const [targetItemId] of cites) {
          const targetItem = Zotero.Items.get(targetItemId);
          if (!targetItem) continue;
          matched.push({
            targetItemId,
            targetTitle: targetItem.getField("title") || `Item ${targetItemId}`,
            targetDOI: (targetItem.getField("DOI") || "").trim() || undefined,
          });
        }

        results.push({
          itemId,
          title: sourceItem ? sourceItem.getField("title") : `Item ${itemId}`,
          totalReferences: summary.totalReferences,
          matchedCount: matched.length,
          matched,
          error: null,
        });
      } catch (e: any) {
        results.push({
          itemId,
          title: Zotero.Items.get(itemId)?.getField("title") || `Item ${itemId}`,
          totalReferences: 0,
          matchedCount: 0,
          matched: [],
          error: e.message,
        });
      }
    }

    const totalMatched = results.reduce((s, r) => s + r.matchedCount, 0);

    // Auto-bridge leadero:cites → dc:relation (step 2)
    let linkSummary = null;
    if (args.autoLink !== false && totalMatched > 0) {
      try {
        linkSummary = await referenceExtractor.extractAndRelate(args.itemIds);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\items\citations\resolve: " + e);
        // Non-critical: dc:relation creation failed but leadero:cites already exists
      }
    }

    return {
      success: true,
      processed: args.itemIds.length,
      totalReferences,
      totalMatched,
      linkSummary: linkSummary ? {
        newlyRelated: linkSummary.newlyRelated,
        alreadyRelated: linkSummary.alreadyRelated,
      } : undefined,
      results,
    };
  },

  /**
   * Link extracted references: read leadero:cites → add Zotero native Related (dc:relation).
   * This is step 2 of the extract-and-link pipeline. Requires resolveReferences to have been run first.
   */
  async linkExtractedReferences(args: {
    itemIds: number[];
  }): Promise<any> {
    const { default: referenceExtractor } = await import("../../../../../citation/ReferenceExtractor");

    // Bridge leadero:cites → dc:relation (Zotero native Related)
    // ReferenceExtractor reads existing leadero:cites relations and adds dc:relation if missing
    const summary = await referenceExtractor.extractAndRelate(args.itemIds);

    const results = summary.results.map((r) => ({
      itemId: r.sourceItemId,
      targetItemId: r.targetItemId,
      targetTitle: r.targetTitle,
      wasAlreadyRelated: r.wasAlreadyRelated,
    }));

    return {
      success: true,
      processed: args.itemIds.length,
      totalNew: summary.newlyRelated,
      totalExisted: summary.alreadyRelated,
      results,
    };
  },
};

export default handlers;
