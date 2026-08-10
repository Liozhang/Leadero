/** Citation/reference handlers — analyze and import missing references. */

import progressWindowManager from "../../../../../progress/ProgressWindowManager";
import { normalizeDOI, batchQueryDois, crossrefTitleToDoi, s2TitleToDoi } from "./doiLookup";
import { sleep } from "../../../../../../utils/sleep";
import { linkCitations } from "./link";

const handlers = {
  /**
   * Step 1: Analyze references — extract, match, classify into four categories.
   * Thin wrapper around linkCitations({ mode: "analyze" }) with ProgressWindow.
   */
  async analyzeReferences(args: {
    itemId: number;
    limit?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const pwId = progressWindowManager.create({
      title: "Analyzing References",
      canClose: false,
    });
    if (pwId) progressWindowManager.startLoading(pwId);

    try {
      const result = await linkCitations({ itemId: args.itemId, mode: "analyze" });

      if (!result.success || !result.results?.[0]) {
        return result;
      }

      const itemResult = result.results[0];
      const alreadyLinked: any[] = [];
      const inLibraryNotLinked: any[] = [];
      const canImport: any[] = [];
      const cannotImport: any[] = [];

      for (const link of itemResult.links) {
        if (link.isNew) {
          inLibraryNotLinked.push({
            text: link.referenceText,
            targetItemId: link.targetItemId,
            targetTitle: link.targetTitle,
            matchMethod: link.matchMethod,
          });
        } else {
          alreadyLinked.push({
            text: link.referenceText,
            targetItemId: link.targetItemId,
            targetTitle: link.targetTitle,
            matchMethod: link.matchMethod,
          });
        }
      }

      const limit = Math.min(args.limit ?? 100, 200);
      let canImportCount = 0;
      for (const u of itemResult.unmatched) {
        if (canImportCount >= limit) {
          cannotImport.push(u);
          continue;
        }
        if (u.doi || u.title) {
          canImport.push(u);
          canImportCount++;
        } else {
          cannotImport.push(u);
        }
      }

      if (pwId) {
        progressWindowManager.addLines(pwId, [
          `Total: ${result.totalReferences} references`,
          `Already linked: ${alreadyLinked.length}`,
          `In library (not linked): ${inLibraryNotLinked.length}`,
          `Can import: ${canImport.length}`,
          `Cannot import: ${cannotImport.length}`,
        ].join("\n"));
        progressWindowManager.showSuccess(pwId, "Analysis complete");
      }

      const summary = `Found ${result.totalReferences} references: ${alreadyLinked.length} already linked, ${inLibraryNotLinked.length} in library but not linked, ${canImport.length} can be imported, ${cannotImport.length} cannot be imported automatically.`;

      return {
        success: true,
        itemId: args.itemId,
        title: itemResult.sourceTitle,
        totalReferences: result.totalReferences,
        alreadyLinked,
        inLibraryNotLinked,
        canImport,
        cannotImport,
        summary,
      };
    } catch (e: any) {
      if (pwId) progressWindowManager.showError(pwId, `Analysis failed: ${e.message}`);
      throw e;
    } finally {
      if (pwId) {
        setTimeout(() => progressWindowManager.close(pwId), 3000);
      }
    }
  },

  /**
   * Step 2: Import missing references — batch import with CrossRef+S2, create dc:relation.
   */
  async importMissingReferences(args: {
    itemId: number;
    references: any[];
    collectionId?: number;
    maxImports?: number;
  }): Promise<any> {
    const sourceItem = await Zotero.Items.getAsync(args.itemId);
    if (!sourceItem) throw new Error(`Item ${args.itemId} not found`);

    const maxImports = Math.min(args.maxImports || 50, 100);
    const refs = args.references.slice(0, maxImports);
    if (refs.length === 0) {
      return { success: true, total: 0, imported: 0, failed: 0, skipped: 0, results: [], summary: "No references to import." };
    }

    const pwId = progressWindowManager.create({
      title: "Importing References",
      canClose: false,
    });
    if (pwId) {
      progressWindowManager.startLoading(pwId);
      progressWindowManager.setProgress(pwId, 0);
    }

    const results: any[] = [];
    let imported = 0;
    let failed = 0;
    let skipped = 0;

    // Deduplicate by DOI
    const seenDois = new Set<string>();
    const uniqueRefs: any[] = [];
    for (const ref of refs) {
      if (ref.doi) {
        const norm = normalizeDOI(ref.doi);
        if (seenDois.has(norm)) continue;
        seenDois.add(norm);
      }
      uniqueRefs.push(ref);
    }

    // Resolve collection: use provided or source item's first collection
    let collectionId = args.collectionId;
    if (!collectionId) {
      const collections = sourceItem.getCollections();
      if (collections.length > 0) {
        collectionId = collections[0];
      }
    }

    const MetadataExtractor = (await import("../../../../../metadata/MetadataExtractor")).default;

    // Pre-load library DOIs for re-check (analyze→import time gap)
    const allDoisInRefs = uniqueRefs.filter((r) => r.doi).map((r) => normalizeDOI(r.doi!));
    const existingDoiMap = allDoisInRefs.length > 0 ? await batchQueryDois(allDoisInRefs) : new Map<string, number>();

    // Track which item keys we've already added relation to (avoid stale sourceItem.relatedItems)
    const addedRelationKeys = new Set<string>(sourceItem.relatedItems || []);

    // Helper: add relation if not already present, using local tracking set
    const addRelationIfNeeded = async (targetItem: any) => {
      if (!targetItem || targetItem.id === sourceItem.id) return false;
      if (addedRelationKeys.has(targetItem.key)) return true;
      await Zotero.DB.executeTransaction(async () => {
        sourceItem.addRelatedItem(targetItem);
        // Use save() not saveTx() — we're already inside executeTransaction
        await sourceItem.save();
      });
      addedRelationKeys.add(targetItem.key);
      return true;
    };

    try {
      for (let i = 0; i < uniqueRefs.length; i++) {
        const ref = uniqueRefs[i];
        const percent = Math.round(((i + 1) / uniqueRefs.length) * 100);
        if (pwId) {
          progressWindowManager.addLines(pwId, `[${i + 1}/${uniqueRefs.length}] ${ref.title || ref.doi || "Importing..."}`);
          progressWindowManager.setProgress(pwId, percent);
        }

        try {
          let doi = ref.doi ? normalizeDOI(ref.doi) : undefined;
          let matchMethod: string | undefined;

          // If DOI exists, check if item already in library (re-check after analyze gap)
          if (doi && existingDoiMap.has(doi)) {
            const existingId = existingDoiMap.get(doi)!;
            if (existingId !== sourceItem.id) {
              const existingItem = Zotero.Items.get(existingId);
              await addRelationIfNeeded(existingItem);
              results.push({ text: ref.text, success: true, itemId: existingId, title: existingItem?.getField("title"), doi: ref.doi, matchMethod: "existing" });
              skipped++;
              continue;
            }
          }

          // Resolve DOI if missing
          if (!doi && ref.title) {
            doi = (await crossrefTitleToDoi(ref.title)) ?? undefined;
            if (doi) {
              matchMethod = "crossref-title";
              // Track resolved DOI to prevent duplicate creation later
              const normResolved = normalizeDOI(doi);
              if (seenDois.has(normResolved)) {
                // Another ref already created this — skip
                results.push({ text: ref.text, success: false, error: "Duplicate DOI resolved", doi });
                skipped++;
                continue;
              }
              seenDois.add(normResolved);
            } else {
              doi = (await s2TitleToDoi(ref.title, ref.year)) ?? undefined;
              if (doi) {
                matchMethod = "s2-title";
                const normResolved = normalizeDOI(doi);
                if (seenDois.has(normResolved)) {
                  results.push({ text: ref.text, success: false, error: "Duplicate DOI resolved", doi });
                  skipped++;
                  continue;
                }
                seenDois.add(normResolved);
              }
            }
          }

          if (!doi) {
            results.push({ text: ref.text, success: false, error: "No DOI found via CrossRef or Semantic Scholar" });
            failed++;
            continue;
          }

          // Re-check after DOI resolution (newly resolved DOI might exist in library)
          const normDoi = normalizeDOI(doi);
          if (existingDoiMap.has(normDoi)) {
            const existingId = existingDoiMap.get(normDoi)!;
            const existingItem = Zotero.Items.get(existingId);
            await addRelationIfNeeded(existingItem);
            results.push({ text: ref.text, success: true, itemId: existingId, title: existingItem?.getField("title"), doi, matchMethod: matchMethod || "existing" });
            skipped++;
            continue;
          }

          // Import via MetadataExtractor
          const metadata = await MetadataExtractor.extract("doi", doi);
          if (!metadata.success) {
            results.push({ text: ref.text, success: false, error: metadata.error || "Failed to extract metadata", doi });
            failed++;
            continue;
          }

          const newItemId = await MetadataExtractor.createItemFromMetadata(metadata, collectionId);
          if (!newItemId) {
            results.push({ text: ref.text, success: false, error: "Failed to create Zotero item", doi });
            failed++;
            continue;
          }

          const newItem = Zotero.Items.get(newItemId);

          // Establish dc:relation
          if (newItem) {
            await addRelationIfNeeded(newItem);
          }

          results.push({
            text: ref.text,
            success: true,
            itemId: newItemId,
            title: newItem?.getField("title") || metadata.title,
            doi,
            matchMethod: matchMethod || "doi",
          });
          imported++;

          // Throttle if we used network resolution
          if (matchMethod) await sleep(500);
        } catch (e: any) {
          results.push({ text: ref.text, success: false, error: e.message });
          failed++;
        }
      }
    } finally {
      if (pwId) {
        if (failed === 0) {
          progressWindowManager.showSuccess(pwId, `Imported ${imported}, skipped ${skipped}`);
        } else {
          progressWindowManager.showWarning(pwId, `Imported ${imported}, skipped ${skipped}, failed ${failed}`);
        }
        setTimeout(() => progressWindowManager.close(pwId), 3000);
      }
    }

    const summary = `Imported ${imported} new references, skipped ${skipped} (already in library), failed ${failed} from ${uniqueRefs.length} total.`;

    return {
      success: true,
      total: uniqueRefs.length,
      imported,
      failed,
      skipped,
      results,
      summary,
    };
  },
};

export default handlers;
