/**
 * Deep Paper Analysis handlers.
 *
 * Six interconnected handlers that all operate on a Zotero item's PDF attachment
 * and use vision / heuristic / AI provider pipelines:
 *   - extractPaperImages        : pull raw images from PDF
 *   - analyzeImageDeep          : vision-based deep analysis of a single image
 *   - analyzePaperFigures       : vision analysis of figures + caption pairing
 *   - extractPaperKeywords      : AI or heuristic keyword extraction
 *   - extractPaperReferences    : positional or text-fallback reference parsing
 *   - scorePaper                : heuristic or AI scoring with optional query relevance
 *
 * They were grouped in registry.ts because they share dependencies
 * (modelRouter.resolve, truncate, ./atomic/* extractors). Extracted here to
 * keep registry.ts a pure aggregator.
 *
 * Feature routing (see TOOL_FEATURE_MAP):
 *   - translate-text / extract-paper-keywords / parse-paper-structure / score-paper → chat/agent
 *   - analyze-image-deep / analyze-paper-figures → vision
 */

import modelRouter from "../../../ai/ModelRouter";
import { truncate } from "../../../../utils/truncate";

const handlers = {
  async extractPaperImages(args: { itemId: number; maxImages?: number }): Promise<any> {
    const maxImages = args.maxImages || 20;
    const result = await (await import("../atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);

    if (!result.success) {
      return { success: false, error: result.error, itemId: args.itemId, images: [] };
    }

    return {
      success: true,
      itemId: args.itemId,
      totalImages: result.totalImages,
      images: result.images.map(img => ({
        dataUrl: img.dataUrl,
        format: img.format,
        pageNumber: img.pageNumber,
        width: img.width,
        height: img.height,
        size: img.size,
        caption: img.caption,
        label: img.label,
      })),
      diagnostics: result.diagnostics,
    };
  },

  async analyzeImageDeep(args: {
    imageSource: string;
    focusHint?: string;
  }): Promise<any> {
    try {
      const { ImageAnalyzer } = await import("../../../vision/ImageAnalyzer");
      const analyzer = new ImageAnalyzer();

      let imageData: string;

      // Resolve image source
      if (args.imageSource.startsWith("data:")) {
        // Direct base64 data URL
        imageData = args.imageSource;
      } else if (args.imageSource.startsWith("pdf:")) {
        // PDF attachment: extract first image
        const itemId = parseInt(args.imageSource.replace("pdf:", ""), 10);
        if (!itemId) {
          return { success: false, error: "Invalid PDF item ID" };
        }
        const { extractImagesFromPdf } = await import("../atomic/pdf-image-extractor");
        const result = await extractImagesFromPdf(itemId, 1);
        if (!result.success || !result.images?.length || !result.images[0].dataUrl) {
          return { success: false, error: "No images found in the specified PDF" };
        }
        imageData = result.images[0].dataUrl;
      } else {
        return {
          success: false,
          error: `Cannot resolve image source "${args.imageSource}". Use a data URL or "pdf:itemId".`,
        };
      }

      const analysis = await analyzer.deepAnalysis(imageData);

      return {
        success: true,
        analysis,
        imageSource: args.imageSource,
      };
    } catch (e: any) {
      return {
        success: false,
        error: "deep-analysis-failed",
        message: e?.message || "Deep image analysis failed",
      };
    }
  },

  async analyzePaperFigures(args: {
    itemId: number;
    maxImages?: number;
    includeCaptions?: boolean;
    visionModel?: string;
  }): Promise<any> {
    const maxImages = args.maxImages || 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { success: false, error: `Item ${args.itemId} not found`, itemId: args.itemId, analyses: [] };
    }

    const imageResult = await (await import("../atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);
    if (!imageResult.success || imageResult.images.length === 0) {
      return { success: false, error: imageResult.error || "No images found in PDF", itemId: args.itemId, analyses: [] };
    }

    let captions: Array<{ label: string; caption: string; pageNumber: number }> = [];
    if (args.includeCaptions !== false) {
      try {
        const { extractPdfTextByPage } = await import("../atomic/pdf-text-extractor");
        const textResult = await extractPdfTextByPage(args.itemId);
        if (textResult.success) {
          const { extractAllCaptions, cleanCaption } = await import("../atomic/figure-caption-extractor");
          const pageTexts = textResult.pages.map(p => p.text);
          const rawCaptions = extractAllCaptions(pageTexts);
          captions = rawCaptions.map(c => ({
            label: c.label,
            caption: cleanCaption(c.caption),
            pageNumber: c.pageNumber,
          }));
        }
      } catch {
        // Non-critical: captions are supplementary
      }
    }

    const provider = modelRouter.resolve("vision.paper-figures");
    if (!provider) {
      return {
        success: false,
        error: "No AI provider configured. Please set up your API key in Preferences → AI.",
        itemId: args.itemId,
        images: imageResult.images.length,
      };
    }

    const providerName = (provider as any).name || "";
    const VISION_UNSUPPORTED = ["Z.ai Coding"];
    if (VISION_UNSUPPORTED.some(n => providerName.includes(n))) {
      return {
        success: false,
        error: `Current AI provider (${providerName}) does not support vision/image analysis. Please switch to a vision-capable provider (e.g., OpenAI, Anthropic, Gemini).`,
        itemId: args.itemId,
        images: imageResult.images.length,
      };
    }

    const analyses: Array<{
      imageIndex: number;
      pageNumber: number;
      format: string;
      caption?: string;
      description: string;
      summary?: string;
      error?: string;
    }> = [];

    const paperContext = `Paper: ${item.getField("title") || "Untitled"}\nAbstract: ${item.getField("abstractNote") || "N/A"}`;

    // Build per-page caption queue so each figure gets a unique caption
    const captionsByPage = new Map<number, Array<{ label: string; caption: string }>>();
    for (const c of captions) {
      const queue = captionsByPage.get(c.pageNumber) || [];
      queue.push({ label: c.label, caption: c.caption });
      captionsByPage.set(c.pageNumber, queue);
    }

    for (let i = 0; i < imageResult.images.length; i++) {
      const img = imageResult.images[i];
      // Consume captions in order — each figure gets the next available caption
      const pageQueue = captionsByPage.get(img.pageNumber);
      const matchingCaption = pageQueue?.shift();

      try {
        const result = await provider.execute({
          messages: [
            {
              role: "user",
              content: `Analyze this figure from an academic paper. ${paperContext}`,
              images: [{ type: "image_url", dataUrl: img.dataUrl }],
            },
          ],
          model: args.visionModel,
          maxTokens: 500,
        });

        const description = result.content.trim();

        analyses.push({
          imageIndex: i + 1,
          pageNumber: img.pageNumber,
          format: img.format,
          caption: matchingCaption?.caption,
          description,
          summary: truncate(description, 200),
        });
      } catch (err: any) {
        analyses.push({
          imageIndex: i + 1,
          pageNumber: img.pageNumber,
          format: img.format,
          caption: matchingCaption?.caption,
          description: "Analysis failed",
          error: err.message || "Vision API error",
        });
      }
    }

    return {
      success: true,
      itemId: args.itemId,
      totalImages: imageResult.images.length,
      analyzedCount: analyses.length,
      paperTitle: item.getField("title"),
      analyses,
    };
  },

  async extractPaperKeywords(args: { itemId: number; maxKeywords?: number; useAI?: boolean }): Promise<any> {
    const maxKeywords = args.maxKeywords || 8;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId, keywords: [] };
    }

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";

    let aiAttempted = false;
    if (args.useAI) {
      try {
        const provider = modelRouter.resolve("bg.extract-keywords");
        if (!provider) {
          aiAttempted = true;
        } else {
          const prompt = `Extract ${maxKeywords} most important keywords or keyphrases from this academic paper title and abstract.

Title: ${title}
Abstract: ${abstract.slice(0, 2000)}

Output only a JSON array: ["keyword1", "keyword2", ...]`;

          const result = await provider.execute({
            messages: [{ role: "system", content: prompt }],
            maxTokens: 200,
          });

          const jsonMatch = result.content.match(/\[.*\]/s);
          if (jsonMatch) {
            const keywords = JSON.parse(jsonMatch[0]);
            return {
              success: true,
              itemId: args.itemId,
              keywords: keywords.map((k: string) => ({ keyword: k, score: 1.0, source: "ai" })),
              method: "ai",
            };
          }
          aiAttempted = true;
        }
      } catch {
        aiAttempted = true;
      }
    }

    const { extractPaperKeywords: heuristicExtract } = await import("../atomic/keyword-extractor");
    const keywords = heuristicExtract(title, abstract, undefined, maxKeywords);

    return {
      success: true,
      itemId: args.itemId,
      keywords: keywords.map(k => ({ ...k, source: "heuristic" })),
      method: "heuristic",
      ...(aiAttempted ? { aiAttempted: true } : {}),
    };
  },

  async extractPaperReferences(args: { itemId: number; limit?: number }): Promise<any> {
    const limit = args.limit || 50;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId, references: [] };
    }

    // ── Try position-aware extraction (path B) ──
    try {
      const { extractPositionalReferences } = await import("../../../pdf/ReferenceExtractor");
      const result = await extractPositionalReferences(args.itemId);
      if (result.references.length > 0) {
        const refs = result.references.slice(0, limit);
        return {
          success: true,
          itemId: args.itemId,
          total: result.references.length,
          returned: refs.length,
          method: result.method,
          references: refs.map(r => ({
            index: r.index,
            text: r.text,
            doi: r.doi,
            arxivId: r.arxivId,
            url: r.url,
            title: r.title,
            authors: r.authors,
            year: r.year,
            source: r.source,
            startPage: r.startPage,
            confidence: r.confidence,
          })),
        };
      }
    } catch { /* fallback to text extraction */ }

    // ── Text fallback (path A) ──
    const { extractPdfTextByPage } = await import("../atomic/pdf-text-extractor");
    const textResult = await extractPdfTextByPage(args.itemId);
    if (!textResult.success) {
      const reason = textResult.error || "unknown error";
      return {
        success: false,
        error: `Text extraction failed: ${reason}`,
        itemId: args.itemId,
        references: [],
        hint: reason.includes("No PDF attachment")
          ? "Make sure this item has an imported PDF file."
          : "Try right-clicking the PDF → Reindex, then retry.",
      };
    }

    const fullText = textResult.pages.map(p => p.text).join("\n");
    const { extractReferences, countReferences } = await import("../atomic/reference-extractor");

    const count = countReferences(fullText);
    if (count === 0) {
      return { success: true, itemId: args.itemId, references: [], total: 0, note: "No references section detected", method: "text-fallback" };
    }

    const references = extractReferences(fullText).slice(0, limit);

    return {
      success: true,
      itemId: args.itemId,
      total: count,
      returned: references.length,
      method: "text-fallback",
      references: references.map(r => ({
        index: r.index,
        text: r.text,
        doi: r.doi,
        arxivId: r.arxivId,
        url: r.url,
        title: r.title,
        authors: r.authors,
        year: r.year,
        source: r.source,
      })),
    };
  },

  async scorePaper(args: {
    itemId: number;
    dimensions?: string[];
    useAI?: boolean;
    againstQuery?: string;
  }): Promise<any> {
    const itemId = args.itemId;
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found` };
    }

    const dimensions = args.dimensions || ["overall", "quality", "impact", "novelty"];

    if (args.useAI) {
      try {
        const { aiScorePaper } = await import("../atomic/paper-scorer");
        const result = await aiScorePaper(itemId, dimensions as any);
        return {
          ...result,
          title: item.getField("title"),
          method: "ai",
        };
      } catch (err: any) {
        const { heuristicScorePaper } = await import("../atomic/paper-scorer");
        const result = await heuristicScorePaper(itemId);
        return { ...result, method: "heuristic-fallback", fallbackReason: err.message };
      }
    }

    const { heuristicScorePaper, scoreRelevance } = await import("../atomic/paper-scorer");
    const result = await heuristicScorePaper(itemId);

    if (args.againstQuery) {
      const relevance = await scoreRelevance(itemId, args.againstQuery);
      result.dimensions = { ...result.dimensions, relevance: relevance.score };
      result.factors.push({
        name: "Relevance to Query",
        score: relevance.score,
        weight: 0.20,
        contribution: relevance.score * 0.20,
        note: `Method: ${relevance.method}`,
      });
      result.overall = Math.round(result.factors.reduce((sum, f) => sum + f.contribution, 0));
    }

    return {
      ...result,
      title: item.getField("title"),
      method: "heuristic",
    };
  },
};

export default handlers;
