import { logError } from "../../utils/logger";

export interface MetadataMismatch {
  itemId: number;
  field: "title" | "year";
  aiSaid: string;
  zoteroSays: string;
  similarity?: number;
}

export interface MetadataVerificationResult {
  mismatches: MetadataMismatch[];
  checkedItems: number;
}

/** Context window around a citation (chars). */
const CONTEXT_RADIUS = 300;

/**
 * Verifies that paper titles and years mentioned near [[itemId:N]] citations
 * in AI output match the actual metadata stored in Zotero.
 *
 * Uses trigram similarity for title comparison and direct year comparison.
 * All operations are synchronous and fast.
 */
export class MetadataVerifier {
  /**
   * Verify metadata claims near citations in the content.
   * Returns an array of mismatches between what the AI said and what
   * Zotero has on record.
   */
  static verify(content: string): MetadataVerificationResult {
    const mismatches: MetadataMismatch[] = [];
    const checkedItems = new Set<number>();

    // Collect all citation positions
    const citations: Array<{ itemId: number; index: number; length: number }> = [];
    const pattern = /\[\[itemId:(\d+)\]\]/g;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(content)) !== null) {
      citations.push({
        itemId: parseInt(match[1], 10),
        index: match.index,
        length: match[0].length,
      });
    }

    for (const cit of citations) {
      if (checkedItems.has(cit.itemId)) continue;
      checkedItems.add(cit.itemId);

      try {
        const item = Zotero.Items.get(cit.itemId);
        if (!item || item.isNote() || item.isAttachment()) continue;

        // Extract surrounding context
        const contextStart = Math.max(0, cit.index - CONTEXT_RADIUS);
        const contextEnd = Math.min(content.length, cit.index + cit.length + CONTEXT_RADIUS);
        const context = content.substring(contextStart, contextEnd);

        const realTitle = (item.getField("title") as string) || "";
        const dateField = (item.getField("date") as string) || "";
        const realYearMatch = dateField.match(/\b((?:19|20)\d{2})\b/);
        const realYear = realYearMatch ? realYearMatch[1] : "";

        // Check quoted titles in context
        MetadataVerifier.checkTitle(context, cit.itemId, realTitle, mismatches);

        // Check years in context
        if (realYear) {
          MetadataVerifier.checkYear(context, cit.itemId, realYear, mismatches);
        }
      } catch (e) {
        // logError 内部守卫（item 未加载即跳过——含 Zotero 不可用场景）
        logError("src/core/verification/MetadataVerifier:", e);
        // Item may not be loaded — skip
      }
    }

    return {
      mismatches,
      checkedItems: checkedItems.size,
    };
  }

  /**
   * Check for quoted title strings in the context and compare with the real title.
   * Titles with trigram similarity between 0.1 and 0.7 are flagged as likely garbled.
   */
  private static checkTitle(
    context: string,
    itemId: number,
    realTitle: string,
    mismatches: MetadataMismatch[],
  ): void {
    if (!realTitle) return;

    // Find quoted strings of 10+ characters (likely title references)
    const quotedPattern = /"([^"]{10,})"/g;
    let match: RegExpExecArray | null;
    while ((match = quotedPattern.exec(context)) !== null) {
      const quotedTitle = match[1];
      const similarity = MetadataVerifier.trigramSimilarity(
        quotedTitle.toLowerCase(),
        realTitle.toLowerCase(),
      );

      // Similar enough to be related, but different enough to be wrong
      if (similarity > 0.1 && similarity < 0.7) {
        mismatches.push({
          itemId,
          field: "title",
          aiSaid: quotedTitle,
          zoteroSays: realTitle,
          similarity: Math.round(similarity * 1000) / 1000,
        });
      }
    }

    // Also check for titles in Unicode quotation marks
    const unicodeQuotedPattern = /[\u201C\u201D]([^\u201C\u201D]{10,})[\u201C\u201D]/g;
    while ((match = unicodeQuotedPattern.exec(context)) !== null) {
      const quotedTitle = match[1];
      const similarity = MetadataVerifier.trigramSimilarity(
        quotedTitle.toLowerCase(),
        realTitle.toLowerCase(),
      );

      if (similarity > 0.1 && similarity < 0.7) {
        mismatches.push({
          itemId,
          field: "title",
          aiSaid: quotedTitle,
          zoteroSays: realTitle,
          similarity: Math.round(similarity * 1000) / 1000,
        });
      }
    }
  }

  /**
   * Check for year mentions in the context and compare with the real year.
   * Flags years that differ by more than 1 year from the Zotero record.
   */
  private static checkYear(
    context: string,
    itemId: number,
    realYear: string,
    mismatches: MetadataMismatch[],
  ): void {
    const realYearNum = parseInt(realYear, 10);
    if (isNaN(realYearNum)) return;

    const yearPattern = /\b((?:19|20)\d{2})\b/g;
    let match: RegExpExecArray | null;
    while ((match = yearPattern.exec(context)) !== null) {
      const citedYear = match[1];
      const citedYearNum = parseInt(citedYear, 10);
      if (isNaN(citedYearNum)) continue;

      const diff = Math.abs(citedYearNum - realYearNum);
      if (diff > 1) {
        mismatches.push({
          itemId,
          field: "year",
          aiSaid: citedYear,
          zoteroSays: realYear,
        });
      }
    }
  }

  /**
   * Compute trigram similarity between two strings.
   * Uses character-level trigrams with Jaccard coefficient.
   */
  private static trigramSimilarity(a: string, b: string): number {
    if (a === b) return 1;
    if (!a.length || !b.length) return 0;

    const trigrams = (s: string): Map<string, number> => {
      const t = new Map<string, number>();
      for (let i = 0; i < s.length - 2; i++) {
        const tg = s.slice(i, i + 3);
        t.set(tg, (t.get(tg) ?? 0) + 1);
      }
      return t;
    };

    const ta = trigrams(a);
    const tb = trigrams(b);

    let intersection = 0;
    for (const [tg, count] of ta) {
      if (tb.has(tg)) intersection += Math.min(count, tb.get(tg)!);
    }

    const totalA = [...ta.values()].reduce((s, c) => s + c, 0);
    const totalB = [...tb.values()].reduce((s, c) => s + c, 0);

    return totalA + totalB > 0 ? intersection / (totalA + totalB - intersection) : 0;
  }
}
