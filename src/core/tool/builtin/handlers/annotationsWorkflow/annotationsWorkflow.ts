/** Annotation workflow handlers: sync tags, auto-annotate, summarize, batch annotate. */

import {
  AnnotationRow,
  listAnnotationsByItem,
} from "../annotations/annotationsShared";
import crudHandlers from "../annotations/annotationsCrud";

const handlers = {

  async syncAnnotationTagsToParent(args: {
    itemIds: number[];
    mode?: "add" | "sync" | "remove";
    filterTypes?: string[];
  }): Promise<any> {
    const mode = args.mode || "add";
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = Zotero.Items.get(itemId);
        if (!item) { results.push({ itemId, error: "Not found" }); continue; }

        const parentTags = new Set(item.getTags().map((t: any) => t.tag));
        const allAnnotationTags = new Set<string>();

        const rows = listAnnotationsByItem(itemId, {
          includeImage: true,
          filterTypes: args.filterTypes,
        });

        for (const row of rows) {
          for (const tag of row.tags) {
            allAnnotationTags.add(tag);
          }
        }

        if (mode === "add") {
          const newTags: string[] = [];
          for (const tag of allAnnotationTags) {
            if (!parentTags.has(tag)) {
              item.addTag(tag);
              newTags.push(tag);
              parentTags.add(tag);
            }
          }
          if (newTags.length > 0) await item.saveTx();
          results.push({ itemId, newTags });
          continue;
        }

        if (mode === "sync") {
          const newTags: string[] = [];
          for (const tag of allAnnotationTags) {
            if (!parentTags.has(tag)) {
              item.addTag(tag);
              newTags.push(tag);
            }
          }
          const toRemove: string[] = [];
          for (const tag of parentTags) {
            if (!allAnnotationTags.has(tag)) {
              item.removeTag(tag);
              toRemove.push(tag);
            }
          }
          if (newTags.length > 0 || toRemove.length > 0) await item.saveTx();
          results.push({ itemId, added: newTags, removed: toRemove });
          continue;
        }

        if (mode === "remove") {
          // Strip annotation-originated tags: parent tags that also appear on
          // at least one annotation. Manually-added tags are kept. (The old
          // implementation removed the INVERSE set — every manual tag — which
          // is the opposite of what the tool description promises.)
          const toRemove: string[] = [];
          for (const tag of parentTags) {
            if (allAnnotationTags.has(tag)) {
              item.removeTag(tag);
              toRemove.push(tag);
            }
          }
          if (toRemove.length > 0) await item.saveTx();
          results.push({ itemId, removed: toRemove });
          continue;
        }
      } catch (e: any) {
        results.push({ itemId, error: e.message });
      }
    }

    return { total: args.itemIds.length, results };
  },

  /**
   * Auto-annotate key sentences in specified paper sections.
   */
  async autoAnnotateSections(args: {
    itemId: number;
    sections?: string[];
    strategy?: "key-sentences" | "key-claims" | "definitions" | "all-important";
    color?: string;
    maxAnnotations?: number;
    dryRun?: boolean;
  }): Promise<any> {
    const { findKeySentences } = await import("../../atomic/section-annotator");
    const { parseStructureFromMarkdown } = await import("../../atomic/paper-structure-parser");
    const { getPdfFullText, getFirstPdfAttachment } = await import("../../../../pdf/PdfTextProvider");
    const readerAnnotationHandlers = (await import("../reader/readerAnnotation")).default;

    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    const attId = getFirstPdfAttachment(args.itemId);
    if (!attId) return { error: "No PDF attachment found" };

    // Get markdown for structure parsing: ODL cache → fulltext cache
    let markdown: string | null = null;
    try {
      const { default: AICache, CacheKeys } = await import("../../../../cache/AICache");
      // M-23: structure/auto-annotation needs the FULL text — the '50p'
      // truncation silently drops tail sections (e.g. conclusion).
      markdown = await AICache.get<string>(CacheKeys.odlMarkdown(args.itemId, 'full'));
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\annotationsWorkflow\annotationsWorkflow: " + e);
      // Fall through to per-item fulltext
    }

    if (!markdown) {
      try {
        const result = await getPdfFullText(attId);
        markdown = result.text;
      } catch (e) {
        return { error: e instanceof Error ? e.message : "Failed to extract text from PDF" };
      }
    }

    if (!markdown) return { error: "No text content available" };

    const sections = args.sections || ["abstract", "introduction", "methods", "results", "conclusion"];
    const totalWords = markdown.split(/\s+/).filter(Boolean).length;
    const structure = await parseStructureFromMarkdown(args.itemId, markdown, Math.ceil(totalWords / 3000), sections);

    if (structure.sections.length === 0) {
      return { error: "Could not detect paper sections", itemId: args.itemId };
    }

    const maxPerSection = args.maxAnnotations || 3;
    const proposals: Array<{
      text: string;
      sectionId: string;
      sectionName: string;
      pageIndex: number;
      confidence: number;
    }> = [];

    for (const section of structure.sections) {
      if (!sections.includes(section.id)) continue;
      const keySentences = findKeySentences(section.text, maxPerSection, args.strategy);
      for (const ks of keySentences) {
        proposals.push({
          text: ks.text,
          sectionId: section.id,
          sectionName: section.name,
          pageIndex: Math.max(0, section.startPage - 1),
          confidence: ks.score,
        });
      }
    }

    if (proposals.length === 0) {
      return { itemId: args.itemId, proposals: 0, message: "No key sentences found" };
    }

    if (args.dryRun) {
      return {
        itemId: args.itemId,
        title: item.getField("title"),
        dryRun: true,
        totalProposals: proposals.length,
        proposals: proposals.map(p => ({
          text: p.text,
          section: p.sectionName,
          page: p.pageIndex + 1,
          confidence: Math.round(p.confidence * 10) / 10,
        })),
      };
    }

    const color = args.color || "#ffd400";
    const created: any[] = [];
    const failed: any[] = [];

    for (const proposal of proposals) {
      try {
        const result = await readerAnnotationHandlers.markPdfText({
          attachmentId: attId,
          type: "highlight",
          text: proposal.text,
          pageIndex: proposal.pageIndex,
          color,
          tags: [`auto:${proposal.sectionId}`],
        });

        if (result.success) {
          created.push({
            annotationId: result.annotationId,
            text: proposal.text,
            section: proposal.sectionName,
            page: (result.pageIndex ?? proposal.pageIndex) + 1,
          });
        } else {
          failed.push({ text: proposal.text, error: result.error });
        }
      } catch (e: any) {
        failed.push({ text: proposal.text, error: e.message });
      }
    }

    return {
      itemId: args.itemId,
      title: item.getField("title"),
      dryRun: false,
      totalProposals: proposals.length,
      created: created.length,
      failed: failed.length,
      annotations: created,
      errors: failed,
    };
  },

  /**
   * Summarize highlights from papers into a structured note.
   */
  async summarizeAnnotations(args: {
    itemIds: number[];
    groupBy?: "section" | "color" | "chronological";
    noteTitle?: string;
  }): Promise<any> {
    const groupBy = args.groupBy || "section";
    const allHighlights: AnnotationRow[] = [];

    for (const itemId of args.itemIds) {
      allHighlights.push(...listAnnotationsByItem(itemId, {
        onlyHighlights: true,
        minLength: 10,
      }));
    }

    if (allHighlights.length === 0) {
      return { error: "No highlights found across the specified items" };
    }

    // Group highlights
    const groups: Map<string, AnnotationRow[]> = new Map();

    if (groupBy === "color") {
      for (const h of allHighlights) {
        if (!groups.has(h.color)) groups.set(h.color, []);
        groups.get(h.color)!.push(h);
      }
    } else if (groupBy === "chronological") {
      for (const h of allHighlights) {
        const key = `${h.itemTitle} (p.${h.pageLabel})`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(h);
      }
    } else {
      // section: group by item title
      for (const h of allHighlights) {
        if (!groups.has(h.itemTitle)) groups.set(h.itemTitle, []);
        groups.get(h.itemTitle)!.push(h);
      }
    }

    const grouped = Array.from(groups.entries()).map(([key, highlights]) => ({
      label: key,
      count: highlights.length,
      highlights: highlights.map(h => ({
        text: h.text,
        comment: h.comment,
        page: h.pageLabel,
        paper: h.itemTitle,
      })),
    }));

    const noteTitle = args.noteTitle || "Highlight Summary";

    return {
      totalHighlights: allHighlights.length,
      groupCount: grouped.length,
      groupBy,
      noteTitle,
      sections: grouped,
      instruction: "Use this data to generate a structured HTML note. Group highlights thematically, add connecting analysis, and cite page numbers. Create the note as a child of the first item.",
    };
  },

  /**
   * Batch add AI-generated comments to existing annotations.
   */
  async batchAnnotateComments(args: {
    itemId: number;
    commentStyle?: "explain" | "translate" | "critique" | "question" | "connect";
    filterColor?: string;
    language?: string;
    maxAnnotations?: number;
  }): Promise<any> {
    const modelRouter = (await import("../../../../ai/ModelRouter")).default;
    const provider = modelRouter.resolve("bg.annotate-comment") || modelRouter.resolve("chat");

    if (!provider) {
      return { error: "No AI provider configured for comment generation" };
    }

    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    const rows = listAnnotationsByItem(args.itemId, {
      onlyHighlights: true,
      minLength: 10,
      filterColor: args.filterColor,
    });

    const maxAnnotations = args.maxAnnotations ?? 20;
    const targets = rows.slice(0, maxAnnotations);

    if (targets.length === 0) {
      return { itemId: args.itemId, processed: 0, message: "No matching annotations found" };
    }

    const stylePrompts: Record<string, string> = {
      explain: "Explain this passage in simple terms",
      translate: "Translate this passage to {language}",
      critique: "Provide a brief critical analysis of this claim",
      question: "Generate a thought-provoking question about this passage",
      connect: "Connect this finding to broader research context",
    };

    const style = args.commentStyle || "explain";
    const language = args.language || "English";
    const promptTemplate = stylePrompts[style].replace("{language}", language);
    const paperContext = `Paper: ${item.getField("title") || "Untitled"}\nAbstract: ${(item.getField("abstractNote") || "").substring(0, 500)}`;

    const results: any[] = [];
    let processed = 0;
    let failed = 0;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      try {
        const prompt = `${promptTemplate}.\n\nPaper context: ${paperContext}\n\nPassage (page ${target.pageLabel}): ${target.text}`;

        const result = await provider.execute({
          messages: [{ role: "user", content: prompt }],
          maxTokens: 150,
        });

        const comment = result.content.trim();
        if (comment) {
          await crudHandlers.updateAnnotation({
            annotationId: target.id,
            comment,
          });
          processed++;
          results.push({ annotationId: target.id, page: target.pageLabel, comment });
        }

        // Rate limit: 2s between API calls (except after last)
        if (i < targets.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      } catch (e: any) {
        failed++;
        results.push({ annotationId: target.id, page: target.pageLabel, error: e.message });
      }
    }

    return {
      itemId: args.itemId,
      style,
      total: targets.length,
      processed,
      failed,
      results,
    };
  },

};

export default handlers;
