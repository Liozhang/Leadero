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
 * Minimum embedding cosine similarity to consider a claim verified (Layer 2).
 * 0.55 captures semantic overlap that Jaccard misses (paraphrases, synonyms).
 */
const EMBEDDING_SIMILARITY_THRESHOLD = 0.55;

/**
 * A Jaccard-failed citation pending Layer 2 embedding recheck.
 */
interface PendingRecheck {
  itemId: number;
  citationIndex: number;
  claimContext: string;
}

/**
 * Verifies that claims near citations in AI output actually overlap with
 * text from reading tool results. Instantiated per execution (not static)
 * so it can accumulate tool results across an agent run.
 *
 * Two-layer verification:
 *   Layer 1 (sync, <5ms): Jaccard word-overlap >= 0.25
 *   Layer 2 (async, ~500ms): Embedding cosine similarity >= 0.55 (on Jaccard failures only)
 */
export class ClaimSourceVerifier {
  /** Cached text content from reading tools, keyed by result ID. */
  private readonly resultTexts = new Map<string, string>();

  /** Item IDs that were actually read during this execution. */
  private readonly readItemIds = new Set<number>();

  /** Counter for generating unique result IDs. */
  private resultCounter = 0;

  /**
   * Cached embeddings for tool result texts (cleared on reset()).
   * Avoids re-embedding the same source texts within a verify() call.
   */
  private resultEmbeddings: Map<string, number[]> | null = null;

  /**
   * If true, embedding init has failed and all subsequent calls
   * should silently degrade to Jaccard-only verification.
   */
  private embeddingDisabled = false;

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
   * Two-layer: Jaccard first (sync, fast), then embedding cosine similarity
   * (async) for claims that fail Jaccard.
   *
   * @param content - The AI-generated content to verify.
   * @returns Verification result with annotated content and warnings.
   */
  async verify(content: string): Promise<ClaimVerificationResult> {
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

    // Track Jaccard failures for potential Layer 2 recheck
    const pendingRechecks: PendingRecheck[] = [];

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

      // Layer 1: Compute max Jaccard similarity across all cached tool results
      let bestSimilarity = 0;
      for (const [, text] of this.resultTexts) {
        const sim = this.jaccardSimilarity(claimContext, text);
        if (sim > bestSimilarity) {
          bestSimilarity = sim;
        }
      }

      if (bestSimilarity < SIMILARITY_THRESHOLD) {
        // Jaccard failed — queue for Layer 2 embedding recheck
        pendingRechecks.push({
          itemId: cit.itemId,
          citationIndex: i,
          claimContext,
        });
      } else {
        verifiedClaims++;
      }
    }

    // Layer 2: Embedding cosine similarity for Jaccard failures
    const recheckResults = await this.runEmbeddingRecheck(pendingRechecks);

    // Process recheck results: merge into annotations
    for (let ri = 0; ri < pendingRechecks.length; ri++) {
      const pending = pendingRechecks[ri];
      const embeddingSim = recheckResults[ri];

      if (embeddingSim >= EMBEDDING_SIMILARITY_THRESHOLD) {
        verifiedClaims++;
      } else {
        const cit = citations[pending.citationIndex];
        const displaySim = Math.round((embeddingSim ?? 0) * 1000) / 1000;
        warnings.push({
          itemId: pending.itemId,
          type: "unverified_claim",
          similarity: displaySim,
        });
        annotations.push({
          index: cit.index + cit.length,
          tag: `[UNVERIFIED_CLAIM]`,
        });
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
    this.resultEmbeddings = null;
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

  /**
   * Layer 2: Embedding cosine similarity recheck for Jaccard-failed claims.
   *
   * Embeds all claim contexts + all cached tool result texts in a single
   * batch call, then computes max cosine similarity for each claim against
   * all tool results.
   *
   * @param pending - Jaccard-failed citations to recheck.
   * @returns Array of max cosine similarity per claim (same index as `pending`).
   *          Returns 0 for a claim if embedding is disabled or fails.
   */
  private async runEmbeddingRecheck(pending: PendingRecheck[]): Promise<number[]> {
    if (pending.length === 0 || this.embeddingDisabled || this.resultTexts.size === 0) {
      return pending.map(() => 0);
    }

    try {
      // Lazy-init EmbeddingsManager via dynamic import
      const { default: embeddingsManager } = await import("../ai/EmbeddingsManager");

      // Cache result embeddings for the lifetime of this verifier instance
      if (!this.resultEmbeddings) {
        const resultTextsArr = [...this.resultTexts.values()];
        this.resultEmbeddings = new Map();
        const embeddings = await embeddingsManager.embedBatch(resultTextsArr);
        const resultKeys = [...this.resultTexts.keys()];
        for (let i = 0; i < resultKeys.length; i++) {
          this.resultEmbeddings.set(resultKeys[i], embeddings[i]);
        }
      }

      // Embed claim contexts
      const claimTexts = pending.map(p => p.claimContext);
      const claimEmbeddings = await embeddingsManager.embedBatch(claimTexts);

      // Compute max cosine similarity for each claim against all result embeddings
      const resultEmbeddingsArr = [...this.resultEmbeddings.values()];
      const results: number[] = [];

      const { cosineSimilarity: cosSim } = await import("../../utils/cosineSimilarity");

      for (const claimEmb of claimEmbeddings) {
        let bestSim = 0;
        for (const resultEmb of resultEmbeddingsArr) {
          const sim = cosSim(claimEmb, resultEmb);
          if (sim > bestSim) {
            bestSim = sim;
          }
        }
        results.push(bestSim);
      }

      return results;
    } catch (err) {
      // Embedding failed — degrade to Jaccard-only for this call.
      // Don't set embeddingDisabled permanently: transient errors (rate limit, network)
      // should not prevent retrying on the next verify() call.
      Zotero.debug(`[Leadero] ClaimSourceVerifier: embedding recheck failed, degrading to Jaccard-only: ${err}`);
      return pending.map(() => 0);
    }
  }
}
