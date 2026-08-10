/** Analysis handlers — PDF structure extraction. */

// ==================== PDF Helpers ====================

export async function parsePaperStructureImpl(args: {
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

export async function analyzePdfStructure(args: {
  itemId: number;
  maxPages?: number;
  includeMarkdown?: boolean;
}): Promise<any> {
  const item = await Zotero.Items.getAsync(args.itemId);
  if (!item) {
    return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
  }

  const { analyzePdfStructure: analyzePdfStructureAtomic } = await import("../../atomic/pdf-structure-analyzer");
  const result = await analyzePdfStructureAtomic(
    args.itemId,
    { maxPages: args.maxPages },
    args.includeMarkdown,
  );

  if (!result.success) {
    return { error: result.error, itemId: args.itemId };
  }

  return result;
}

export async function extractPdfTables(args: {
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
}

export async function getPdfBodyText(args: {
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
}

export async function parsePaperStructure(args: {
  itemId: number;
  sections?: string[];
}): Promise<any> {
  return parsePaperStructureImpl(args);
}

export default {
  parsePaperStructureImpl,
  analyzePdfStructure,
  extractPdfTables,
  getPdfBodyText,
  parsePaperStructure,
};
