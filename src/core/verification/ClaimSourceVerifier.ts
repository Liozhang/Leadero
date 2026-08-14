export interface ClaimWarning {
  itemId: number;
  type: "unverified_claim" | "unread_source" | "polarity_mismatch";
  similarity?: number;
}

export interface ClaimVerificationResult {
  annotatedContent: string;
  warnings: ClaimWarning[];
  totalClaims: number;
  verifiedClaims: number;
  confidence: number;
  /** Whether embedding-based recheck actually ran for Jaccard failures.
   *  false when embeddings were unavailable (optional dep not installed),
   *  when there were no pending rechecks, or when no source text was cached. */
  embeddingUsed: boolean;
}

/** Tool names that produce readable text content (source material).
 *  These are the tools whose results we cache so ClaimSourceVerifier can
 *  compare claims against the source text the agent actually read.
 *
 *  NOTE (2026-08 audit fix): the previous list had two DEAD ids
 *  (`convert-pdf-to-markdown`, `get-notes`) that matched no real tool, so
 *  text read via those tools was never cached. The real ids are
 *  `parse-pdf-to-markdown` and `get-item-notes`. Several real reading tools
 *  were also missing (`read-section`, `qa-paper-fulltext`, `get-note-sections`).
 *  Both bugs masked the max-over-all-sources attribution bug.
 */
/** M-33: shared so the agent loop can gate registerReadItemId — any tool
 * carrying an itemId (e.g. update-item-field) must NOT "launder" an item into
 * the read set. */
export function isReadingTool(toolName: string): boolean {
  return READING_TOOLS.has(toolName);
}

const READING_TOOLS = new Set([
  "get-pdf-text",
  "get-pdf-body-text",
  "parse-pdf-to-markdown",   // was "convert-pdf-to-markdown" (dead)
  "get-annotations",
  "get-item-notes",          // was "get-notes" (dead)
  "get-note-sections",       // added — returns note body text
  "read-section",            // added — primary structured reader
  "qa-paper-fulltext",       // added — Q&A over full text returns source excerpts
  "visit-webpage",
]);

/** Max characters to cache per tool result (8000 ≈ 1–2 pages, enough for a full abstract or PDF section). */
const MAX_CACHED_CHARS = 8000;

/** Context window around a citation in chars (300 ≈ 2–3 sentences each side). */
const CONTEXT_RADIUS = 300;

/** Bucket for source text with no attributable itemId (web results, batch tools). */
const GLOBAL_ITEM_ID = -1;

/**
 * Minimum overlap to consider a claim verified against its cited source.
 *
 * Uses the OVERLAP COEFFICIENT (containment): |A∩B| / min(|A|,|B|). This is
 * asymmetric and appropriate for "is this short claim contained in this long
 * source text?" — unlike symmetric Jaccard, it is not mathematically capped
 * below the threshold when comparing a ~600-char claim window against an
 * 8000-char source. (2026-08 audit: the prior Jaccard 0.25 was unreachable —
 * a verbatim 600-char quote scored 0.106 against an 8000-char source.)
 *
 * Threshold 0.5 means "at least half of the claim's distinctive tokens appear
 * in the cited source." This is a heuristic value; the codebase has no
 * calibration set, so treat it as a first-pass filter, not a hallucination
 * detector (see archive/research-lifecycle-critique.md §2).
 */
const SIMILARITY_THRESHOLD = 0.5;

/**
 * Minimum embedding cosine similarity to consider a claim verified (Layer 2).
 * 0.55 captures semantic overlap that Jaccard misses (paraphrases, synonyms).
 */
const EMBEDDING_SIMILARITY_THRESHOLD = 0.55;

/**
 * Directional word pairs for semantic polarity mismatch detection.
 * If a claim uses words from side A and the cited source uses words from
 * side B (or vice versa), the claim likely inverts the source's meaning —
 * the most dangerous false-positive (high overlap, opposite conclusion).
 *
 * Only applied to Layer 1 (overlap) passes where claim and source share
 * vocabulary. Not a full NLI classifier — catches the highest-impact cases.
 */
const DIRECTIONAL_PAIRS: readonly [Set<string>, Set<string>][] = [
  [
    new Set(["increase", "increased", "increasing", "higher", "enhance", "enhanced",
      "promote", "upregulate", "upregulated", "rise", "rose", "accelerate",
      "上升", "增加", "升高", "促进", "上调", "加速"]),
    new Set(["decrease", "decreased", "decreasing", "lower", "reduce", "reduced",
      "inhibit", "downregulate", "downregulated", "fall", "fell", "decelerate",
      "下降", "减少", "降低", "抑制", "下调", "减速"]),
  ],
  [
    new Set(["positive", "beneficial", "effective", "improve", "improved", "correlated",
      "associated", "significant", "阳性", "正", "改善", "有益", "有效", "显著"]),
    new Set(["negative", "harmful", "ineffective", "worsen", "worsened", "inversely",
      "insignificant", "irrelevant", "阴性", "负", "恶化", "有害", "无效", "不显著"]),
  ],
];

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
  /** Cached text content from reading tools, keyed by itemId.
   *  Per-itemId keying (2026-08 audit fix): previously keyed by an anonymous
   *  counter with NO itemId association, so a claim citing item A could be
   *  "verified" by text read from item B (misattribution structurally
   *  undetectable). Now each item's source texts are isolated; a claim is
   *  only compared against the text of the item it cites.
   *
   *  Items without an itemId (web results via visit-webpage, or batch tools
   *  taking itemIds[]) fall into the GLOBAL_ITEM_ID bucket and are only used
   *  to verify citations that also have no attributable item.
   */
  private readonly resultTexts = new Map<number, string[]>();

  /** Item IDs that were actually read during this execution. */
  private readonly readItemIds = new Set<number>();

  /**
   * Cached embeddings for tool result texts (cleared on reset()).
   * Avoids re-embedding the same source texts within a verify() call.
   * Keyed by itemId (matching resultTexts), value is one embedding per
   * text in that item's array.
   */
  private resultEmbeddings: Map<number, number[][]> | null = null;

  /**
   * If true, embedding init has failed and all subsequent calls
   * should silently degrade to Jaccard-only verification.
   */
  private embeddingDisabled = false;

  /**
   * Cache a tool result's text content for later claim verification.
   * Only caches results from reading tools (get-pdf-text, get-annotations, etc.).
   *
   * @param key - Unique key for this result (e.g., "iteration_index"). Retained for call-site compat.
   * @param toolName - The skill/tool name that produced this result.
   * @param resultText - The text content of the tool result.
   * @param itemId - The Zotero item this text came from. When absent (web results),
   *                 the text is filed under GLOBAL_ITEM_ID and can only verify
   *                 citations that also lack an attributable item.
   */
  registerToolResult(key: string, toolName: string, resultText: string, itemId?: number): void {
    if (!READING_TOOLS.has(toolName)) {
      return;
    }

    // Store first MAX_CACHED_CHARS characters
    const truncated = resultText.length > MAX_CACHED_CHARS
      ? resultText.substring(0, MAX_CACHED_CHARS)
      : resultText;

    const bucketId = itemId ?? GLOBAL_ITEM_ID;
    const existing = this.resultTexts.get(bucketId);
    if (existing) {
      existing.push(truncated);
    } else {
      this.resultTexts.set(bucketId, [truncated]);
    }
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

      // Layer 1: Compute max similarity against ONLY the cited item's texts.
      // (2026-08 audit fix: previously iterated ALL cached texts, so a claim
      // citing item A could be "verified" by text from item B. Now we only
      // compare against the source text of the item the citation points to.)
      const itemTexts = this.resultTexts.get(cit.itemId);
      let bestSimilarity = 0;
      let bestSourceText = "";
      if (itemTexts) {
        for (const text of itemTexts) {
          const sim = this.overlapSimilarity(claimContext, text);
          if (sim > bestSimilarity) {
            bestSimilarity = sim;
            bestSourceText = text;
          }
        }
      }

      if (bestSimilarity < SIMILARITY_THRESHOLD) {
        // Layer 1 failed — queue for Layer 2 embedding recheck
        pendingRechecks.push({
          itemId: cit.itemId,
          citationIndex: i,
          claimContext,
        });
      } else {
        // Layer 1 passed — check for semantic polarity mismatch before
        // counting as verified. Catches the most dangerous false-positive:
        // same vocabulary but inverted meaning (e.g. "increases" vs "decreases").
        if (
          bestSourceText &&
          this.detectNegationMismatch(claimContext, bestSourceText)
        ) {
          warnings.push({
            itemId: cit.itemId,
            type: "polarity_mismatch",
          });
          annotations.push({
            index: cit.index + cit.length,
            tag: `[POLARITY_MISMATCH]`,
          });
        } else {
          verifiedClaims++;
        }
      }
    }

    // Layer 2: Embedding cosine similarity for Jaccard failures
    const { results: recheckResults, used: embeddingUsed } = await this.runEmbeddingRecheck(pendingRechecks);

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

    // Apply annotations. Must be sorted by index DESCENDING so that earlier
    // insertions don't shift the offsets of later (higher-index) ones.
    // (2026-08 audit fix: the unread and unverified loops each push in
    // descending order within themselves, but the two arrays are concatenated,
    // so the combined order is NOT globally descending — tags could land
    // mid-word or inside [[itemId:N]] tokens. Explicit sort fixes this.)
    annotations.sort((a, b) => b.index - a.index);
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
      embeddingUsed,
    };
  }

  /**
   * Clear all cached state. Call between agent executions.
   */
  reset(): void {
    this.resultTexts.clear();
    this.readItemIds.clear();
    this.resultEmbeddings = null;
  }

  /**
   * Compute overlap-coefficient similarity between two texts.
   *
   * Uses |A∩B| / min(|A|,|B|) — the asymmetric containment measure. This is
   * the right metric for "is this claim (short) contained in this source
   * text (long)?". The prior symmetric Jaccard |A∩B|/|A∪B| was mathematically
   * capped below its own threshold when comparing a ~600-char claim window
   * against an ~8000-char source (2026-08 audit, see archive/research-lifecycle-critique.md §2.1).
   *
   * Tokenizes by splitting on non-alphanumeric/CJK, lowercasing, and
   * filtering tokens shorter than 2 characters (1 for CJK to preserve
   * negation words like 不/无/未).
   *
   * Known limitation: bag-of-words cannot detect semantic inversion
   * (negation flips, quantifier swaps). The {@link detectNegationMismatch}
   * post-check catches directional polarity flips for Layer 1 passes.
   */
  /**
   * Minimum distinct-token count for the SOURCE side (setB). Below this, the
   * text is too short to be a meaningful source (e.g. an error stub like
   * "Section not found" tokenizes to 3 tokens). Without a floor, such a stub
   * can produce a high overlap coefficient (2/3 = 0.67) and falsely verify
   * every claim citing that item. Returning 0 forces the Layer-2 embedding
   * recheck instead of a silent pass.
   */
  private static readonly MIN_SOURCE_TOKENS = 20;

  private overlapSimilarity(a: string, b: string): number {
    const tokenize = (text: string): Set<string> => {
      return new Set(
        text.toLowerCase()
          .split(/[^a-zA-Z0-9\u4e00-\u9fff]+/)
          .filter(w => /[\u4e00-\u9fff]/.test(w) ? w.length >= 1 : w.length >= 2),
      );
    };
    const setA = tokenize(a);
    const setB = tokenize(b);
    if (setA.size === 0 && setB.size === 0) return 1;
    if (setA.size === 0 || setB.size === 0) return 0;
    // Floor: if the source text is too short, overlap is meaningless —
    // a 3-token error stub shouldn't verify a claim. Return 0 so the claim
    // falls through to the embedding recheck (which can still pass it if
    // the embedding model finds semantic overlap).
    if (setB.size < ClaimSourceVerifier.MIN_SOURCE_TOKENS) return 0;
    let intersection = 0;
    for (const w of setA) {
      if (setB.has(w)) intersection++;
    }
    return intersection / Math.min(setA.size, setB.size);
  }

  /**
   * Detect semantic polarity mismatch — the most dangerous false-positive:
   * claim and source share vocabulary (high overlap → Layer 1 passed) but
   * the directional meaning is inverted (e.g. "increases survival" vs
   * "decreases survival").
   *
   * Checks for directional word-pair conflicts: if the claim uses words
   * from one side of a pair (e.g. "increase") and the source uses words
   * from the opposite side (e.g. "decrease"), the polarity is inverted.
   *
   * Not a full NLI classifier — catches the highest-impact cases where
   * the same topic is discussed with opposite conclusions.
   */
  private detectNegationMismatch(claimText: string, sourceText: string): boolean {
    const claimTokens = this.tokenizeForNegation(claimText);
    const sourceTokens = this.tokenizeForNegation(sourceText);

    for (const [setA, setB] of DIRECTIONAL_PAIRS) {
      const claimInA = [...claimTokens].some((t) => setA.has(t));
      const claimInB = [...claimTokens].some((t) => setB.has(t));
      const sourceInA = [...sourceTokens].some((t) => setA.has(t));
      const sourceInB = [...sourceTokens].some((t) => setB.has(t));

      // Claim and source are on opposite sides of a directional pair
      if ((claimInA && sourceInB) || (claimInB && sourceInA)) {
        return true;
      }
    }
    return false;
  }

  /** Tokenizer for negation/polarity checks — preserves CJK single characters. */
  private tokenizeForNegation(text: string): Set<string> {
    return new Set(
      text
        .toLowerCase()
        .split(/[^a-zA-Z0-9\u4e00-\u9fff]+/)
        .filter((w) =>
          /[\u4e00-\u9fff]/.test(w) ? w.length >= 1 : w.length >= 2,
        ),
    );
  }

  /**
   * Layer 2: Embedding cosine similarity recheck for overlap-failed claims.
   *
   * Embeds all claim contexts + the cited item's cached texts, then computes
   * max cosine similarity for each claim against ONLY its cited item's
   * embeddings (per-itemId attribution, matching the Layer 1 fix).
   *
   * @param pending - Layer-1-failed citations to recheck.
   * @returns results: max cosine similarity per claim (same index as `pending`);
   *          used: whether embedding actually ran (false if disabled/failed/no source).
   */
  private async runEmbeddingRecheck(pending: PendingRecheck[]): Promise<{ results: number[]; used: boolean }> {
    if (pending.length === 0 || this.embeddingDisabled || this.resultTexts.size === 0) {
      return { results: pending.map(() => 0), used: false };
    }

    try {
      // Lazy-init EmbeddingsManager via dynamic import
      const { default: embeddingsManager } = await import("../ai/EmbeddingsManager");

      // Cache result embeddings for the lifetime of this verifier instance.
      // resultTexts is Map<itemId, string[]>; we embed every text and keep
      // them grouped by itemId so recheck can attribute per-citation.
      // Skip the GLOBAL_ITEM_ID bucket — citation regex \d+ can never produce
      // -1, so those texts can never match any claim and embedding them is
      // pure cost. (2026-08 audit fix.)
      if (!this.resultEmbeddings) {
        this.resultEmbeddings = new Map<number, number[][]>();
        for (const [itemId, texts] of this.resultTexts) {
          if (itemId === GLOBAL_ITEM_ID) continue;
          const embs = await embeddingsManager.embedBatch(texts);
          this.resultEmbeddings.set(itemId, embs);
        }
      }

      // Embed claim contexts
      const claimTexts = pending.map(p => p.claimContext);
      const claimEmbeddings = await embeddingsManager.embedBatch(claimTexts);

      const { cosineSimilarity: cosSim } = await import("../../utils/cosineSimilarity");

      // For each claim, compare ONLY against its cited item's embeddings
      // (per-itemId attribution — prevents item B's text from verifying a
      // claim attributed to item A).
      // Track whether ANY cited item had embeddings, so `used` reflects
      // whether embedding actually contributed to a verdict (not just ran).
      const results: number[] = [];
      let anyItemHadEmbeddings = false;
      for (let ci = 0; ci < pending.length; ci++) {
        const claimEmb = claimEmbeddings[ci];
        const itemEmbs = this.resultEmbeddings.get(pending[ci].itemId);
        if (itemEmbs) anyItemHadEmbeddings = true;
        let bestSim = 0;
        if (itemEmbs) {
          for (const resultEmb of itemEmbs) {
            const sim = cosSim(claimEmb, resultEmb);
            if (sim > bestSim) {
              bestSim = sim;
            }
          }
        }
        results.push(bestSim);
      }

      // `used` is true only if embedding actually contributed to at least one
      // verdict — i.e. at least one cited item had cached embeddings. If no
      // cited item had embeddings (e.g. all reads went to the GLOBAL bucket),
      // the results are all-zero and embedding provided no information, so
      // report used: false so the caller can surface the degradation honestly.
      return { results, used: anyItemHadEmbeddings };
    } catch (err) {
      // Embedding failed — degrade to Jaccard-only for this call.
      // Don't set embeddingDisabled permanently: transient errors (rate limit, network)
      // should not prevent retrying on the next verify() call.
      Zotero.debug(`[Leadero] ClaimSourceVerifier: embedding recheck failed, degrading to Jaccard-only: ${err}`);
      return { results: pending.map(() => 0), used: false };
    }
  }
}
