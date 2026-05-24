export interface ClaimWarning {
  itemId: number;
  type: "unverified_claim" | "unread_source";
  similarity?: number;
}

export interface ClaimVerificationResult {
  annotatedContent: string;
  warnings: ClaimWarning[];
  totalClaims: number;
  verifiedClaims: number;
  confidence: number;
}

/** Tool names that produce readable text content (source material). */
const READING_TOOLS = new Set([
  "get-pdf-text",
  "get-pdf-body-text",
  "convert-pdf-to-markdown",
  "get-annotations",
  "get-notes",
  "visit-webpage",
]);

/** Max characters to cache per tool result (8000 ≈ 1–2 pages, enough for a full abstract or PDF section). */
const MAX_CACHED_CHARS = 8000;

/** Context window around a citation in chars (300 ≈ 2–3 sentences each side). */
const CONTEXT_RADIUS = 300;

/**
 * Minimum Jaccard similarity to consider a claim verified.
 * 0.25 requires meaningful lexical overlap; the old 0.05 was a near-pass-through.
 */
const SIMILARITY_THRESHOLD = 0.25;

/**
 * Verifies that claims near citations in AI output actually overlap with
 * text from reading tool results. Instantiated per execution (not static)
 * so it can accumulate tool results across an agent run.
 *
 * All operations are synchronous and fast (< 5ms per verify() call).
 */
export class ClaimSourceVerifier {
  /** Cached text content from reading tools, keyed by result ID. */
  private readonly resultTexts = new Map<string, string>();

  /** Item IDs that were actually read during this execution. */
  private readonly readItemIds = new Set<number>();

  /** Counter for generating unique result IDs. */
  private resultCounter = 0;

  /**
   * Cache a tool result's text content for later claim verification.
   * Only caches results from reading tools (get-pdf-text, get-annotations, etc.).
   *
   * @param key - Unique key for this result (e.g., "iteration_index").
   * @param toolName - The skill/tool name that produced this result.
   * @param resultText - The text content of the tool result.
   */
  registerToolResult(key: string, toolName: string, resultText: string): void {
    if (!READING_TOOLS.has(toolName)) {
      return;
    }

    // Store first MAX_CACHED_CHARS characters
    const truncated = resultText.length > MAX_CACHED_CHARS
      ? resultText.substring(0, MAX_CACHED_CHARS)
      : resultText;

    const resultId = `result_${this.resultCounter++}`;
    this.resultTexts.set(resultId, truncated);
  }

  /**
   * Track an item ID as having been read during this execution.
   * Call this when a tool accesses an item's content (PDF, annotations, notes).
   */
  registerReadItemId(itemId: number): void {
    this.readItemIds.add(itemId);
  }

  /**
   * Verify that claims near [[itemId:N]] citations overlap with cached
   * tool result texts. Claims with low similarity to all cached texts
   * are flagged as UNVERIFIED_CLAIM. Citations referencing items that
   * were never read are flagged as UNREAD_SOURCE.
   *
   * @param content - The AI-generated content to verify.
   * @returns Verification result with annotated content and warnings.
   */
  verify(content: string): ClaimVerificationResult {
    const warnings: ClaimWarning[] = [];
    let verifiedClaims = 0;
    let totalClaims = 0;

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

    // Build annotation insertions (reverse order to preserve indices)
    const annotations: Array<{ index: number; tag: string }> = [];

    for (let i = citations.length - 1; i >= 0; i--) {
      const cit = citations[i];
      totalClaims++;

      // Check if item was ever read
      if (!this.readItemIds.has(cit.itemId)) {
        warnings.push({
          itemId: cit.itemId,
          type: "unread_source",
        });
        annotations.push({
          index: cit.index + cit.length,
          tag: `[UNREAD_SOURCE]`,
        });
        continue;
      }

      // Extract claim context (±CONTEXT_RADIUS chars around citation)
      const contextStart = Math.max(0, cit.index - CONTEXT_RADIUS);
      const contextEnd = Math.min(content.length, cit.index + cit.length + CONTEXT_RADIUS);
      const claimContext = content.substring(contextStart, contextEnd);

      // Compute max similarity across all cached tool results
      let bestSimilarity = 0;
      for (const [, text] of this.resultTexts) {
        const sim = this.jaccardSimilarity(claimContext, text);
        if (sim > bestSimilarity) {
          bestSimilarity = sim;
        }
      }

      if (bestSimilarity < SIMILARITY_THRESHOLD) {
        warnings.push({
          itemId: cit.itemId,
          type: "unverified_claim",
          similarity: Math.round(bestSimilarity * 1000) / 1000,
        });
        annotations.push({
          index: cit.index + cit.length,
          tag: `[UNVERIFIED_CLAIM]`,
        });
      } else {
        verifiedClaims++;
      }
    }

    // Apply annotations (already in reverse order)
    let annotatedContent = content;
    for (const ann of annotations) {
      annotatedContent =
        annotatedContent.substring(0, ann.index) +
        ann.tag +
        annotatedContent.substring(ann.index);
    }

    const confidence = totalClaims > 0 ? verifiedClaims / totalClaims : 1;

    return {
      annotatedContent,
      warnings,
      totalClaims,
      verifiedClaims,
      confidence,
    };
  }

  /**
   * Clear all cached state. Call between agent executions.
   */
  reset(): void {
    this.resultTexts.clear();
    this.readItemIds.clear();
    this.resultCounter = 0;
  }

  /**
   * Compute Jaccard word-overlap similarity between two texts.
   * Tokenizes by splitting on non-alphanumeric/CJK, lowercasing,
   * and filtering tokens shorter than 2 characters.
   */
  private jaccardSimilarity(a: string, b: string): number {
    const tokenize = (text: string): Set<string> => {
      return new Set(
        text.toLowerCase()
          .split(/[^a-zA-Z0-9\u4e00-\u9fff]+/)
          .filter(w => w.length >= 2),
      );
    };
    const setA = tokenize(a);
    const setB = tokenize(b);
    if (setA.size === 0 && setB.size === 0) return 1;
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const w of setA) {
      if (setB.has(w)) intersection++;
    }
    return intersection / (setA.size + setB.size - intersection);
  }
}
