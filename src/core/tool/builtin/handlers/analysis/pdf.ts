/** Analysis handlers — PDF structure / tables / format review / journal metrics. */

// ==================== PDF Helpers ====================

async function parsePaperStructureImpl(args: {
  itemId: number;
  sections?: string[];
}): Promise<any> {
  const item = await Zotero.Items.getAsync(args.itemId);
  if (!item) throw new Error(`Item ${args.itemId} not found`);

  const { default: AICache, CacheKeys } = await import("../../../../cache/AICache");

  // Check cache
  const cached = await AICache.get<any>(CacheKeys.paperStructure(args.itemId, "heading"));
  if (cached) return cached;

  // Get markdown content (reuse ContextBudgetManager priority chain)
  const { getPdfFullText, getFirstPdfAttachment } = await import("../../../../pdf/PdfTextProvider");
  const attId = getFirstPdfAttachment(args.itemId);
  if (!attId) throw new Error(`No PDF attachment found for item ${args.itemId}`);

  // Try OpenDataLoader PDF cache → native markdown cache → plain text
  const odlMd = await AICache.get<string>(CacheKeys.odlMarkdown(args.itemId));
  const nativeMd = await AICache.get<string>(CacheKeys.nativeMarkdown(args.itemId));

  let markdown: string | null = null;
  let totalPages = 0;
  let source = "plain";

  if (odlMd) {
    markdown = odlMd;
    source = "opendataloader-pdf";
  } else {
    // On-demand OpenDataLoader generation (fills ODL cache on miss)
    try {
      const { analyzePdf } = await import("../../../../pdf/PdfAnalyzerPipeline");
      const odlAnalysis = await analyzePdf(args.itemId, { source: "opendataloader" });
      if (odlAnalysis.filteredMarkdown && odlAnalysis.filteredMarkdown.length > 100) {
        await AICache.set(CacheKeys.odlMarkdown(args.itemId), odlAnalysis.filteredMarkdown);
        markdown = odlAnalysis.filteredMarkdown;
        source = "opendataloader-pdf";
        if (odlAnalysis.totalPages > 0) totalPages = odlAnalysis.totalPages;
      }
    } catch (e) {
      Zotero.debug('[Leadero] pdf handler: opendataloader generation failed: ' + e);
    }
  }

  if (!markdown) {
    if (nativeMd) {
      markdown = nativeMd;
      source = "native";
    } else {
      // On-demand native conversion
      try {
        const { isNativePdfParserEnabled, convertPdfToMarkdown } = await import("../../../../pdf/PdfMarkdownConverter");
        if (isNativePdfParserEnabled()) {
          const result = await convertPdfToMarkdown(attId, { maxPages: 50, itemId: args.itemId });
          if (result.success && result.markdown) {
            await AICache.set(CacheKeys.nativeMarkdown(args.itemId), result.markdown);
            markdown = result.markdown;
            source = "native";
            if (result.stats) totalPages = result.stats.pageCount;
          }
        }
      } catch (e) {
        Zotero.debug('[Leadero] pdf handler: native conversion failed: ' + e);
      }
    }
  }

  // Plain text fallback
  if (!markdown) {
    const textResult = await getPdfFullText(attId);
    if (textResult && textResult.text && textResult.text.length > 100) {
      markdown = textResult.text;
      source = "plain";
    }
  }

  if (!markdown) throw new Error(`Failed to extract text from item ${args.itemId}`);

  // Estimate total pages if not known
  if (totalPages === 0) {
    const textResult = await getPdfFullText(attId);
    totalPages = textResult?.totalPages || Math.ceil(markdown.length / 3000);
  }

  // Parse structure
  const { parseStructureFromMarkdown } = await import("../../atomic/paper-structure-parser");
  const structure = await parseStructureFromMarkdown(
    args.itemId,
    markdown,
    totalPages,
    args.sections,
  );

  // Cache result (24h)
  await AICache.set(CacheKeys.paperStructure(args.itemId, "heading"), structure, 24 * 60 * 60 * 1000);

  return { ...structure, source };
}

// ==================== Handlers ====================

const handlers = {
  async analyzePdfStructure(args: {
    itemId: number;
    maxPages?: number;
    includeMarkdown?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { analyzePdfStructure } = await import("../../atomic/pdf-structure-analyzer");
    const result = await analyzePdfStructure(
      args.itemId,
      { maxPages: args.maxPages },
      args.includeMarkdown,
    );

    if (!result.success) {
      return { error: result.error, itemId: args.itemId };
    }

    return result;
  },

  async extractPdfTables(args: {
    itemId: number;
    pageNumber?: number;
    maxPages?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { analyzePdf } = await import("../../../../pdf/PdfAnalyzerPipeline");
    const { getPref } = await import("../../../../../utils/prefs");
    const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
    // When pageNumber is specified, only analyze up to that page (optimization)
    // The actual filtering is done below by t.pageNumber === args.pageNumber
    // maxPages takes precedence; otherwise default to pageNumber as upper bound
    const effectiveMaxPages = args.maxPages || args.pageNumber || undefined;
    const analysis = await analyzePdf(args.itemId, {
      maxPages: effectiveMaxPages,
      source: useOdl ? "opendataloader" : "pdfjs",
    });

    if (analysis.totalPages === 0) {
      return { error: "No PDF attachment found", itemId: args.itemId, tables: [] };
    }

    let tables = analysis.allTables;
    if (args.pageNumber) {
      tables = tables.filter((t) => t.pageNumber === args.pageNumber);
    }

    if (tables.length === 0) {
      return {
        success: true,
        itemId: args.itemId,
        tables: [],
        total: 0,
        note: args.pageNumber
          ? `No tables detected on page ${args.pageNumber}`
          : "No tables detected in this PDF",
      };
    }

    return {
      success: true,
      itemId: args.itemId,
      total: tables.length,
      tables: tables.map((t, i) => ({
        index: i + 1,
        pageNumber: t.pageNumber,
        caption: t.caption || undefined,
        rows: t.rows.length,
        columns: t.rows.length > 0 ? t.rows[0].cells.length : 0,
        confidence: Math.round(t.confidence * 100) / 100,
        data: t.rows.map((r) => r.cells.map((c) => c.text.trim())),
      })),
    };
  },

  async getPdfBodyText(args: {
    itemId: number;
    maxPages?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    const { extractPdfBodyText } = await import("../../atomic/pdf-body-text-extractor");
    const result = await extractPdfBodyText(args.itemId, args.maxPages);

    if (!result.success) {
      return { error: result.error, itemId: args.itemId };
    }

    return {
      success: true,
      itemId: args.itemId,
      totalPages: result.totalPages,
      analyzedPages: result.analyzedPages,
      charCount: result.charCount,
      columnPages: result.columnPages,
      filteredElements: result.filteredElements,
      processingMs: result.processingMs,
      markdown: result.markdown,
    };
  },

  async parsePaperStructure(args: {
    itemId: number;
    sections?: string[];
  }): Promise<any> {
    return parsePaperStructureImpl(args);
  },

  // ── Format Review ──────────────────────────────────────────────────

  async formatReview(args: {
    itemId: number;
    specSource?: string;
    specText?: string;
    specPdfItemId?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    // Check PDF attachment
    const { getFirstPdfAttachment } = await import("../../../../pdf/PdfTextProvider");
    const pdfAtt = await getFirstPdfAttachment(args.itemId);
    if (!pdfAtt) {
      return {
        error: "No PDF attachment found for this item",
        itemId: args.itemId,
        hint: "Make sure this item has an imported PDF file.",
      };
    }

    // Gather paper metadata
    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const authors = item.getCreators?.()?.map((c: any) => c.lastName || c.name || "").join(", ") || "";
    const doi = item.getField("DOI") || "";

    // Load format specification
    const specSource = args.specSource || "";
    let specText: string;

    if (specSource === "custom") {
      specText = args.specText || "";
      if (!specText) {
        return {
          error: "Custom specification text is required when specSource is 'custom'",
          itemId: args.itemId,
          hint: "Ask the user to provide their formatting specification as text.",
        };
      }
    } else if (specSource === "attachment" || specSource === "pdf") {
      // Attachment-based spec: PDF, LaTeX (.tex), or DOCX (.docx)
      if (!args.specPdfItemId) {
        return {
          error: "specPdfItemId is required when specSource is 'attachment'",
          itemId: args.itemId,
          hint: "Ask the user which Zotero item contains the format guide document (PDF, LaTeX, or DOCX).",
        };
      }
      const { loadAttachmentSpec } = await import("../../atomic/attachment-text-extractor");
      specText = await loadAttachmentSpec(args.specPdfItemId);
      if (!specText) {
        return {
          error: "Could not extract text from the guide document",
          itemId: args.itemId,
          specPdfItemId: args.specPdfItemId,
          hint: "The file may be empty or in an unsupported format (.doc). Ask the user to provide text directly.",
        };
      }
    } else if (specSource) {
      // Predefined template
      const { loadFormatSpec, getCslStyleId } = await import("../../atomic/format-spec-loader");
      specText = (await loadFormatSpec(specSource)) || "";
      if (!specText) {
        return {
          error: `Format template '${specSource}' not found`,
          itemId: args.itemId,
          hint: "Available templates: ieee, apa, springer, elsevier, gb-t7714. Call list-format-templates for details.",
        };
      }
    } else {
      return {
        error: "No format specification provided",
        itemId: args.itemId,
        hint: "Ask the user to choose a format template. Call list-format-templates to show options.",
      };
    }

    // Get paper structure via shared helper
    let sections: any[] = [];
    try {
      const structure = await parsePaperStructureImpl({ itemId: args.itemId });
      sections = structure?.sections || [];
    } catch {
      // Non-critical — AI can fall back to get-pdf-text
    }

    // Determine CSL style ID for citation reformatting
    const { getCslStyleId } = await import("../../atomic/format-spec-loader");
    const cslStyleId = getCslStyleId(specSource);

    return {
      itemId: args.itemId,
      paperTitle: title,
      authors,
      abstract: abstract.slice(0, 800),
      doi,
      sections: sections.map((s: any) => ({
        name: s.name,
        startPage: s.startPage,
        endPage: s.endPage,
        wordCount: s.wordCount,
      })),
      specSource,
      specText,
      cslStyleId,
      instruction:
        `Review this paper against the "${specSource}" formatting specification. ` +
        "Step 1: Check metadata (title case, abstract word count, required sections, section order). " +
        "Step 2: For each body section, call get-pdf-text to get text. Check heading numbering style, figure/table captions. " +
        "Step 3: Call extract-paper-references to check citation style and reference format. " +
        "Step 4: Output a Format Violation Report as a markdown table (columns: # | Category | Location | Severity | Issue | Original | Suggested Fix). " +
        "Step 5: If user confirms, generate corrected markdown. " +
        `Step 6: Call export-formatted-docx with formatSpec='${specSource}' to export.` +
        (cslStyleId ? ` For references in Zotero, use generate-bibliography with style='${cslStyleId}'.` : "") +
        " CRITICAL: Only change formatting, never change meaning. Mark uncertain changes as [UNCERTAIN].",
    };
  },

  async listFormatTemplates(): Promise<any> {
    const { listTemplates } = await import("../../atomic/format-spec-loader");
    return { templates: listTemplates() };
  },

  // ── Journal Metrics (JCR + CASS + Warning) ──────────────────────

  async getJournalMetrics(args: {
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
    } catch { /* JCR store may not be available */ }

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
    } catch { /* CASS store may not be available */ }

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
    } catch { /* Warning store may not be available */ }

    return result;
  },
};

export default handlers;
