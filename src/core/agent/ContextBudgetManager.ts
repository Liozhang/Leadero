/**
 * Context Budget Manager
 *
 * Allocates context window budget across multiple sources when the user
 * attaches multiple papers. Produces a structured context block that
 * includes metadata, abstracts, and budgeted full-text excerpts.
 *
 * Budget strategy:
 * - Reserve systemPrompt (~3000 tokens) + outputReserve (~4096 tokens)
 * - Subtract conversation history estimate
 * - Remaining budget split across attached items
 * - Per-item: abstract first, then fulltext excerpt
 * - Items beyond maxItems get metadata-only treatment
 */

import { getPref } from "../../utils/prefs";
import tokenBudgetEstimator from "./TokenBudgetEstimator";

interface BudgetAllocation {
  systemPrompt: number;
  history: number;
  attachedItems: number;
  outputReserve: number;
}

interface ResolvedItemContext {
  itemId: number;
  title: string;
  metadata: string;
  abstract: string;
  excerpt: string;
  budgetUsed: number;
}

const SYSTEM_PROMPT_RESERVE = 3000;
const OUTPUT_RESERVE = 4096;
/** Use centralized token estimation — removes hardcoded CHARS_PER_TOKEN inconsistency. */
function charsToTokens(chars: number): number {
  return tokenBudgetEstimator.estimate(chars);
}

class ContextBudgetManager {
  /**
   * Allocate context window budget across categories.
   */
  allocateBudget(
    contextWindow: number,
    historyTokenEstimate: number,
    _itemCount: number,
  ): BudgetAllocation {
    const systemPrompt = SYSTEM_PROMPT_RESERVE;
    const outputReserve = OUTPUT_RESERVE;
    const history = historyTokenEstimate;
    const attachedItems = Math.max(0, contextWindow - systemPrompt - history - outputReserve);

    return { systemPrompt, history, attachedItems, outputReserve };
  }

  /**
   * Resolve a single item's context within a token budget.
   * Checks AICache for OpenDataLoader PDF markdown first, falls back to Zotero fulltext.
   */
  async resolveItemContext(
    itemId: number,
    budgetTokens: number,
  ): Promise<ResolvedItemContext> {
    let title = "";
    let metadata = "";
    let abstractText = "";
    let excerpt = "";
    let budgetUsed = 0;

    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return this.emptyContext(itemId);

      title = item.getField("title") || "Untitled";

      const creators = (item.getCreators() || [])
        .slice(0, 3)
        .map((c: any) => c.lastName || c.name || "")
        .filter(Boolean)
        .join(", ");
      const year = (item.getField("date") || "").substring(0, 4);
      const journal = item.getField("publicationTitle") || "";

      metadata = [creators, year, journal].filter(Boolean).join(" · ");

      abstractText = item.getField("abstract") || "";
      // Truncate abstract to budget limit
      const abstractBudget = (getPref("context.budget.abstractTokens") as number) ?? 500;
      const abstractMaxChars = abstractBudget * tokenBudgetEstimator.getCharsPerToken();
      if (abstractText.length > abstractMaxChars) {
        abstractText = abstractText.substring(0, abstractMaxChars) + "\n[...abstract truncated...]";
      }
      budgetUsed += charsToTokens(abstractText.length);

      // Remaining budget for full text excerpt
      const fulltextBudget = Math.max(
        0,
        budgetTokens - Math.min(budgetUsed, abstractBudget),
      );

      if (fulltextBudget > 100) {
        const fulltextContent = await this.getItemFullText(itemId);
        if (fulltextContent) {
          const maxChars = fulltextBudget * tokenBudgetEstimator.getCharsPerToken();
          excerpt = this.smartTruncate(fulltextContent, maxChars);
          budgetUsed += charsToTokens(excerpt.length);
        }
      }
    } catch {
      // Item may have been deleted
    }

    return { itemId, title, metadata, abstract: abstractText, excerpt, budgetUsed };
  }

  /**
   * Build a budgeted context block for multiple attached items.
   */
  async buildBudgetedContext(
    itemIds: number[],
    contextWindow: number,
    historyEstimate: number,
  ): Promise<string> {
    if (itemIds.length === 0) return "";

    const maxItems = (getPref("context.budget.maxItems") as number) ?? 5;
    const allocation = this.allocateBudget(contextWindow, historyEstimate, itemIds.length);

    if (allocation.attachedItems <= 0) {
      // Budget exhausted — metadata only
      return this.buildMetadataOnlyContext(itemIds);
    }

    const perItemBudget = Math.floor(allocation.attachedItems / Math.min(itemIds.length, maxItems));
    const parts: string[] = [];

    for (let i = 0; i < itemIds.length; i++) {
      const itemId = itemIds[i];
      const isFull = i < maxItems;
      const budget = isFull ? perItemBudget : 0;

      if (isFull) {
        const ctx = await this.resolveItemContext(itemId, budget);
        parts.push(this.formatItemContext(ctx, i + 1, itemIds.length));
      } else {
        parts.push(await this.formatMetadataOnly(itemId));
      }
    }

    return parts.join("\n\n");
  }

  /**
   * Build section-level context for multiple papers.
   * For each paper, extract specific sections (not just abstract+excerpt).
   * Useful for cross-paper comparison on specific dimensions.
   */
  async buildSectionLevelContext(
    itemIds: number[],
    sections: string[],
    contextWindow: number,
    historyEstimate: number,
  ): Promise<Array<{
    itemId: number;
    title: string;
    sections: Array<{ id: string; text: string; wordCount: number }>;
  }>> {
    const maxItems = Math.min(itemIds.length, 10);
    const allocation = this.allocateBudget(contextWindow, historyEstimate, maxItems);
    if (allocation.attachedItems <= 0) return [];

    const perItemBudget = Math.floor(allocation.attachedItems / maxItems);
    const results: Array<{
      itemId: number;
      title: string;
      sections: Array<{ id: string; text: string; wordCount: number }>;
    }> = [];

    for (const itemId of itemIds.slice(0, maxItems)) {
      const item = await Zotero.Items.getAsync(itemId);
      const title = item ? (item.getField("title") || "") : `Item ${itemId}`;

      try {
        const markdown = await this.getItemFullText(itemId);
        if (!markdown) {
          results.push({ itemId, title, sections: [] });
          continue;
        }

        // Use paper structure parser to find sections
        const { parseStructureFromMarkdown } = await import("../tool/builtin/atomic/paper-structure-parser");
        const totalWords = markdown.split(/\s+/).filter(Boolean).length;
        const structure = await parseStructureFromMarkdown(itemId, markdown, Math.ceil(totalWords / 3000), sections);

        // Extract requested sections with budget constraint
        const perSectionBudget = sections.length > 0
          ? Math.floor(perItemBudget / sections.length)
          : perItemBudget;

        const extracted = structure.sections
          .filter(s => sections.includes(s.id))
          .map(s => ({
            id: s.id,
            text: s.text.length > perSectionBudget
              ? s.text.substring(0, perSectionBudget) + "\n[...truncated...]"
              : s.text,
            wordCount: s.wordCount,
          }));

        results.push({ itemId, title, sections: extracted });
      } catch {
        results.push({ itemId, title, sections: [] });
      }
    }

    return results;
  }

  /**
   * Get OpenDataLoader-generated markdown for an item.
   * Returns null if ODL is disabled or parsing fails.
   */
  private async getOdlMarkdown(itemId: number): Promise<string | null> {
    try {
      const { default: AICache, CacheKeys } = await import("../cache/AICache");
      const { analyzePdf } = await import("../pdf/PdfAnalyzerPipeline");

      const analysis = await analyzePdf(itemId, { source: "opendataloader" });
      if (analysis.filteredMarkdown && analysis.filteredMarkdown.length > 100) {
        await AICache.set(CacheKeys.odlMarkdown(itemId), analysis.filteredMarkdown);
        return analysis.filteredMarkdown;
      }
    } catch {
      // ODL may fail (Java missing, JAR missing, parse error, etc.)
    }

    return null;
  }

  /**
   * Get item full text. Priority: OpenDataLoader PDF cache → native markdown cache → on-demand native → plain text.
   */
  private async getItemFullText(itemId: number): Promise<string | null> {
    try {
      const { default: AICache, CacheKeys } = await import("../cache/AICache");
      const { getPdfFullText, getFirstPdfAttachment } = await import("../pdf/PdfTextProvider");

      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return null;

      const attID = getFirstPdfAttachment(itemId);
      if (!attID) return null;

      // 1. OpenDataLoader PDF cache (highest quality)
      const odlMd = await AICache.get<string>(CacheKeys.odlMarkdown(itemId));
      if (odlMd) return odlMd;

      // 1b. On-demand OpenDataLoader generation (fills the ODL cache on miss)
      const odlGenerated = await this.getOdlMarkdown(itemId);
      if (odlGenerated) return odlGenerated;

      // 2. Native markdown cache
      const nativeMd = await AICache.get<string>(CacheKeys.nativeMarkdown(itemId));
      if (nativeMd) return nativeMd;

      // 3. On-demand native markdown conversion
      try {
        const { isNativePdfParserEnabled, convertPdfToMarkdown } = await import("../pdf/PdfMarkdownConverter");
        if (isNativePdfParserEnabled()) {
          const result = await convertPdfToMarkdown(attID, { maxPages: 50 });
          if (result.success && result.markdown) {
            await AICache.set(CacheKeys.nativeMarkdown(itemId), result.markdown);
            return result.markdown;
          }
        }
      } catch {
        // Native conversion may fail, fall through to plain text
      }

      // 4. Plain text fallback (PDFWorker → attachmentText → SQL)
      const result = await getPdfFullText(attID);
      if (result && result.text && result.text.length > 100) return result.text;
    } catch {
      // Extraction may fail
    }

    return null;
  }

  /**
   * Smart truncation: prioritize beginning (abstract/intro) and end (conclusion).
   */
  private smartTruncate(text: string, maxChars: number): string {
    if (text.length <= maxChars) return text;

    const halfBudget = Math.floor(maxChars / 2);
    const beginning = text.substring(0, halfBudget);
    const ending = text.substring(text.length - halfBudget);

    return `${beginning}\n\n[...truncated...]\n\n${ending}`;
  }

  private formatItemContext(ctx: ResolvedItemContext, index: number, total: number): string {
    let block = `[Attached Paper ${index}/${total}: "${ctx.title}"]`;
    if (ctx.metadata) block += `\n${ctx.metadata}`;

    if (ctx.abstract) {
      block += `\n\nAbstract: ${ctx.abstract}`;
    }

    if (ctx.excerpt) {
      block += `\n\nKey excerpts:\n${ctx.excerpt}`;
    }

    return block;
  }

  private async formatMetadataOnly(itemId: number): Promise<string> {
    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return `[Attached Paper: Item ${itemId}]`;

      const title = item.getField("title") || "Untitled";
      const creators = (item.getCreators() || [])
        .slice(0, 3)
        .map((c: any) => c.lastName || c.name || "")
        .filter(Boolean)
        .join(", ");
      const year = (item.getField("date") || "").substring(0, 4);

      return `[Attached Paper (metadata only): "${title}" (${year}) by ${creators}]`;
    } catch {
      return `[Attached Paper: Item ${itemId}]`;
    }
  }

  private buildMetadataOnlyContext(itemIds: number[]): string {
    return itemIds
      .map(id => `[Attached Paper (metadata only): Item ${id}]`)
      .join("\n");
  }

  private emptyContext(itemId: number): ResolvedItemContext {
    return {
      itemId,
      title: `Item ${itemId}`,
      metadata: "",
      abstract: "",
      excerpt: "",
      budgetUsed: 0,
    };
  }
}

export default new ContextBudgetManager();
