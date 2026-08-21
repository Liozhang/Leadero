/**
 * ReferenceExtractor — Extract references from PDFs and add Zotero native Related links.
 *
 * Reuses CitationResolver.resolveFromPDF() for extraction + matching,
 * then adds `dc:relation` (Zotero native Related) between source and matched targets.
 *
 * @module core/citation/ReferenceExtractor
 */

import relationManager, { RelationType } from '../relations/RelationManager';
import doiIndex from './DOIIndex';

export interface ExtractResult {
  sourceItemId: number;
  targetItemId: number;
  targetTitle: string;
  targetDOI?: string;
  wasAlreadyRelated: boolean;
}

export interface ExtractSummary {
  totalReferences: number;
  matched: number;
  newlyRelated: number;
  alreadyRelated: number;
  results: ExtractResult[];
}

class ReferenceExtractor {
  /**
   * Extract references from PDFs and add Zotero native Related links.
   *
   * For each source item:
   * 1. Run CitationResolver.resolveFromPDF() to find leadero:cites relations
   * 2. For each target, check if already Zotero Related (dc:relation)
   * 3. If not, addRelatedItem in a transaction
   */
  async extractAndRelate(
    itemIds: number[],
    options?: { force?: boolean },
  ): Promise<ExtractSummary> {
    // Ensure DOI index is built (only once)
    if (!doiIndex.isBuilt()) {
      await doiIndex.build();
    }

    const allResults: ExtractResult[] = [];
    let totalReferences = 0;

    for (const itemId of itemIds) {
      try {
        const { default: resolver } = await import('./CitationResolver');
        const summary = await resolver.resolveFromPDF(itemId, options?.force);
        totalReferences += summary.totalReferences;

        // Get leadero:cites targets
        const cites = await relationManager.getRelationsByType(itemId, RelationType.LEADERO_CITES);
        const sourceItem = Zotero.Items.get(itemId);
        if (!sourceItem) continue;

        for (const [targetItemId] of cites) {
          const targetItem = Zotero.Items.get(targetItemId);
          if (!targetItem) continue;

          // Check if already Zotero native Related
          const relatedKeys = sourceItem.relatedItems || [];
          const isAlreadyRelated = relatedKeys.includes(targetItem.key);

          if (!isAlreadyRelated) {
            await Zotero.DB.executeTransaction(async () => {
              sourceItem.addRelatedItem(targetItem);
              await sourceItem.saveTx();
            });
          }

          allResults.push({
            sourceItemId: itemId,
            targetItemId,
            targetTitle: targetItem.getField('title') || `Item ${targetItemId}`,
            targetDOI: (targetItem.getField('DOI') || '').trim() || undefined,
            wasAlreadyRelated: isAlreadyRelated,
          });
        }
      } catch (e: any) {
        // Log but don't abort the batch
        Zotero.logError(new Error(`ReferenceExtractor: failed for item ${itemId}: ${e?.message ?? e}`));
      }
    }

    const matched = allResults.length;
    const alreadyRelated = allResults.filter(r => r.wasAlreadyRelated).length;
    const newlyRelated = matched - alreadyRelated;

    return {
      totalReferences,
      matched,
      newlyRelated,
      alreadyRelated,
      results: allResults,
    };
  }

  /**
   * Remove a Zotero native Related link between two items.
   */
  async removeRelated(sourceItemId: number, targetItemId: number): Promise<boolean> {
    try {
      const sourceItem = Zotero.Items.get(sourceItemId);
      const targetItem = Zotero.Items.get(targetItemId);
      if (!sourceItem || !targetItem) return false;

      const relatedKeys = sourceItem.relatedItems || [];
      if (!relatedKeys.includes(targetItem.key)) return false;

      await Zotero.DB.executeTransaction(async () => {
        sourceItem.removeRelatedItem(targetItem);
        await sourceItem.saveTx();
      });
      return true;
    } catch (e) {
      Zotero.debug("[Leadero] ReferenceExtractor: " + e);
      return false;
    }
  }
}

export default new ReferenceExtractor();
