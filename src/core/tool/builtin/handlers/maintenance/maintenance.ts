/** maintenance tool handlers — tag analysis, merging, library stats, health reports. */

const handlers = {

  async tagsAnalyze(args: { libraryID?: number; includeOrphans?: boolean }): Promise<any> {
    const libraryID = args.libraryID ?? 0;
    const includeOrphans = args.includeOrphans ?? true;

    try {
      // 1. Get all tags with counts — exclude attachments (itemTypeID=14) and notes (itemTypeID=1)
      const tagSql = `
        SELECT t.name, COUNT(it.itemID) as count
        FROM tags t
        JOIN itemTags it ON t.tagID = it.tagID
        JOIN items i ON it.itemID = i.itemID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
        GROUP BY t.name
        ORDER BY count DESC
      `;
      const tagRows = await Zotero.DB.queryAsync(tagSql, [libraryID]) as Array<{ name: string; count: number }>;

      // 2. Normalize tags and find similar groups
      const normalize = (tag: string): string => {
        return tag
          .toLowerCase()
          .replace(/[-_\s]+/g, "")
          .trim();
      };

      const normalizedMap = new Map<string, Array<{ name: string; count: number }>>();
      for (const row of tagRows) {
        const norm = normalize(row.name);
        if (!normalizedMap.has(norm)) {
          normalizedMap.set(norm, []);
        }
        normalizedMap.get(norm)!.push(row);
      }

      const similarGroups: Array<{
        canonical: string;
        variants: Array<{ name: string; count: number }>;
        totalItems: number;
      }> = [];

      for (const [, variants] of normalizedMap) {
        if (variants.length > 1) {
          // Pick canonical: the variant with the highest count (most widely used form)
          const sorted = [...variants].sort((a, b) => b.count - a.count);
          similarGroups.push({
            canonical: sorted[0].name,
            variants: sorted,
            totalItems: sorted.reduce((sum, v) => sum + v.count, 0),
          });
        }
      }

      // Sort similar groups by total impact (most items affected first)
      similarGroups.sort((a, b) => b.totalItems - a.totalItems);

      // 3. Find singleton tags (count = 1)
      const singletons: string[] = [];
      for (const row of tagRows) {
        if (row.count === 1) {
          singletons.push(row.name);
        }
      }

      // 4. Detect noisy patterns
      const noisy: string[] = [];
      for (const row of tagRows) {
        const name = row.name;
        // Hex color codes (e.g. #FF5733)
        if (/^#[0-9a-fA-F]{3,8}$/.test(name)) {
          noisy.push(name);
          continue;
        }
        // zotero:// URLs
        if (name.startsWith("zotero://")) {
          noisy.push(name);
          continue;
        }
        // Very long tags (> 50 chars)
        if (name.length > 50) {
          noisy.push(name);
          continue;
        }
      }

      // 5. Build tags list with normalized forms
      const tags = tagRows.map((row) => ({
        name: row.name,
        count: row.count,
        normalized: normalize(row.name),
      }));

      const result: any = {
        totalTags: tagRows.length,
        tags,
        similarGroups,
        singletons,
        noisy,
        timestamp: Date.now(),
      };

      // 6. Optionally include orphan tags (tags not attached to any non-deleted item)
      if (includeOrphans) {
        const orphanSql = `
          SELECT t.name
          FROM tags t
          WHERE t.tagID NOT IN (
            SELECT it.tagID FROM itemTags it
            JOIN items i ON it.itemID = i.itemID
            WHERE NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID) AND i.itemTypeID NOT IN (1, 14)
          )
          AND t.type = 0
        `;
        try {
          const orphanRows = await Zotero.DB.queryAsync(orphanSql) as Array<{ name: string }>;
          result.orphans = orphanRows.map((r) => r.name);
          result.orphanCount = orphanRows.length;
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\handlers\maintenance\maintenance: " + e);
          result.orphans = [];
          result.orphanCount = 0;
        }
      }

      return result;
    } catch (err: any) {
      return {
        error: "tags-analyze-failed",
        message: err?.message || "Failed to analyze tags",
        timestamp: Date.now(),
      };
    }
  },

  async tagsMerge(args: { sourceTags: string[]; targetTag: string; dryRun?: boolean }): Promise<any> {
    const dryRun = args.dryRun ?? true;

    if (!args.sourceTags?.length) {
      return {
        success: false,
        error: "sourceTags must be a non-empty array of tag names",
        timestamp: Date.now(),
      };
    }

    if (!args.targetTag) {
      return {
        success: false,
        error: "targetTag is required",
        timestamp: Date.now(),
      };
    }

    // Don't merge a tag into itself
    const filteredSources = args.sourceTags.filter(
      (t) => t.toLowerCase() !== args.targetTag.toLowerCase()
    );

    if (filteredSources.length === 0) {
      return {
        success: false,
        error: "No source tags to merge (all are the same as targetTag)",
        timestamp: Date.now(),
      };
    }

    // Batch size safety limit
    const MAX_BATCH = 200;
    if (filteredSources.length > MAX_BATCH) {
      return {
        success: false,
        error: `Too many source tags (${filteredSources.length}). Maximum is ${MAX_BATCH} per operation.`,
        timestamp: Date.now(),
      };
    }

    const merged: Array<{
      sourceTag: string;
      targetTag: string;
      affectedItems: number;
      error?: string;
    }> = [];

    try {
      for (const sourceTag of filteredSources) {
        try {
          if (dryRun) {
            // Count items that would be affected
            const countSql = `
              SELECT COUNT(DISTINCT it.itemID) as count
              FROM itemTags it
              JOIN items i ON it.itemID = i.itemID
              JOIN tags t ON it.tagID = t.tagID
              WHERE t.name = ?
                AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
                AND i.itemTypeID NOT IN (1, 14)
            `;
            const rows = await Zotero.DB.queryAsync(countSql, [sourceTag]) as Array<{ count: number }>;
            const count = rows[0]?.count ?? 0;
            merged.push({
              sourceTag,
              targetTag: args.targetTag,
              affectedItems: count,
            });
          } else {
            // Use Zotero's native tag rename API — it handles all item
            // associations atomically. Tags are PER-LIBRARY: the same name
            // can exist in the user library and in group libraries, so
            // rename in EVERY library holding the tag (a LIMIT 1 here used
            // to silently skip the others).
            const libSql = `
              SELECT DISTINCT i.libraryID
              FROM itemTags it
              JOIN items i ON it.itemID = i.itemID
              JOIN tags t ON it.tagID = t.tagID
              WHERE t.name = ?
                AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
            `;
            const libRows = await Zotero.DB.queryAsync(libSql, [sourceTag]) as Array<{ libraryID: number }>;
            const tagLibIDs = libRows.map((r) => r.libraryID);
            if (tagLibIDs.length === 0) {
              throw new Error(`Tag '${sourceTag}' not found`);
            }

            // Count items before rename
            const countSql = `
              SELECT COUNT(DISTINCT it.itemID) as count
              FROM itemTags it
              JOIN items i ON it.itemID = i.itemID
              JOIN tags t ON it.tagID = t.tagID
              WHERE t.name = ?
                AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
            `;
            const countRows = await Zotero.DB.queryAsync(countSql, [sourceTag]) as Array<{ count: number }>;
            const affectedItems = countRows[0]?.count ?? 0;

            for (const libID of tagLibIDs) {
              await Zotero.Tags.rename(libID, sourceTag, args.targetTag);
            }

            merged.push({
              sourceTag,
              targetTag: args.targetTag,
              affectedItems,
            });
          }
        } catch (tagErr: any) {
          merged.push({
            sourceTag,
            targetTag: args.targetTag,
            affectedItems: 0,
            error: tagErr?.message || "Failed to merge this tag",
          });
        }
      }

      const totalAffected = merged.reduce((sum, m) => sum + m.affectedItems, 0);
      const errors = merged.filter((m) => m.error);

      return {
        success: errors.length === 0,
        dryRun,
        merged,
        totalAffected,
        totalSources: filteredSources.length,
        errors: errors.length > 0 ? errors : undefined,
        timestamp: Date.now(),
      };
    } catch (err: any) {
      return {
        success: false,
        error: "tags-merge-failed",
        message: err?.message || "Failed to merge tags",
        dryRun,
        merged,
        timestamp: Date.now(),
      };
    }
  },

  async libraryGetStats(args: { libraryID?: number }): Promise<any> {
    const libraryID = args.libraryID ?? 0;

    try {
      // 1. Total items count (exclude notes=1 and attachments=14)
      const totalSql = `
        SELECT COUNT(*) as count
        FROM items i
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
      `;
      const totalRows = await Zotero.DB.queryAsync(totalSql, [libraryID]) as Array<{ count: number }>;
      const totalItems = totalRows[0]?.count ?? 0;

      // 2. Items by type
      const typeSql = `
        SELECT it.typeName, COUNT(*) as count
        FROM items i
        JOIN itemTypes it ON i.itemTypeID = it.itemTypeID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
        GROUP BY it.typeName
        ORDER BY count DESC
      `;
      const typeRows = await Zotero.DB.queryAsync(typeSql, [libraryID]) as Array<{ typeName: string; count: number }>;

      // 3. Year distribution (last 10 years)
      const currentYear = new Date().getFullYear();
      const yearSql = `
        SELECT
          CAST(substr(idv.value, 1, 4) AS INTEGER) as year,
          COUNT(*) as count
        FROM items i
        JOIN itemData id ON i.itemID = id.itemID
        JOIN fields f ON id.fieldID = f.fieldID
        JOIN itemDataValues idv ON id.valueID = idv.valueID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND f.fieldName = 'date'
          AND substr(idv.value, 1, 4) GLOB '[0-9][0-9][0-9][0-9]'
          AND CAST(substr(idv.value, 1, 4) AS INTEGER) >= ?
        GROUP BY year
        ORDER BY year DESC
      `;
      const yearRows = await Zotero.DB.queryAsync(yearSql, [libraryID, currentYear - 9]) as Array<{ year: number; count: number }>;

      // 4. Items with/without DOI, abstract, PDF
      const doiSql = `
        SELECT COUNT(*) as count
        FROM items i
        JOIN itemData id ON i.itemID = id.itemID
        JOIN itemDataValues idv ON id.valueID = idv.valueID
        JOIN fields f ON id.fieldID = f.fieldID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND f.fieldName = 'DOI'
          AND idv.value != ''
      `;
      const doiRows = await Zotero.DB.queryAsync(doiSql, [libraryID]) as Array<{ count: number }>;
      const itemsWithDOI = doiRows[0]?.count ?? 0;

      const abstractSql = `
        SELECT COUNT(*) as count
        FROM items i
        JOIN itemData id ON i.itemID = id.itemID
        JOIN itemDataValues idv ON id.valueID = idv.valueID
        JOIN fields f ON id.fieldID = f.fieldID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND f.fieldName = 'abstractNote'
          AND idv.value != ''
      `;
      const abstractRows = await Zotero.DB.queryAsync(abstractSql, [libraryID]) as Array<{ count: number }>;
      const itemsWithAbstract = abstractRows[0]?.count ?? 0;

      // PDF count: items that have at least one imported attachment
      const pdfSql = `
        SELECT COUNT(DISTINCT ia.parentItemID) as count
        FROM itemAttachments ia
        JOIN items i ON ia.parentItemID = i.itemID
        WHERE i.libraryID = ?
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND ia.contentType = 'application/pdf'
          AND ia.linkMode IN (0, 1)
      `;
      const pdfRows = await Zotero.DB.queryAsync(pdfSql, [libraryID]) as Array<{ count: number }>;
      const itemsWithPDF = pdfRows[0]?.count ?? 0;

      // 5. Collection coverage (items in at least one collection)
      const collCovSql = `
        SELECT COUNT(DISTINCT ci.itemID) as count
        FROM collectionItems ci
        JOIN items i ON ci.itemID = i.itemID
        WHERE i.libraryID = ?
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND i.itemTypeID NOT IN (1, 14)
      `;
      const collCovRows = await Zotero.DB.queryAsync(collCovSql, [libraryID]) as Array<{ count: number }>;
      const itemsInCollections = collCovRows[0]?.count ?? 0;

      // 6. Total tags and collections counts
      const tagCountSql = `
        SELECT COUNT(DISTINCT t.name) as count
        FROM tags t
        JOIN itemTags it ON t.tagID = it.tagID
        JOIN items i ON it.itemID = i.itemID
        WHERE i.libraryID = ?
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND i.itemTypeID NOT IN (1, 14)
      `;
      const tagCountRows = await Zotero.DB.queryAsync(tagCountSql, [libraryID]) as Array<{ count: number }>;
      const totalTags = tagCountRows[0]?.count ?? 0;

      const collCountSql = `
        SELECT COUNT(*) as count
        FROM collections c
        WHERE c.libraryID = ? AND NOT EXISTS (SELECT 1 FROM deletedCollections dc WHERE dc.collectionID = c.collectionID)
      `;
      const collCountRows = await Zotero.DB.queryAsync(collCountSql, [libraryID]) as Array<{ count: number }>;
      const totalCollections = collCountRows[0]?.count ?? 0;

      // 7. Top 10 authors by paper count
      const authorSql = `
        SELECT c.lastName, c.firstName, COUNT(*) as count
        FROM creators c
        JOIN itemCreators ic ON c.creatorID = ic.creatorID
        JOIN items i ON ic.itemID = i.itemID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND ic.orderIndex = 0
        GROUP BY c.creatorID
        ORDER BY count DESC
        LIMIT 10
      `;
      const authorRows = await Zotero.DB.queryAsync(authorSql, [libraryID]) as Array<{
        lastName: string;
        firstName: string;
        count: number;
      }>;

      // 8. Top 10 journals / publications by paper count
      const journalSql = `
        SELECT idv.value as journal, COUNT(*) as count
        FROM items i
        JOIN itemData id ON i.itemID = id.itemID
        JOIN itemDataValues idv ON id.valueID = idv.valueID
        JOIN fields f ON id.fieldID = f.fieldID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND f.fieldName = 'publicationTitle'
          AND idv.value != ''
        GROUP BY idv.value
        ORDER BY count DESC
        LIMIT 10
      `;
      const journalRows = await Zotero.DB.queryAsync(journalSql, [libraryID]) as Array<{
        journal: string;
        count: number;
      }>;

      return {
        totalItems,
        itemsByType: typeRows.map((r) => ({ type: r.typeName, count: r.count })),
        yearDistribution: yearRows.map((r) => ({ year: r.year, count: r.count })),
        metadata: {
          itemsWithDOI,
          itemsWithoutDOI: totalItems - itemsWithDOI,
          itemsWithAbstract,
          itemsWithoutAbstract: totalItems - itemsWithAbstract,
          itemsWithPDF,
          itemsWithoutPDF: totalItems - itemsWithPDF,
        },
        collectionCoverage: {
          itemsInCollections,
          itemsNotInCollections: totalItems - itemsInCollections,
          coveragePercent: totalItems > 0
            ? Math.round((itemsInCollections / totalItems) * 100)
            : 0,
        },
        totalTags,
        totalCollections,
        topAuthors: authorRows.map((r) => ({
          name: [r.lastName, r.firstName].filter(Boolean).join(", "),
          count: r.count,
        })),
        topJournals: journalRows.map((r) => ({
          name: r.journal,
          count: r.count,
        })),
        timestamp: Date.now(),
      };
    } catch (err: any) {
      return {
        error: "library-stats-failed",
        message: err?.message || "Failed to get library stats",
        timestamp: Date.now(),
      };
    }
  },

  async libraryHealthReport(args: { libraryID?: number; skipRetraction?: boolean }): Promise<any> {
    const libraryID = args.libraryID ?? 0;
    const _skipRetraction = args.skipRetraction ?? true;

    try {
      // 1. Gather library stats
      const statsResult = await this.libraryGetStats({ libraryID });
      if (statsResult.error) {
        return {
          error: "health-report-failed",
          message: "Could not gather library stats: " + (statsResult.message || "unknown error"),
          timestamp: Date.now(),
        };
      }
      const stats = statsResult;

      const totalItems = stats.totalItems;
      if (totalItems === 0) {
        return {
          scores: { completeness: 100, consistency: 100, organization: 100, integrity: 100, overall: 100 },
          stats,
          suggestions: ["Your library is empty. Start by importing some papers!"],
          timestamp: Date.now(),
        };
      }

      // 2. Count duplicates (by normalized title)
      const dupSql = `
        SELECT LOWER(TRIM(idv.value)) as normTitle, COUNT(*) as count
        FROM items i
        JOIN itemData id ON i.itemID = id.itemID
        JOIN itemDataValues idv ON id.valueID = idv.valueID
        JOIN fields f ON id.fieldID = f.fieldID
        WHERE i.libraryID = ?
          AND i.itemTypeID NOT IN (1, 14)
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND f.fieldName = 'title'
          AND idv.value != ''
        GROUP BY normTitle
        HAVING count > 1
        ORDER BY count DESC
      `;
      const dupRows = await Zotero.DB.queryAsync(dupSql, [libraryID]) as Array<{
        normTitle: string;
        count: number;
      }>;
      const duplicateGroups = dupRows.length;
      const duplicateItems = dupRows.reduce((sum, r) => sum + r.count, 0);

      // 3. Compute health scores

      // --- Completeness (0-100) ---
      // Weighted: DOI=30%, Abstract=35%, PDF=35%
      const doiPercent = stats.metadata.itemsWithDOI / totalItems;
      const abstractPercent = stats.metadata.itemsWithAbstract / totalItems;
      const pdfPercent = stats.metadata.itemsWithPDF / totalItems;
      const completeness = Math.round(
        doiPercent * 30 + abstractPercent * 35 + pdfPercent * 35
      );

      // --- Consistency (0-100) ---
      // Based on tag hygiene: penalize similar tag groups and singletons
      const tagAnalysis = await this.tagsAnalyze({ libraryID, includeOrphans: false });
      let consistency = 100;
      if (tagAnalysis.totalTags > 0) {
        const similarRatio = tagAnalysis.similarGroups
          ? (tagAnalysis.similarGroups as Array<{ totalItems: number }>).reduce(
              (sum: number, g: any) => sum + g.totalItems, 0
            ) / (tagAnalysis.totalTags * 5) // normalized by average tag usage
          : 0;
        const singletonRatio = (tagAnalysis.singletons?.length ?? 0) / tagAnalysis.totalTags;
        // Each ratio reduces score; cap penalties
        const similarPenalty = Math.min(similarRatio * 100, 30);
        const singletonPenalty = Math.min(singletonRatio * 50, 30);
        consistency = Math.max(0, Math.round(100 - similarPenalty - singletonPenalty));
      }

      // --- Organization (0-100) ---
      // % of items in at least one collection
      const organization = stats.collectionCoverage.coveragePercent;

      // --- Integrity (0-100) ---
      // Deduct for duplicates and broken attachments
      let integrity = 100;
      const dupRatio = duplicateItems / totalItems;
      integrity -= Math.min(dupRatio * 200, 40); // Each duplicate pair costs up to 40 points

      // Check broken attachments (linked files that may be missing)
      const brokenSql = `
        SELECT COUNT(*) as count
        FROM itemAttachments ia
        JOIN items i ON ia.itemID = i.itemID
        WHERE i.libraryID = ?
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
          AND ia.linkMode = 2
          AND ia.contentType = 'application/pdf'
          AND (ia.path IS NULL OR ia.path = '')
      `;
      try {
        const brokenRows = await Zotero.DB.queryAsync(brokenSql, [libraryID]) as Array<{ count: number }>;
        const brokenCount = brokenRows[0]?.count ?? 0;
        integrity -= Math.min(brokenCount * 2, 20);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\maintenance\maintenance: " + e);
        // If the query fails, don't penalize
      }

      integrity = Math.max(0, Math.round(integrity));

      // --- Overall score (weighted average) ---
      const overall = Math.round(
        completeness * 0.30 +
        consistency * 0.20 +
        organization * 0.25 +
        integrity * 0.25
      );

      // 4. Generate improvement suggestions (top 3)
      const suggestions: string[] = [];

      // Find the weakest dimension
      const dimensions = [
        { name: "completeness", score: completeness },
        { name: "consistency", score: consistency },
        { name: "organization", score: organization },
        { name: "integrity", score: integrity },
      ].sort((a, b) => a.score - b.score);

      for (const dim of dimensions) {
        if (dim.score >= 90) continue;
        if (suggestions.length >= 3) break;

        switch (dim.name) {
          case "completeness":
            if (stats.metadata.itemsWithoutDOI > 0) {
              suggestions.push(
                `Metadata: ${stats.metadata.itemsWithoutDOI} items (${Math.round(stats.metadata.itemsWithoutDOI / totalItems * 100)}%) are missing DOIs. Enriching metadata would raise completeness by ~${Math.round(30 * stats.metadata.itemsWithoutDOI / totalItems)} points.`
              );
            } else if (stats.metadata.itemsWithoutAbstract > 0) {
              suggestions.push(
                `Abstracts: ${stats.metadata.itemsWithoutAbstract} items are missing abstracts. Abstract retrieval would improve completeness by ~${Math.round(35 * stats.metadata.itemsWithoutAbstract / totalItems)} points.`
              );
            } else if (stats.metadata.itemsWithoutPDF > 0) {
              suggestions.push(
                `PDFs: ${stats.metadata.itemsWithoutPDF} items lack PDF attachments. Downloading PDFs would boost completeness by ~${Math.round(35 * stats.metadata.itemsWithoutPDF / totalItems)} points.`
              );
            }
            break;
          case "consistency":
            if (tagAnalysis.similarGroups?.length > 0) {
              suggestions.push(
                `Tags: Found ${tagAnalysis.similarGroups.length} similar tag groups. Merging them would improve consistency by consolidating ${(tagAnalysis.similarGroups as Array<{ totalItems: number }>).reduce((s: number, g: any) => s + g.totalItems, 0)} tagged items.`
              );
            } else if ((tagAnalysis.singletons?.length ?? 0) > 5) {
              suggestions.push(
                `Tags: ${tagAnalysis.singletons.length} tags are used on only 1 item. Consider cleaning up singleton tags to improve consistency.`
              );
            }
            break;
          case "organization":
            if (stats.collectionCoverage.itemsNotInCollections > 0) {
              suggestions.push(
                `Collections: ${stats.collectionCoverage.itemsNotInCollections} items (${100 - organization}%) are not in any collection. Organizing them would improve your collection coverage.`
              );
            }
            break;
          case "integrity":
            if (duplicateGroups > 0) {
              suggestions.push(
                `Duplicates: Found ${duplicateGroups} duplicate groups (${duplicateItems} items). Merging duplicates would improve integrity by ~${Math.min(Math.round(dupRatio * 200), 40)} points.`
              );
            }
            break;
        }
      }

      if (suggestions.length === 0) {
        suggestions.push("Your library is in excellent shape! No immediate improvements needed.");
      }

      return {
        scores: {
          completeness,
          consistency,
          organization,
          integrity,
          overall,
        },
        stats,
        duplicates: {
          groups: duplicateGroups,
          items: duplicateItems,
          topGroups: dupRows.slice(0, 5).map((r) => ({
            normalizedTitle: r.normTitle,
            count: r.count,
          })),
        },
        tagAnalysis: {
          totalTags: tagAnalysis.totalTags,
          similarGroups: tagAnalysis.similarGroups?.length ?? 0,
          singletons: tagAnalysis.singletons?.length ?? 0,
          noisy: tagAnalysis.noisy?.length ?? 0,
        },
        suggestions,
        timestamp: Date.now(),
      };
    } catch (err: any) {
      return {
        error: "health-report-failed",
        message: err?.message || "Failed to generate health report",
        timestamp: Date.now(),
      };
    }
  },

  /**
   * AI Usage Report (X2 provenance) — scan the library for notes tagged
   * `leadero-ai-generated` and produce a structured AI-usage declaration.
   *
   * Increasingly required by journals/grants. Returns the count of AI-
   * generated notes, their parent items, and a ready-to-paste markdown
   * declaration summarizing AI usage in the library.
   */
  async aiUsageReport(args: { libraryID?: number }): Promise<any> {
    const libraryID = args.libraryID ?? 0;
    try {
      const { LEADERO_AI_TAG } = await import("../../../../../modules/noteTemplate");

      // Find all notes carrying the AI-generated tag.
      const tag = Zotero.Tags.getID(LEADERO_AI_TAG);
      if (!tag) {
        return {
          success: true,
          count: 0,
          notes: [],
          declaration: "No AI-generated notes found in this library.",
          timestamp: Date.now(),
        };
      }

      // Get all items linked to this tag that are notes.
      const taggedItemIDs = await Zotero.Tags.getTagItems(libraryID, tag);
      const notes: Array<{ noteId: number; parentItemId?: number; parentTitle?: string; snippet: string }> = [];

      for (const id of taggedItemIDs) {
        const item = await Zotero.Items.getAsync(id);
        if (!item || item.itemType !== 'note') continue;
        const parent = item.parentItem;
        const content = item.getNote() || '';
        // Strip HTML for a plain-text snippet.
        const snippet = content.replace(/<[^>]+>/g, '').trim().slice(0, 120);
        notes.push({
          noteId: id,
          parentItemId: parent ? parent.id : undefined,
          parentTitle: parent ? (parent.getField('title') || '') : undefined,
          snippet,
        });
      }

      // Build a markdown declaration suitable for journal submissions.
      const lines: string[] = [
        '## AI Usage Declaration',
        '',
        `This Zotero library contains **${notes.length} note(s)** generated or assisted by AI (via Leadero).`,
        '',
      ];
      if (notes.length > 0) {
        lines.push('The following notes were produced with AI assistance:');
        lines.push('');
        for (const n of notes.slice(0, 50)) {
          const ref = n.parentTitle ? ` (on: ${n.parentTitle})` : '';
          lines.push(`- Note #${n.noteId}${ref}`);
        }
        if (notes.length > 50) {
          lines.push(`- ... and ${notes.length - 50} more`);
        }
        lines.push('');
        lines.push('All AI-generated content was reviewed by the researcher. AI was used for summarization, keyword extraction, and structured note creation — not for fabricating citations or data.');
      }

      return {
        success: true,
        count: notes.length,
        notes,
        declaration: lines.join('\n'),
        timestamp: Date.now(),
      };
    } catch (e: any) {
      return {
        success: false,
        error: `AI usage report failed: ${e.message}`,
        timestamp: Date.now(),
      };
    }
  },

};

export default handlers;
