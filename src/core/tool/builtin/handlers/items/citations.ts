/** Citation/reference handlers: resolve, link, analyze, import missing. */

import progressWindowManager from "../../../../progress/ProgressWindowManager";
import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { sleep } from "../../../../../utils/sleep";
import { SQLITE_MAX_VARIABLES } from "../../../../../utils/constants";

function normalizeDOI(doi: string): string {
  return doi.replace(/^https?:\/\/doi\.org\//i, "").trim().toLowerCase();
}

// ── Shared Helpers ─────────────────────────────────────────────

/**
 * DOI SQL batch query — returns Map<normalizedDoi, itemId>.
 * Respects SQLite IN clause limit (≤ 999).
 */
async function batchQueryDois(dois: string[]): Promise<Map<string, number>> {
  const doiToItemId = new Map<string, number>();
  const uniqueDois = [...new Set(dois.map(normalizeDOI))];
  for (let i = 0; i < uniqueDois.length; i += SQLITE_MAX_VARIABLES) {
    const batch = uniqueDois.slice(i, i + SQLITE_MAX_VARIABLES);
    const ph = batch.map(() => "?").join(",");
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT I.itemID, LOWER(IDV.value) AS doi FROM itemData ID
         JOIN itemDataValues IDV ON ID.valueID = IDV.valueID
         JOIN items I ON I.itemID = ID.itemID
         JOIN fields F ON ID.fieldID = F.fieldID
         WHERE F.fieldName = 'DOI' AND LOWER(IDV.value) IN (${ph})`,
        batch,
      );
      for (const row of rows as unknown[]) {
        doiToItemId.set((row as any).doi, (row as any).itemID);
      }
    } catch {
      // SQL not available — skip
    }
  }
  return doiToItemId;
}

/**
 * CrossRef title→DOI search with 2 retries + exponential backoff.
 * Returns DOI string or null.
 */
async function crossrefTitleToDoi(title: string): Promise<string | null> {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const cxUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(title)}&rows=1&sort=relevance`;
      const cxResp = await Zotero.HTTP.request("GET", cxUrl, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 15000,
        errorDelayMax: 0,
      } as any);
      const cxData = JSON.parse(cxResp.responseText ?? "");
      const cxItems = cxData.message?.items || [];
      if (cxItems.length > 0 && cxItems[0].DOI) {
        return cxItems[0].DOI;
      }
      return null;
    } catch {
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  return null;
}

/**
 * Semantic Scholar title→DOI fallback.
 * Returns DOI string or null.
 */
async function s2TitleToDoi(title: string, year?: string): Promise<string | null> {
  try {
    const { getPref } = await import("../../../../../utils/prefs");
    const ssKey = getPref("apis.semanticScholar.apiKey") as string;
    let url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&limit=1&fields=externalIds`;
    if (year) url += `&year=${encodeURIComponent(year)}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...LEADERO_HTTP_HEADERS,
    };
    if (ssKey) headers["x-api-key"] = ssKey;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers,
      timeout: 15000,
      errorDelayMax: 0,
    } as any);

    if (resp.status === 429) return null;

    const data = JSON.parse(resp.responseText ?? "");
    const papers = data.data || [];
    if (papers.length > 0 && papers[0].externalIds?.DOI) {
      return papers[0].externalIds.DOI;
    }
    return null;
  } catch {
    return null;
  }
}

// ── Handlers ─────────────────────────────────────────────────

const citations = {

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
    const { default: doiIndex } = await import("../../../../citation/DOIIndex");
    const { default: resolver } = await import("../../../../citation/CitationResolver");
    const relMgr = (await import("../../../../relations/RelationManager")).default;
    const { RelationType } = await import("../../../../relations/RelationManager");
    const { default: referenceExtractor } = await import("../../../../citation/ReferenceExtractor");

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
      } catch {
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
    const { default: referenceExtractor } = await import("../../../../citation/ReferenceExtractor");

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

  async linkCitations(args: {
    itemId?: number;
    collectionId?: number;
    dryRun?: boolean;
    mode?: "link" | "analyze";
  }): Promise<any> {
    const dryRun = args.dryRun ?? false;
    const isAnalyzeMode = args.mode === "analyze";

    // Resolve items to process
    let itemIds: number[];
    if (args.itemId) {
      const item = await Zotero.Items.getAsync(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      itemIds = [item.id];
    } else if (args.collectionId) {
      const coll = await Zotero.Collections.getAsync(args.collectionId);
      if (!coll) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = coll.getChildItems()
        .map((i: any) => i.id || i)
        .filter((id: number) => {
          const it = Zotero.Items.get(id);
          return it && !it.isNote() && !it.isAttachment();
        });
    } else {
      throw new Error("Either itemId or collectionId is required");
    }

    const { default: citationResolver } = await import("../../../../citation/CitationResolver");

    const allResults: any[] = [];
    let totalReferences = 0;
    let referencesWithDOI = 0;
    let doiMatched = 0;
    let titleMatched = 0;
    const _titleSkipped = 0;
    let totalLinked = 0;
    let totalUnmatched = 0;

    for (const sourceId of itemIds) {
      const sourceItem = Zotero.Items.get(sourceId);
      if (!sourceItem) continue;

      // Extract references using CitationResolver (analyzePdf + extractReferences)
      const { references } = await citationResolver.extractReferencesFromPDF(sourceId);
      totalReferences += references.length;

      const links: any[] = [];
      const unmatched: any[] = [];

      for (const ref of references) {
        if (ref.doi) referencesWithDOI++;

        // Match using CitationResolver's 3-tier strategy
        const match = citationResolver.matchReferenceLocally(ref);
        if (!match || match.itemId === sourceId) {
          unmatched.push({ text: ref.text, doi: ref.doi, title: ref.title, year: ref.year, authors: ref.authors });
          totalUnmatched++;
          continue;
        }

        const targetItem = Zotero.Items.get(match.itemId);
        if (!targetItem) {
          unmatched.push({ text: ref.text, doi: ref.doi, title: ref.title });
          totalUnmatched++;
          continue;
        }

        const isNew = !sourceItem.relatedItems.includes(targetItem.key);
        const matchMethod = ref.doi ? "doi" : "title";
        links.push({
          referenceText: ref.text,
          matchMethod,
          doi: ref.doi,
          title: ref.title,
          year: ref.year,
          targetItemId: match.itemId,
          targetTitle: targetItem.getField("title"),
          confidence: match.confidence,
          isNew,
        });
        if (ref.doi) doiMatched++;
        else titleMatched++;
      }

      // --- Apply relations (in transaction) ---
      if (!isAnalyzeMode && !dryRun && links.length > 0) {
        await Zotero.DB.executeTransaction(async () => {
          for (const link of links) {
            if (!link.isNew) continue;
            const target = Zotero.Items.get(link.targetItemId);
            if (target) {
              sourceItem.addRelatedItem(target);
            }
          }
          // Use save() not saveTx() — we're already inside executeTransaction
          await sourceItem.save();
        });
        totalLinked += links.filter((l) => l.isNew).length;
      }

      allResults.push({
        sourceItemId: sourceId,
        sourceTitle: sourceItem.getField("title"),
        links,
        unmatched,
      });
    }

    const matched = doiMatched + titleMatched;
    const summary = isAnalyzeMode
      ? `Analyzed ${totalReferences} references (${referencesWithDOI} with DOI). Matched ${matched} in library, ${totalUnmatched} not found.`
      : dryRun
        ? `[dry-run] Found ${totalReferences} references (${referencesWithDOI} with DOI). Matched ${matched} in library. No relations created.`
        : `Linked ${totalLinked}/${matched} matched references from ${totalReferences} total (${referencesWithDOI} with DOI, ${titleMatched} by title).`;
    return {
      success: true,
      summary,
      processed: itemIds.length,
      totalReferences,
      referencesWithDOI,
      doiMatched,
      titleMatched,
      matched,
      linked: totalLinked,
      totalUnmatched,
      results: allResults,
    };
  },

  // ── Two-Step Reference Import Pipeline ──────────────────────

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
      const result = await this.linkCitations({ itemId: args.itemId, mode: "analyze" });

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

    const MetadataExtractor = (await import("../../../../metadata/MetadataExtractor")).default;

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
          let doi = ref.doi ? normalizeDOI(ref.doi!) : undefined;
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

export default citations;
