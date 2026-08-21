/** Analysis handlers — journal recommendation and metrics. */

// ==================== Journal Helpers ====================

async function analyzeLibraryJournals(): Promise<Array<{ journal: string; count: number }>> {
  const journalCount = new Map<string, number>();
  try {
    const search = new Zotero.Search();
    // Scope to the user library — unscoped searches span all group
    // libraries too (search.js:1333).
    (search as any).libraryID = (Zotero as any).Libraries.userLibraryID;
    search.addCondition("itemType", "is", "journalArticle");
    const ids = await search.search();
    for (const id of ids) {
      // getAsync: search IDs can be registered-but-unloaded (sync get throws)
      const item = await Zotero.Items.getAsync(id);
      if (item) {
        const pub = item.getField("publicationTitle");
        if (pub) {
          journalCount.set(pub, (journalCount.get(pub) ?? 0) + 1);
        }
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\journals: " + e);
    // Search may fail in some contexts
  }
  return Array.from(journalCount.entries())
    .map(([journal, count]) => ({ journal, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}

async function getJournalStats(
  journalName: string,
): Promise<{ totalPapers: number; topTopics: string[]; yearRange: string }> {
  const topTopics: string[] = [];
  const years: number[] = [];
  let totalPapers = 0;

  try {
    const search = new Zotero.Search();
    // Scope to the user library — unscoped searches span all group
    // libraries too (search.js:1333).
    (search as any).libraryID = (Zotero as any).Libraries.userLibraryID;
    search.addCondition("itemType", "is", "journalArticle");
    search.addCondition("publicationTitle", "is", journalName);
    const ids = await search.search();
    totalPapers = ids.length;

    const tagCount = new Map<string, number>();
    for (const id of ids) {
      // getAsync: search IDs can be registered-but-unloaded (sync get throws)
      const item = await Zotero.Items.getAsync(id);
      if (item) {
        const dateStr = item.getField("date") || "";
        const year = parseInt(dateStr.match(/\d{4}/)?.[0] || "0", 10);
        if (year > 0) years.push(year);
        for (const t of item.getTags()) {
          const tag = (t as any).tag || t;
          tagCount.set(tag, (tagCount.get(tag) ?? 0) + 1);
        }
      }
    }

    topTopics.push(
      ...Array.from(tagCount.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([tag]) => tag),
    );
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\journals: " + e);
    // Search may fail
  }

  const minYear = years.length > 0 ? Math.min(...years) : 0;
  const maxYear = years.length > 0 ? Math.max(...years) : 0;

  return {
    totalPapers,
    topTopics,
    yearRange: minYear > 0 ? `${minYear}-${maxYear}` : "N/A",
  };
}

async function getJournalMetrics(args: {
  journalName: string;
  issn?: string;
}): Promise<any> {
  const { journalName, issn } = args;
  if (!journalName && !issn) {
    return { error: "journalName or issn is required" };
  }

  const result: {
    journalName: string;
    jcr?: Record<string, any>;
    cass?: Record<string, any>;
    warnings?: Array<Record<string, any>>;
  } = { journalName: journalName || "" };

  // JCR lookup
  try {
    const jcrStore = (await import("../../../../data/JCRStore")).default;
    const jcrRecord = await jcrStore.lookup(
      issn ? { issn } : { journalName },
    );
    if (jcrRecord) {
      result.jcr = {
        year: jcrRecord.jcr_year,
        jif: jcrRecord.jif,
        fiveYearJif: jcrRecord.five_year_jif,
        jifQuartile: jcrRecord.jif_quartile,
        jifRank: jcrRecord.jif_rank,
        jci: jcrRecord.jci,
        totalCites: jcrRecord.total_cites,
        totalArticles: jcrRecord.total_articles,
      };
      if (!result.journalName) result.journalName = jcrRecord.journal_name;
    }
  } catch (e) {     Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\journals: " + e);  /* JCR store may not be available */ }

  // CASS lookup
  try {
    const cassStore = (await import("../../../../data/CASSStore")).default;
    const cassRecord = await cassStore.lookup(
      issn ? { issn } : { journalName },
    );
    if (cassRecord) {
      result.cass = {
        year: cassRecord.cass_year,
        majorCategory: cassRecord.major_category,
        majorCategoryEn: cassRecord.major_category_en,
        majorQuartile: cassRecord.major_quartile,
        majorRank: cassRecord.major_rank,
        majorTotal: cassRecord.major_total,
        isTop: cassRecord.is_top,
        isReview: cassRecord.is_review,
        isOA: cassRecord.is_oa,
        minorCategories: cassRecord.minor_categories,
      };
      if (!result.journalName) result.journalName = cassRecord.journal_name;
    }
  } catch (e) {     Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\journals: " + e);  /* CASS store may not be available */ }

  // Warning lookup
  try {
    const warningStore = (await import("../../../../data/WarningListStore")).default;
    const warnings = await warningStore.lookup(result.journalName);
    if (warnings.length > 0) {
      result.warnings = warnings.map((w: { warning_year: number; warning_level: string | null; warning_level_en: string | null; warning_reason: string | null; warning_reason_en: string | null }) => ({
        year: w.warning_year,
        level: w.warning_level,
        levelEn: w.warning_level_en,
        reason: w.warning_reason,
        reasonEn: w.warning_reason_en,
      }));
    }
  } catch (e) {     Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\journals: " + e);  /* Warning store may not be available */ }

  return result;
}

// ==================== Handlers ====================

const handlers = {
  async recommendJournals(args: {
    itemId: number;
    field?: string;
    openAccess?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const tags = (item.getTags() || []).map((t: any) => t.tag).join(", ");
    const doi = item.getField("DOI") || "";

    const libraryJournals = await analyzeLibraryJournals();

    return {
      itemId: args.itemId,
      paperTitle: title,
      abstract: abstract.slice(0, 800),
      tags,
      doi,
      field: args.field || "",
      openAccess: args.openAccess || false,
      libraryJournals,
      instruction:
        "Based on this paper's topic, methodology, and scope, recommend 5 suitable journals for submission. " +
        "Consider the user's library journal distribution as context for their research area. " +
        (args.openAccess ? "Prioritize open access journals. " : "") +
        (args.field ? `Field: ${args.field}. ` : "") +
        'Respond with a ranked list: [{"journal":"...","reason":"...","fitScore":0.9,"openAccess":true}].',
    };
  },

  async analyzeJournalFit(args: {
    itemId: number;
    journalName: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const journalStats = await getJournalStats(args.journalName);

    return {
      itemId: args.itemId,
      paperTitle: title,
      abstract: abstract.slice(0, 600),
      journalName: args.journalName,
      journalStats,
      instruction:
        `Analyze the fit between this paper and the journal "${args.journalName}". ` +
        "Evaluate scope match, methodology alignment, audience fit, and novelty contribution. " +
        "Provide a fit score (0-1), list strengths and concerns, and give a recommendation.",
    };
  },

  // Previously module-local and unreachable from the registry — the
  // get-journal-metrics tool definition dispatched here but the function was
  // never exported, so every call failed with "No handler for tool".
  getJournalMetrics,
};

export default handlers;
