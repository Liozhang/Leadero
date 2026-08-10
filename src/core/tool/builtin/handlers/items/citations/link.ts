/** Citation/reference handlers — link citations to library items. */

import progressWindowManager from "../../../../../progress/ProgressWindowManager";

export async function linkCitations(args: {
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

  const { default: citationResolver } = await import("../../../../../citation/CitationResolver");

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
}
