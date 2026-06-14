/**
 * Builtin skill handler registry — aggregator.
 *
 * Handler implementations are split into modules under ./handlers/.
 * This file imports them all and merges into the single `executeSkill` object
 * that SkillManager dispatches to via `(executeSkill as any)[handler].call(executeSkill, args)`.
 *
 * Deep Paper Analysis and Undo Support handlers remain here (large/interconnected).
 * Feed/Duplicate/Retraction handlers are thin wrappers around external modules.
 */

import type { AIFeature } from "../../../types/config";

// Handler modules
import itemsHandlers from "./handlers/items";
import notesHandlers from "./handlers/notes";
import tagsHandlers from "./handlers/tags";
import collectionsHandlers from "./handlers/collections";
import academicSearchHandlers from "./handlers/academic-search";
import patentSearchHandlers from "./handlers/patent-search";
import researchHandlers from "./handlers/research";
import exportHandlers from "./handlers/export";
import readerHandlers from "./handlers/reader";
import synthesisHandlers from "./handlers/synthesis";
import tasksHandlers from "./handlers/tasks";
import pdfHandlers from "./handlers/pdf";
import utilitiesHandlers from "./handlers/utilities";
import batchHandlers from "./handlers/batch";
import analysisHandlers from "./handlers/analysis";
import annotationsHandlers from "./handlers/annotations";
import memoryHandlers from "./handlers/memory";
import diagnosticsHandlers from "./handlers/diagnostics";
import chatHistoryHandlers from "./handlers/chat-history";
import cronHandlers from "./handlers/cron";
import maintenanceHandlers from "./handlers/maintenance";
import brainHandlers from "./handlers/brain";
import htmlStorageHandlers from "./handlers/html-storage";
import discoveryHandlers from "./handlers/discovery";
import semanticHandlers from "./handlers/semantic";

// External skill modules (already split before this refactoring)
import feedSkills from "./feedSkills";
import duplicateSkills from "./duplicateSkills";
import retractionSkills from "./retractionSkills";

// Dependencies for handlers that remain in this file
import modelRouter from "../../ai/ModelRouter";

/**
 * Feature assignment for skills that need specific AI provider routing.
 *
 * Keys MUST be skill.id (kebab-case), NOT handler names (camelCase).
 * Include skills whose handler:
 *   - Calls getActive() internally → needs correct provider pre-set
 *   - Uses EmbeddingsManager → needs "embedding" feature for provider resolution
 *   - Uses modelRouter directly → listed for documentation/cost-tracking consistency
 * Skills returning data for agent processing only (no AI call) are NOT listed.
 */
export const SKILL_FEATURE_MAP: Record<string, AIFeature> = {
  // Translation: dedicated language task
  "translate-text": "translation",
  "extract-paper-keywords": "chat",

  // Metadata: paper metadata extraction, uses agent model
  "score-paper": "agent",

  // Analysis: structure parsing
  "parse-paper-structure": "chat",

  // Synthesis: cross-paper analysis
  "cross-analyze-papers": "chat",

  // Smart Annotation: AI-powered annotation workflow
  "auto-annotate-sections": "chat",
  "summarize-annotations": "chat",
  "batch-annotate-comments": "chat",

  // Vision: image analysis (figures, charts)
  "analyze-image-deep": "vision",
  "analyze-paper-figures": "vision",

  // Discovery: AI-driven paper discovery and research suggestions
  "discover-related-papers": "chat",
  "generate-research-suggestions": "chat",

  // Format Review: paper format compliance checking
  "format-review": "chat",

  // Deep Search: multi-round iterative pipeline
  "deep-search": "chat",

  // Embedding: semantic search / similarity (use embedding-aware provider)
  "qa-cross-papers": "embedding",
  "cluster-annotations": "embedding",
  "rank-items-by-relevance": "embedding",
  "search-annotations": "embedding",
  "rss-score-relevance": "embedding",
  "find-inline-citations": "embedding",
  "semantic-search-library": "embedding",

  // Brain: academic knowledge extraction (use strongest model)
  "brain-extract-concepts": "agent",
  "brain-search-concepts": "agent",
  "brain-get-network": "agent",
  "brain-extract-from-conversation": "agent",
  "brain-explain-concept": "agent",
  "brain-forget-concept": "agent",
  "brain-find-gaps": "agent",
  "brain-generate-digest": "agent",

  // Discovery: entity extraction and domain search use AI
  "discover-extract-entities": "agent",
  "discover-search-domain": "agent",
};

// ── Aggregate all handler modules into one flat object ───────────

export const executeSkill = {
  ...itemsHandlers,
  ...notesHandlers,
  ...tagsHandlers,
  ...collectionsHandlers,
  ...academicSearchHandlers,
  ...patentSearchHandlers,
  ...researchHandlers,
  ...exportHandlers,
  ...readerHandlers,
  ...synthesisHandlers,
  ...tasksHandlers,
  ...pdfHandlers,
  ...utilitiesHandlers,
  ...batchHandlers,
  ...analysisHandlers,
  ...annotationsHandlers,
  ...memoryHandlers,
  ...diagnosticsHandlers,
  ...chatHistoryHandlers,
  ...cronHandlers,
  ...maintenanceHandlers,
  ...brainHandlers,
  ...htmlStorageHandlers,
  ...discoveryHandlers,
  ...semanticHandlers,

  // ── Feed / Duplicate / Retraction forwarding ────────────────────

  async rssSubscribe(args: {
    url: string;
    name?: string;
    refreshHours?: number;
  }): Promise<any> {
    return feedSkills["rss-subscribe"](args, null);
  },

  async rssListFeeds(_args: Record<string, never>): Promise<any> {
    return feedSkills["rss-list-feeds"]({}, null);
  },

  async rssUpdateFeed(args: { feedKey: string }): Promise<any> {
    return feedSkills["rss-update-feed"](args, null);
  },

  async rssListItems(args: {
    feedKey: string;
    maxItems?: number;
    unreadOnly?: boolean;
  }): Promise<any> {
    return feedSkills["rss-list-items"](args, null);
  },

  async rssDiscoverFromUrl(args: { url: string }): Promise<any> {
    return feedSkills["discover-rss-feeds"](args, null);
  },

  async rssScoreRelevance(args: {
    feedKey?: string;
    maxItems?: number;
    query?: string;
  }): Promise<any> {
    return feedSkills["rss-score-relevance"](args, null);
  },

  async rssReadArticle(args: { url: string }): Promise<any> {
    return feedSkills["rss-read-article"](args, null);
  },

  async duplicatesFind(args: { libraryID?: number; limit?: number }): Promise<any> {
    return duplicateSkills["find-duplicates"](args, null);
  },

  async duplicatesMerge(args: {
    primaryItemID: number;
    secondaryItemID: number;
    mergeAttachments?: boolean;
    mergeNotes?: boolean;
    mergeTags?: boolean;
  }): Promise<any> {
    return duplicateSkills["merge-duplicates"](args, null);
  },

  async duplicatesGetForItem(args: { itemID: number }): Promise<any> {
    return (duplicateSkills as any)["duplicates-get-for-item"](args, null);
  },

  async duplicatesMergeSet(args: {
    primaryItemID: number;
    secondaryItemIDs: number[];
  }): Promise<any> {
    const { primaryItemID, secondaryItemIDs } = args;

    if (!primaryItemID || !secondaryItemIDs?.length) {
      return {
        success: false,
        error: "primaryItemID and at least one secondaryItemID are required",
      };
    }

    if (secondaryItemIDs.includes(primaryItemID)) {
      return {
        success: false,
        error: "secondaryItemIDs must not include primaryItemID",
      };
    }

    const results: Array<{ secondaryItemID: number; success: boolean; error?: string }> = [];
    for (const secondaryID of secondaryItemIDs) {
      try {
        const result = await duplicateSkills["merge-duplicates"](
          { primaryItemID, secondaryItemID: secondaryID },
          null
        );
        results.push({
          secondaryItemID: secondaryID,
          success: result.success,
          error: result.error,
        });
      } catch (err: any) {
        results.push({
          secondaryItemID: secondaryID,
          success: false,
          error: err.message || "Unknown error",
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return {
      success: failed === 0,
      primaryItemID,
      totalMerged: succeeded,
      totalFailed: failed,
      results,
      message: failed === 0
        ? `Successfully merged ${succeeded} duplicate(s) into item ${primaryItemID}`
        : `Merged ${succeeded}/${secondaryItemIDs.length}, ${failed} failed`,
    };
  },

  async retractionsCheck(args: { itemId: number }): Promise<any> {
    return (retractionSkills as any)["check-item-retraction"](args, null);
  },

  async retractionsScanLibrary(args: {
    libraryID?: number;
    collectionId?: number;
  }): Promise<any> {
    return (retractionSkills as any)["scan-library-retractions"](args, null);
  },

  async retractionsLookup(args: { identifier: string }): Promise<any> {
    return retractionSkills["retractions-lookup"](args, null);
  },

  // ── Citation Advisor (writing assistant) ────────────────────────

  async suggestCitations(args: {
    text: string;
    maxSuggestions?: number;
  }): Promise<any> {
    const citationAdvisor = (await import("../../writing/CitationAdvisor")).default;
    return citationAdvisor.suggestCitations(args.text, args.maxSuggestions);
  },

  async checkCitations(args: {
    text: string;
    existingCitationIds: number[];
  }): Promise<any> {
    const citationAdvisor = (await import("../../writing/CitationAdvisor")).default;
    return citationAdvisor.checkCitations(args.text, args.existingCitationIds);
  },

  async findInlineCitations(args: {
    text: string;
    threshold?: number;
    maxPerParagraph?: number;
    collectionId?: number;
    style?: string;
  }): Promise<any> {
    const citationAdvisor = (await import("../../writing/CitationAdvisor")).default;
    return citationAdvisor.findInlineCitations(args.text, {
      threshold: args.threshold,
      maxPerParagraph: args.maxPerParagraph,
      collectionId: args.collectionId,
      style: args.style,
    });
  },

  // ── Reading Scheduler ──────────────────────────────────────────

  async suggestReadings(args: {
    count?: number;
    plan?: string;
  }): Promise<any> {
    const readingScheduler = (await import("../../reading/ReadingScheduler")).default;
    if (args.plan === "weekly") {
      return readingScheduler.generateWeeklyPlan();
    }
    return readingScheduler.suggestNextReads(args.count);
  },

  // ── Deep Paper Analysis (large interconnected handlers) ──────────

  async extractPaperImages(args: { itemId: number; maxImages?: number }): Promise<any> {
    const maxImages = args.maxImages || 20;
    const result = await (await import("./atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);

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
      const { ImageAnalyzer } = await import("../../vision/ImageAnalyzer");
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
        const { extractImagesFromPdf } = await import("./atomic/pdf-image-extractor");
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

    const imageResult = await (await import("./atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);
    if (!imageResult.success || imageResult.images.length === 0) {
      return { success: false, error: imageResult.error || "No images found in PDF", itemId: args.itemId, analyses: [] };
    }

    let captions: Array<{ label: string; caption: string; pageNumber: number }> = [];
    if (args.includeCaptions !== false) {
      try {
        const { extractPdfTextByPage } = await import("./atomic/pdf-text-extractor");
        const textResult = await extractPdfTextByPage(args.itemId);
        if (textResult.success) {
          const { extractAllCaptions, cleanCaption } = await import("./atomic/figure-caption-extractor");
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
          summary: description.length > 200 ? description.slice(0, 200) + "..." : description,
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

    const { extractPaperKeywords: heuristicExtract } = await import("./atomic/keyword-extractor");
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
      const { extractPositionalReferences } = await import("../../pdf/ReferenceExtractor");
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
    const { extractPdfTextByPage } = await import("./atomic/pdf-text-extractor");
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
    const { extractReferences, countReferences } = await import("./atomic/reference-extractor");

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
        const { aiScorePaper } = await import("./atomic/paper-scorer");
        const result = await aiScorePaper(itemId, dimensions as any);
        return {
          ...result,
          title: item.getField("title"),
          method: "ai",
        };
      } catch (err: any) {
        const { heuristicScorePaper } = await import("./atomic/paper-scorer");
        const result = await heuristicScorePaper(itemId);
        return { ...result, method: "heuristic-fallback", fallbackReason: err.message };
      }
    }

    const { heuristicScorePaper, scoreRelevance } = await import("./atomic/paper-scorer");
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

  getLanguageName(code: string): string {
    const languages: Record<string, string> = {
      "zh-CN": "Simplified Chinese",
      "zh-TW": "Traditional Chinese",
      "en-US": "English",
      "ja-JP": "Japanese",
      "ko-KR": "Korean",
      "fr-FR": "French",
      "de-DE": "German",
      "es-ES": "Spanish",
      "ru-RU": "Russian",
    };
    return languages[code] || code;
  },

  // ── Undo Support ───────────────────────────────────────────────

  async capturePreState(toolName: string, args: any): Promise<any> {
    try {
      switch (toolName) {
        case "modify-tags": {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ id: number; tags: string[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              states.push({ id, tags: item.getTags().map((t: any) => t.tag) });
            }
          }
          return states;
        }
        case "update-item-field": {
          const itemIds: number[] = args.itemIds || (args.itemId ? [args.itemId] : []);
          const field: string = args.field || "";
          const states: Array<{ id: number; value: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              states.push({ id, value: item.getField(field) });
            }
          }
          return states;
        }
        case "replace-note-content":
        case "append-to-note":
        case "replace-in-note":
        case "insert-at-heading":
        case "add-citation-to-note": {
          const note = await Zotero.Items.getAsync(args.noteId);
          return note ? note.getNote() : null;
        }
        case "move-items-to-collection": {
          const itemIds: number[] = args.itemIds || [];
          const collections: Array<{ itemId: number; collectionIds: number[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              collections.push({ itemId: id, collectionIds: item.getCollections() });
            }
          }
          return collections;
        }
        case "update-annotation": {
          const ann = await Zotero.Items.getAsync(args.annotationId);
          if (!ann) return null;
          return {
            color: ann.annotationColor,
            comment: ann.annotationComment,
            text: ann.annotationText,
          };
        }
        case "delete-annotation": {
          const ids: number[] = args.annotationIds || [];
          const states: Array<{ id: number; parentID: number; data: any }> = [];
          for (const annId of ids) {
            const ann = await Zotero.Items.getAsync(annId);
            if (ann && ann.isAnnotation()) {
              states.push({
                id: ann.id,
                parentID: ann.parentID as number,
                data: (Zotero as any).Annotations ? await (Zotero as any).Annotations.toJSON(ann) : null,
              });
            }
          }
          return states;
        }
        case "link-citations": {
          // Record current relatedItems keys for all items that will be processed
          const itemIds: number[] = args.itemId ? [args.itemId] : [];
          if (!itemIds.length && args.collectionId) {
            const coll = await Zotero.Collections.getAsync(args.collectionId);
            if (coll) {
              const children = coll.getChildItems();
              for (const c of children) {
                const it = Zotero.Items.get(typeof c === "number" ? c : c.id);
                if (it && !it.isNote() && !it.isAttachment()) itemIds.push(it.id);
              }
            }
          }
          const states: Array<{ id: number; relatedKeys: string[] }> = [];
          for (const id of itemIds) {
            const item = Zotero.Items.get(id);
            if (item) states.push({ id, relatedKeys: [...(item.relatedItems || [])] });
          }
          return states;
        }
        case "import-missing-references": {
          const sourceItem = Zotero.Items.get(args.itemId);
          if (!sourceItem) return null;
          return { id: args.itemId, relatedKeys: [...(sourceItem.relatedItems || [])] };
        }
        // ── merge-tags ──
        case "merge-tags": {
          const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = [];
          for (const sourceTag of (args.sourceTags || [])) {
            const tagItems = await Zotero.Items.getByTag(sourceTag);
            tagStates.push({ sourceTag, itemIds: tagItems.map((it: any) => it.id) });
          }
          return tagStates;
        }
        // ── add-to-collection ──
        case "add-to-collection": {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ itemId: number; collectionIds: number[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) states.push({ itemId: id, collectionIds: item.getCollections() });
          }
          return states;
        }
        // ── remove-from-collection ──
        case "remove-from-collection": {
          return { collectionId: args.collectionId, itemIds: args.itemIds || [] };
        }
        // ── set-reading-status ──
        case "set-reading-status": {
          const rpm = (await import("../../reading/ReadingProgress")).default;
          await rpm.initialize();
          return await rpm.getEntry(args.itemId);
        }
        // ── batch-update-item-fields ──
        case "batch-update-item-fields": {
          const updates: Array<{ itemId: number; field: string; value: string }> = args.updates || [];
          const states: Array<{ itemId: number; field: string; oldValue: string }> = [];
          for (const u of updates) {
            const item = await Zotero.Items.getAsync(u.itemId);
            if (item) states.push({ itemId: u.itemId, field: u.field, oldValue: item.getField(u.field) || "" });
          }
          return states;
        }
        // ── batch-replace-field ──
        case "batch-replace-field": {
          const itemIds: number[] = args.itemIds || [];
          const field: string = args.field || "";
          const states: Array<{ itemId: number; oldValue: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) states.push({ itemId: id, oldValue: item.getField(field) || "" });
          }
          return states;
        }
        // ── batch-normalize-metadata ──
        case "batch-normalize-metadata": {
          const itemIds: number[] = args.itemIds || [];
          const rules = args.rules || [];
          const fields: string[] = Array.from(new Set(rules.map((r: any) => r.field as string)));
          const states: Array<{ itemId: number; fields: Record<string, string> }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              const snap: Record<string, string> = {};
              for (const f of fields) snap[f] = item.getField(f) || "";
              states.push({ itemId: id, fields: snap });
            }
          }
          return states;
        }
        // ── batch-format-creators ──
        case "batch-format-creators": {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ itemId: number; creators: any[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) states.push({ itemId: id, creators: item.getCreators().map((c: any) => ({ ...c })) });
          }
          return states;
        }
        // ── batch-rename-attachments ──
        case "batch-rename-attachments": {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ attId: number; oldName: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (!item) continue;
            for (const attId of item.getAttachments()) {
              const att = Zotero.Items.get(attId);
              if (att && att.attachmentLinkMode) {
                const linkMode = att.attachmentLinkMode as number;
                if (linkMode === 1 || linkMode === 2) {
                  states.push({ attId, oldName: att.attachmentFilename || "" });
                }
              }
            }
          }
          return states;
        }
        // ── batch-move-attachments (only relink mode) ──
        case "batch-move-attachments": {
          if (args.mode === "relink") {
            const itemIds: number[] = args.itemIds || [];
            const states: Array<{ attId: number; oldPath: string }> = [];
            for (const id of itemIds) {
              const item = await Zotero.Items.getAsync(id);
              if (!item) continue;
              for (const attId of item.getAttachments()) {
                const att = Zotero.Items.get(attId);
                if (att && (att.attachmentLinkMode as number) === 2) {
                  states.push({ attId, oldPath: att.attachmentPath || "" });
                }
              }
            }
            return states;
          }
          return null;
        }
        // ── download/attach PDF and web snapshot ──
        case "download-and-attach-pdf":
        case "download-pdf-from-url":
        case "attach-web-snapshot": {
          return { itemId: args.itemId || (args.itemIds || [])[0] };
        }
        // ── batch-annotate-comments: capture original comments ──
        case "batch-annotate-comments": {
          const item = await Zotero.Items.getAsync(args.itemId);
          if (!item) return null;
          const states: Array<{ id: number; comment: string }> = [];
          // getAttachments() returns number[], must get item to check type
          const attIds = item.getAttachments().filter((id: number) => {
            const att = Zotero.Items.get(id);
            return att && att.isPDFAttachment?.();
          });
          for (const attId of attIds) {
            const att = Zotero.Items.get(attId);
            if (!att) continue;
            for (const ann of att.getAnnotations()) {
              const annItem = Zotero.Items.get(typeof ann === "number" ? ann : ann.id);
              if (!annItem) continue;
              // Only highlight annotations (type=1) that handler would process
              if ((annItem.annotationType as any) !== 1) continue;
              const text = (annItem.annotationText || "").trim();
              if (!text || text.length < 10) continue;
              const color = annItem.annotationColor || "#ffd400";
              if (args.filterColor && color !== args.filterColor) continue;
              states.push({ id: annItem.id, comment: annItem.annotationComment || "" });
            }
          }
          return states;
        }
        // ── auto-annotate-sections: result has created annotation IDs ──
        case "auto-annotate-sections": {
          return args.attachmentId;
        }
        // ── task-create: no preState needed ──
        case "task-create": { return null; }
        // ── task-update / task-delete ──
        case "task-update":
        case "task-delete": {
          const { default: TaskManager } = await import("../../task/TaskManager");
          return await TaskManager.get(args.taskId);
        }
        // ── cron-create: no preState ──
        case "cron-create": { return null; }
        // ── cron-update / cron-delete ──
        case "cron-update":
        case "cron-delete": {
          const cronScheduler = await import("../../cron/CronScheduler").then(m => (m as any).default);
          return await cronScheduler.getJob(args.id);
        }
        // ── cron-run: read-only trigger ──
        case "cron-run": { return null; }
        // ── create-skill: no preState ──
        case "create-skill": { return null; }
        // ── replace-skill-content / delete-skill: capture old file content ──
        case "replace-skill-content":
        case "delete-skill": {
          const { getCustomSkillPath } = await import("../SkillPaths");
          const { default: fm } = await import("../../files/FileManager");
          const filePath = getCustomSkillPath(args.skillId);
          try { return await fm.getContentsAsync(filePath); } catch { return null; }
        }
        // ── record-profile-dimension ──
        case "record-profile-dimension": {
          const { default: ProfileManager } = await import("../../memory/ProfileManager");
          return ProfileManager.getModel();
        }
        // ── remember-fact ──
        case "remember-fact": {
          const { default: MemoryManager } = await import("../../memory/MemoryManager");
          await MemoryManager.initialize();
          return (await MemoryManager.getFactByKey(args.key)) || null;
        }
        // ── forget-fact ──
        case "forget-fact": {
          const { default: memoryStore } = await import("../../memory/MemoryStore");
          return await memoryStore.get(args.factId);
        }
        // ── save-rule: no preState ──
        case "save-rule": { return null; }
        // ── delete-rule ──
        case "delete-rule": {
          const { default: memoryStore } = await import("../../memory/MemoryStore");
          return await memoryStore.get(args.ruleId);
        }
        // ── record-knowledge ──
        case "record-knowledge": {
          const { default: MemoryManager } = await import("../../memory/MemoryManager");
          await MemoryManager.initialize();
          const key = `knowledge:concept:${args.concept}`;
          return (await MemoryManager.getFactByKey(key)) || null;
        }
        // ── rss-subscribe: no preState ──
        case "rss-subscribe": { return null; }
        // ── rss-update-feed: not reversible ──
        case "rss-update-feed": { return null; }
        // ── brain-extract-*: not safely reversible ──
        case "brain-extract-concepts":
        case "brain-extract-from-conversation": { return null; }
        // ── brain-forget-concept ──
        case "brain-forget-concept": {
          const { default: AcademicBrainStore } = await import("../../brain/AcademicBrainStore");
          await AcademicBrainStore.initialize();
          const ids = args.conceptIds || (args.conceptId ? [args.conceptId] : []);
          const states: Array<{ knowledge: any; relations: any[] }> = [];
          for (const id of ids) {
            const knowledge = await AcademicBrainStore.getKnowledge(id);
            if (knowledge) {
              const relations = await AcademicBrainStore.getRelationsForConcept(id);
              states.push({ knowledge, relations });
            }
          }
          return states;
        }
        // ── brain-generate-digest: read-only ──
        case "brain-generate-digest": { return null; }
        default:
          return null;
      }
    } catch {
      return null;
    }
  },

  async captureUndo(toolName: string, args: any, result: any, preState: any): Promise<{ description: string; revert: () => Promise<void> } | null> {
    try {
      switch (toolName) {
        case "modify-tags": {
          const states: Array<{ id: number; tags: string[] }> = preState || [];
          return {
            description: `Update tags on ${(args.itemIds || []).length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const state of states) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  const currentTags = item.getTags();
                  for (const t of currentTags) item.removeTag(t.tag);
                  for (const tag of state.tags) item.addTag(tag);
                  await item.save();
                }
              });
            },
          };
        }
        case "update-item-field": {
          const states: Array<{ id: number; value: string }> = preState || [];
          const field: string = args.field || "";
          return {
            description: `Update ${field} on ${(args.itemIds || (args.itemId ? [args.itemId] : [])).length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const state of states) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  item.setField(field, state.value);
                  await item.save();
                }
              });
            },
          };
        }
        case "replace-note-content": {
          const originalContent: string = preState;
          if (originalContent === null) return null;
          return {
            description: "Update note",
            revert: async () => {
              const n = await Zotero.Items.getAsync(args.noteId);
              if (n) { n.setNote(originalContent); await n.saveTx(); }
            },
          };
        }
        case "append-to-note":
        case "replace-in-note":
        case "insert-at-heading":
        case "add-citation-to-note": {
          const originalContent: string = preState || "";
          const label = toolName === "replace-in-note" ? "Replace in note" :
                        toolName === "insert-at-heading" ? "Insert at heading" :
                        "Append to note";
          return {
            description: label,
            revert: async () => {
              const n = await Zotero.Items.getAsync(args.noteId);
              if (n) { n.setNote(originalContent); await n.saveTx(); }
            },
          };
        }
        case "delete-item": {
          const deletedIds: number[] = (result?.results || [])
            .filter((r: any) => r.success)
            .map((r: any) => r.itemId);
          return {
            description: `Delete ${deletedIds.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const id of deletedIds) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = false; await item.save(); }
                }
              });
            },
          };
        }
        case "delete-note": {
          const noteId: number = args.noteId;
          return {
            description: "Delete note",
            revert: async () => {
              const note = await Zotero.Items.getAsync(noteId);
              if (note) { note.deleted = false; await note.saveTx(); }
            },
          };
        }
        case "create-collection": {
          const collectionId: number = result?.id;
          if (!collectionId) return null;
          return {
            description: `Create collection "${result?.name || ""}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(collectionId);
              if (c) { c.deleted = true; await c.saveTx(); }
            },
          };
        }
        case "delete-collection": {
          const collectionId: number = args.collectionId;
          return {
            description: `Delete collection "${result?.name || args.collectionId || ""}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(collectionId);
              if (c) { c.deleted = false; await c.saveTx(); }
            },
          };
        }
        case "move-items-to-collection": {
          const itemIds: number[] = args.itemIds || [];
          const toCollectionId: number = args.toCollectionId;
          const preCollections: Array<{ itemId: number; collectionIds: number[] }> = preState || [];
          return {
            description: `Move ${itemIds.length} item(s) to collection`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                const target = await Zotero.Collections.getAsync(toCollectionId);
                if (target) await target.removeItems(itemIds);
                for (const pre of preCollections) {
                  const item = await Zotero.Items.getAsync(pre.itemId);
                  if (!item) continue;
                  const currentCols = new Set(item.getCollections());
                  const originalCols = new Set(pre.collectionIds);
                  for (const colId of currentCols) {
                    if (!originalCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.removeItem(item.id);
                    }
                  }
                  for (const colId of originalCols) {
                    if (!currentCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.addItem(item.id);
                    }
                  }
                }
              });
            },
          };
        }
        case "import-article": {
          const importedIds: number[] = (result?.results || [])
            .filter((r: any) => r.success)
            .map((r: any) => r.itemId);
          return {
            description: `Import ${importedIds.length} article(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const id of importedIds) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = true; await item.save(); }
                }
              });
            },
          };
        }
        case "create-note":
        case "store-html": {
          const noteId: number = result?.id;
          if (!noteId) return null;
          const mode = result?.mode || "note";
          return {
            description: mode === "snapshot"
              ? `Store HTML snapshot "${result?.title || ""}"`
              : "Create note",
            revert: async () => {
              const item = await Zotero.Items.getAsync(noteId);
              if (item) { item.deleted = true; await item.saveTx(); }
            },
          };
        }
        case "create-annotation": {
          const createdAnnId: number = result?.itemId;
          if (!createdAnnId) return null;
          return {
            description: `Create annotation on attachment ${args.attachmentId}`,
            revert: async () => {
              const ann = await Zotero.Items.getAsync(createdAnnId);
              if (ann) await ann.eraseTx();
            },
          };
        }
        case "update-annotation": {
          const preAnn: { color?: string; comment?: string; text?: string } | null = preState;
          if (!preAnn) return null;
          return {
            description: `Update annotation ${args.annotationId}`,
            revert: async () => {
              const ann = await Zotero.Items.getAsync(args.annotationId);
              if (!ann) return;
              if (preAnn.color !== undefined) ann.annotationColor = preAnn.color;
              if (preAnn.comment !== undefined) ann.annotationComment = preAnn.comment;
              if (preAnn.text !== undefined) ann.annotationText = preAnn.text;
              await ann.saveTx();
            },
          };
        }
        case "delete-annotation": {
          const deletedAnns: Array<{ id: number; parentID: number; data: any }> = preState || [];
          return {
            description: `Delete ${deletedAnns.length} annotation(s)`,
            revert: async () => {
              for (const state of deletedAnns) {
                try {
                  const att = await Zotero.Items.getAsync(state.parentID);
                  if (att && state.data && (Zotero as any).Annotations?.saveFromJSON) {
                    await (Zotero as any).Annotations.saveFromJSON(att, state.data);
                  }
                } catch { /* best-effort restore */ }
              }
            },
          };
        }
        case "link-citations": {
          // Revert: compute diff of relatedKeys and remove new ones
          const states: Array<{ id: number; relatedKeys: string[] }> = preState || [];
          const resultItems = (result?.results || []) as Array<{ sourceItemId: number; links: any[] }>;
          return {
            description: `Link citations (${result?.linked || 0} relations)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const entry of states) {
                  const item = Zotero.Items.get(entry.id);
                  if (!item) continue;
                  const currentKeys = new Set(item.relatedItems || []);
                  const originalKeys = new Set(entry.relatedKeys);
                  for (const key of currentKeys) {
                    if (!originalKeys.has(key)) {
                      const target = await Zotero.Items.getByLibraryAndKeyAsync(item.libraryID, key);
                      if (target) item.removeRelatedItem(target);
                    }
                  }
                  await item.saveTx();
                }
              });
            },
          };
        }
        case "import-missing-references": {
          // Undo: delete newly created items + revert new dc:relations
          const pre: { id: number; relatedKeys: string[] } | null = preState;
          if (!pre) return null;
          const newCreatedIds: number[] = (result?.results || [])
            .filter((r: any) => r.success && r.matchMethod && r.matchMethod !== "existing")
            .map((r: any) => r.itemId);
          return {
            description: `Import ${newCreatedIds.length} reference(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                // Delete newly created items
                for (const id of newCreatedIds) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = true; await item.save(); }
                }
                // Restore original relations on source item
                const sourceItem = Zotero.Items.get(pre.id);
                if (sourceItem) {
                  const currentKeys = new Set(sourceItem.relatedItems || []);
                  const originalKeys = new Set(pre.relatedKeys);
                  for (const key of currentKeys) {
                    if (!originalKeys.has(key)) {
                      const target = await Zotero.Items.getByLibraryAndKeyAsync(sourceItem.libraryID, key);
                      if (target) sourceItem.removeRelatedItem(target);
                    }
                  }
                  await sourceItem.saveTx();
                }
              });
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — simple operations
        // ══════════════════════════════════════════════════════════════
        case "merge-tags": {
          const tagStates: Array<{ sourceTag: string; itemIds: number[] }> = preState || [];
          const targetTag: string = args.targetTag || "";
          return {
            description: `Merge ${tagStates.length} tag(s) into "${targetTag}"`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const ts of tagStates) {
                  for (const itemId of ts.itemIds) {
                    const item = await Zotero.Items.getAsync(itemId);
                    if (item) { item.addTag(ts.sourceTag); await item.save(); }
                  }
                }
              });
            },
          };
        }
        case "add-to-collection": {
          const collectionId: number = args.collectionId;
          const preCollections: Array<{ itemId: number; collectionIds: number[] }> = preState || [];
          return {
            description: `Add ${(args.itemIds || []).length} item(s) to collection`,
            revert: async () => {
              const collection = await Zotero.Collections.getAsync(collectionId);
              if (!collection) return;
              await Zotero.DB.executeTransaction(async () => {
                for (const pre of preCollections) {
                  if (!pre.collectionIds.includes(collectionId)) {
                    collection.removeItem(pre.itemId);
                  }
                }
              });
            },
          };
        }
        case "remove-from-collection": {
          const collectionId: number = args.collectionId;
          const itemIds: number[] = args.itemIds || [];
          return {
            description: `Remove ${itemIds.length} item(s) from collection`,
            revert: async () => {
              const collection = await Zotero.Collections.getAsync(collectionId);
              if (!collection) return;
              await Zotero.DB.executeTransaction(async () => {
                for (const id of itemIds) collection.addItem(id);
              });
            },
          };
        }
        case "set-reading-status": {
          const itemId: number = args.itemId;
          const oldEntry: any = preState;
          return {
            description: `Update reading status for item ${itemId}`,
            revert: async () => {
              const rpm = (await import("../../reading/ReadingProgress")).default;
              await rpm.initialize();
              if (oldEntry === null) {
                await rpm.deleteEntry(itemId);
              } else {
                await Zotero.DB.queryAsync(
                  "INSERT OR REPLACE INTO leadero_reading_progress " +
                  "(item_id, status, progress, last_page, total_pages, priority, " +
                  "started_at, finished_at, updated_at, total_reading_time_ms, " +
                  "last_read_at, reading_sessions) " +
                  "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                  [
                    oldEntry.itemId, oldEntry.status, oldEntry.progress,
                    oldEntry.lastPage, oldEntry.totalPages, oldEntry.priority,
                    oldEntry.startedAt ?? null, oldEntry.finishedAt ?? null,
                    Date.now(), oldEntry.totalReadingTimeMs ?? 0,
                    oldEntry.lastReadAt ?? null,
                    oldEntry.readingSessions ?? 0,
                  ],
                );
              }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — batch operations
        // ══════════════════════════════════════════════════════════════
        case "batch-update-item-fields": {
          const states: Array<{ itemId: number; field: string; oldValue: string }> = preState || [];
          return {
            description: `Batch update fields on ${states.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const s of states) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setField(s.field, s.oldValue); await item.save(); }
                }
              });
            },
          };
        }
        case "batch-replace-field": {
          const field: string = args.field || "";
          const states: Array<{ itemId: number; oldValue: string }> = preState || [];
          return {
            description: `Batch replace ${field} on ${states.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const s of states) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setField(field, s.oldValue); await item.save(); }
                }
              });
            },
          };
        }
        case "batch-normalize-metadata": {
          const states: Array<{ itemId: number; fields: Record<string, string> }> = preState || [];
          return {
            description: `Batch normalize metadata on ${states.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const s of states) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (!item) continue;
                  for (const [f, v] of Object.entries(s.fields)) item.setField(f, v);
                  await item.save();
                }
              });
            },
          };
        }
        case "batch-format-creators": {
          const states: Array<{ itemId: number; creators: any[] }> = preState || [];
          return {
            description: `Batch format creators on ${states.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const s of states) {
                  const item = await Zotero.Items.getAsync(s.itemId);
                  if (item) { item.setCreators(s.creators); await item.save(); }
                }
              });
            },
          };
        }
        case "batch-rename-attachments": {
          const states: Array<{ attId: number; oldName: string }> = preState || [];
          return {
            description: `Batch rename ${states.length} attachment(s)`,
            revert: async () => {
              for (const s of states) {
                try {
                  const att = Zotero.Items.get(s.attId);
                  if (att && s.oldName) {
                    await (att as any).renameAttachmentFile(s.oldName, { overwrite: false, unique: true, updateTitle: true, out: {} });
                  }
                } catch { /* best-effort */ }
              }
            },
          };
        }
        case "batch-move-attachments": {
          if (args.mode !== "relink" || !preState) return null;
          const relinkStates: Array<{ attId: number; oldPath: string }> = preState;
          return {
            description: `Relink ${relinkStates.length} attachment(s)`,
            revert: async () => {
              for (const s of relinkStates) {
                try {
                  const att = Zotero.Items.get(s.attId);
                  if (att) { att.attachmentPath = s.oldPath; await att.saveTx(); }
                } catch { /* best-effort */ }
              }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — download/attach
        // ══════════════════════════════════════════════════════════════
        case "download-and-attach-pdf": {
          const attachmentIds: number[] = (result?.details || [])
            .filter((d: any) => d.success && d.attachmentId)
            .map((d: any) => d.attachmentId);
          if (!attachmentIds.length) return null;
          return {
            description: `Download and attach ${attachmentIds.length} PDF(s)`,
            revert: async () => {
              for (const id of attachmentIds) {
                try { const a = await Zotero.Items.getAsync(id); if (a) await a.eraseTx(); } catch { /* best-effort */ }
              }
            },
          };
        }
        case "download-pdf-from-url": {
          const attachmentId: number = result?.attachmentId;
          if (!attachmentId) return null;
          return {
            description: "Download PDF from URL",
            revert: async () => {
              const a = await Zotero.Items.getAsync(attachmentId);
              if (a) await a.eraseTx();
            },
          };
        }
        case "attach-web-snapshot": {
          const attachmentId: number = result?.attachmentId;
          if (!attachmentId) return null;
          return {
            description: "Attach web snapshot",
            revert: async () => {
              const a = await Zotero.Items.getAsync(attachmentId);
              if (a) await a.eraseTx();
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — annotation batch operations
        // ══════════════════════════════════════════════════════════════
        case "batch-annotate-comments": {
          const commentStates: Array<{ id: number; comment: string }> = preState || [];
          return {
            description: `Batch annotate ${commentStates.length} comment(s)`,
            revert: async () => {
              for (const s of commentStates) {
                try {
                  const ann = await Zotero.Items.getAsync(s.id);
                  if (ann) { ann.annotationComment = s.comment; await ann.saveTx(); }
                } catch { /* best-effort */ }
              }
            },
          };
        }
        case "auto-annotate-sections": {
          const newIds: number[] = (result?.annotations || [])
            .map((a: any) => a.itemId).filter(Boolean);
          if (!newIds.length) return null;
          return {
            description: `Auto-annotate ${newIds.length} section(s)`,
            revert: async () => {
              for (const id of newIds) {
                try { const a = await Zotero.Items.getAsync(id); if (a) await a.eraseTx(); } catch { /* best-effort */ }
              }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — task management
        // ══════════════════════════════════════════════════════════════
        case "task-create": {
          const taskId: string = result?.task?.id;
          if (!taskId) return null;
          return {
            description: `Create task "${result?.task?.title || taskId}"`,
            revert: async () => {
              const { default: TM } = await import("../../task/TaskManager");
              await TM.delete(taskId);
            },
          };
        }
        case "task-update": {
          const oldTask: any = preState;
          const taskId: string = args.taskId;
          if (!oldTask) return null;
          return {
            description: `Update task "${oldTask.title || taskId}"`,
            revert: async () => {
              // Use TaskStore.update directly to bypass validateStatusTransition
              const taskStore = (await import("../../task/TaskStore")).default;
              await taskStore.update(taskId, {
                title: oldTask.title, description: oldTask.description,
                status: oldTask.status, priority: oldTask.priority,
                tags: oldTask.tags, dueDate: oldTask.dueDate,
                estimatedMinutes: oldTask.estimatedMinutes, actualMinutes: oldTask.actualMinutes,
                metadata: oldTask.metadata,
              });
            },
          };
        }
        case "task-delete": {
          const oldTask: any = preState;
          if (!oldTask) return null;
          return {
            description: `Delete task "${oldTask.title || args.taskId}"`,
            revert: async () => {
              // Bypass TaskManager.create to preserve original id and status
              const Zotero = (globalThis as any).Zotero;
              const dbPath = PathUtils.join(Zotero.Profile.dir, "leadero_tasks.sqlite");
              await Zotero.DB.queryAsync(
                `INSERT OR IGNORE INTO tasks (id, title, description, status, priority, soul_id, session_id, parent_task_id, created_at, updated_at, completed_at, due_date, estimated_minutes, actual_minutes, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                  oldTask.id, oldTask.title, oldTask.description ?? null,
                  oldTask.status, oldTask.priority, oldTask.soulId,
                  oldTask.sessionId ?? null, oldTask.parentTaskId ?? null,
                  oldTask.createdAt, oldTask.updatedAt,
                  oldTask.completedAt ?? null,
                  oldTask.dueDate ?? null, oldTask.estimatedMinutes ?? null,
                  oldTask.actualMinutes ?? null,
                  oldTask.metadata ? JSON.stringify(oldTask.metadata) : null,
                ],
                { db: dbPath },
              );
              // Restore tags
              if (oldTask.tags?.length) {
                await Zotero.DB.queryAsync(
                  `INSERT OR IGNORE INTO task_tags (task_id, tag) VALUES ${oldTask.tags.map(() => "(?,?)").join(",")}`,
                  oldTask.tags.flatMap((t: string) => [oldTask.id, t]),
                  { db: dbPath },
                );
              }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — cron management
        // ══════════════════════════════════════════════════════════════
        case "cron-create": {
          const jobId: string = result?.job?.id;
          if (!jobId) return null;
          return {
            description: `Create cron job "${result?.job?.name || jobId}"`,
            revert: async () => {
              const cs = (await import("../../cron/CronScheduler")).default;
              await cs.removeJob(jobId);
            },
          };
        }
        case "cron-update": {
          const oldJob: any = preState;
          if (!oldJob) return null;
          return {
            description: `Update cron job "${oldJob.name || args.id}"`,
            revert: async () => {
              const cs = (await import("../../cron/CronScheduler")).default;
              const patch: Record<string, any> = {};
              if (oldJob.name !== undefined) patch.name = oldJob.name;
              if (oldJob.schedule !== undefined) patch.schedule = oldJob.schedule;
              if (oldJob.payload !== undefined) patch.payload = oldJob.payload;
              if (oldJob.enabled !== undefined) patch.enabled = oldJob.enabled;
              await cs.updateJob(args.id, patch);
            },
          };
        }
        case "cron-delete": {
          const oldJob: any = preState;
          if (!oldJob) return null;
          return {
            description: `Delete cron job "${oldJob.name || args.id}"`,
            revert: async () => {
              const { save: CronSave } = await import("../../cron/CronStore");
              await CronSave(oldJob);
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — skill management
        // ══════════════════════════════════════════════════════════════
        case "create-skill": {
          const skillId: string = args.id || result?.skillId;
          if (!skillId) return null;
          return {
            description: `Create skill "${skillId}"`,
            revert: async () => {
              const { getCustomSkillPath } = await import("../SkillPaths");
              const { default: fm } = await import("../../files/FileManager");
              try {
                await fm.delete(getCustomSkillPath(skillId));
                const { default: SM } = await import("../SkillManager");
                SM.reload();
              } catch { /* best-effort */ }
            },
          };
        }
        case "replace-skill-content": {
          const oldContent: string | null = preState;
          if (!oldContent) return null;
          return {
            description: `Update skill "${args.skillId}"`,
            revert: async () => {
              const { getCustomSkillPath } = await import("../SkillPaths");
              const { default: fm } = await import("../../files/FileManager");
              try {
                await fm.putContentsAsync(getCustomSkillPath(args.skillId), oldContent);
                const { default: SM } = await import("../SkillManager");
                SM.reload();
              } catch { /* best-effort */ }
            },
          };
        }
        case "delete-skill": {
          const oldContent: string | null = preState;
          if (!oldContent) return null;
          return {
            description: `Delete skill "${args.skillId}"`,
            revert: async () => {
              const { getCustomSkillPath } = await import("../SkillPaths");
              const { default: fm } = await import("../../files/FileManager");
              try {
                await fm.putContentsAsync(getCustomSkillPath(args.skillId), oldContent);
                const { default: SM } = await import("../SkillManager");
                SM.reload();
              } catch { /* best-effort */ }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — memory system
        // ══════════════════════════════════════════════════════════════
        case "record-profile-dimension": {
          const oldModel: any = preState;
          return {
            description: `Update profile dimension "${args.dimension}"`,
            revert: async () => {
              const { default: PM } = await import("../../memory/ProfileManager");
              if (oldModel) await (PM as any).saveModel(oldModel);
            },
          };
        }
        case "remember-fact": {
          const oldFact: any = preState;
          const newId: string = result?.id;
          return {
            description: "Remember fact",
            revert: async () => {
              const { default: MM } = await import("../../memory/MemoryManager");
              await MM.initialize();
              if (oldFact) {
                await MM.updateFact(oldFact.id, oldFact.content);
              } else if (newId) {
                await MM.removeFact(newId);
              }
            },
          };
        }
        case "forget-fact": {
          const oldFact: any = preState;
          if (!oldFact) return null;
          return {
            description: "Forget fact",
            revert: async () => {
              const { default: memoryStore } = await import("../../memory/MemoryStore");
              await memoryStore.create(oldFact);
            },
          };
        }
        case "save-rule": {
          const ruleId: string = result?.id;
          if (!ruleId) return null;
          return {
            description: "Save rule",
            revert: async () => {
              const { default: MM } = await import("../../memory/MemoryManager");
              await MM.initialize();
              await MM.removeRule(ruleId);
            },
          };
        }
        case "delete-rule": {
          const oldRule: any = preState;
          if (!oldRule) return null;
          return {
            description: "Delete rule",
            revert: async () => {
              const { default: memoryStore } = await import("../../memory/MemoryStore");
              await memoryStore.create(oldRule);
            },
          };
        }
        case "record-knowledge": {
          const oldFact: any = preState;
          const key: string = result?.key;
          return {
            description: `Record knowledge "${args.concept}"`,
            revert: async () => {
              const { default: MM } = await import("../../memory/MemoryManager");
              await MM.initialize();
              if (oldFact) {
                await MM.updateFact(oldFact.id, oldFact.content);
              } else if (key) {
                const existing = await MM.getFactByKey(key);
                if (existing) await MM.removeFact(existing.id);
              }
            },
          };
        }
        // ══════════════════════════════════════════════════════════════
        // NEW — RSS
        // ══════════════════════════════════════════════════════════════
        case "rss-subscribe": {
          const feedKey: string = result?.data?.feed?.key;
          if (!feedKey) return null;
          return {
            description: `Subscribe to RSS feed "${args.url}"`,
            revert: async () => {
              const { default: FeedAdapter } = await import("../../zotero/feedAdapter");
              await FeedAdapter.deleteFeed(feedKey);
            },
          };
        }
        // rss-update-feed: not reversible, skip
        // ══════════════════════════════════════════════════════════════
        // NEW — brain
        // ══════════════════════════════════════════════════════════════
        case "brain-forget-concept": {
          const states: Array<{ knowledge: any; relations: any[] }> = preState || [];
          if (!states.length) return null;
          return {
            description: `Forget ${states.length} concept(s)`,
            revert: async () => {
              const { default: ABS } = await import("../../brain/AcademicBrainStore");
              await ABS.initialize();
              for (const state of states) {
                try {
                  // Use storeKnowledge (upsert) to restore concept data
                  // It will assign a new id, but that's acceptable
                  const newId = await ABS.storeKnowledge({
                    concept: state.knowledge.concept,
                    description: state.knowledge.description,
                    level: state.knowledge.level,
                    domain: state.knowledge.domain,
                    confidence: state.knowledge.confidence,
                    keywords: state.knowledge.keywords,
                  });
                  // Restore relations using storeRelation (upsert)
                  for (const rel of state.relations) {
                    // Map old ids to new ids based on which side the deleted concept was on
                    const relSourceId = rel.sourceId === state.knowledge.id ? newId : rel.sourceId;
                    const relTargetId = rel.targetId === state.knowledge.id ? newId : rel.targetId;
                    await ABS.storeRelation(
                      relSourceId,
                      relTargetId,
                      rel.relationType,
                      rel.strength,
                      rel.description,
                    );
                  }
                } catch { /* best-effort restore */ }
              }
            },
          };
        }
        // brain-extract-*: upsert/merge, not safely reversible
        // brain-generate-digest: read-only
        default:
          return null;
      }
    } catch {
      return null;
    }
  },
};
