/**
 * Citation verification for research-task preset.
 *
 * 3-tier citation verification (R9 invalid / P1 unread / R10 low-similarity),
 * confidence calculation, and quality gates (CoverageCheck & CitationBalanceCheck).
 */

import type { RunState } from "../../types";
import type {
  DimensionCoverageEntry,
  DimensionCoverageSnapshot,
} from "../../../research/types";
import { classifySourceTier } from "../../../research/SourceProvenance";
import {} from "../../../../utils/truncate";
import { tokenize } from "../../../memory/textSimilarity";
import { logError } from "../../../../utils/logger";

// ── Types ──

/**
 * Per-dimension coverage types live in research/types.ts (the base type layer)
 * to avoid a pipeline → research cycle. Re-exported here for preset-local use.
 */
export type { DimensionCoverageEntry, DimensionCoverageSnapshot };

/** Mutable-state key under which buildResult reads the coverage snapshot. */
export const DIMENSION_COVERAGE_KEY = '_dimensionCoverage';

interface VerifyResult {
  content: string;
  invalidCount: number;
  unverifiedCount: number;
  lowSimCount: number;
  retractedCount: number;
  totalCitations: number;
}

// ── Entry Helpers ──

export function getEvidenceEntries(state: RunState): any[] {
  try {
    const adapter = (state.mutable as any)._evidence as
      | { getEntries?: () => any[] }
      | undefined;
    return adapter?.getEntries?.() || [];
  } catch (e) {
    Zotero.debug("[Leadero] citation-verification: " + e);
    return [];
  }
}

// ── Similarity ──

/**
 * Grounding score: what fraction of the CLAIM's distinctive tokens appear in
 * the excerpt. Uses containment (|claim∩excerpt| / |claim|) rather than
 * Jaccard — Jaccard penalizes faithfully-cited claims when the stored excerpt
 * is long (the union dominates and the score collapses below threshold),
 * mass-stripping valid citations. Containment is invariant to excerpt length.
 */
function groundingScore(claimText: string, excerptText: string): number {
  // C1: use the shared CJK-aware tokenizer (bigrams for Chinese/Japanese/Korean).
  // The previous inline tokenizer split on [^a-zA-Z0-9一-鿿]+ which treated an
  // entire Chinese sentence as one token — any paraphrased claim scored 0 and
  // was stripped. The shared tokenizer extracts overlapping 2-char bigrams for
  // CJK text, producing meaningful overlap for non-verbatim claims.
  const claimWords = tokenize(claimText);
  if (claimWords.size === 0) return 1; // nothing distinctive — don't penalize
  const excerptWords = tokenize(excerptText);
  if (excerptWords.size === 0) return 0;
  let intersection = 0;
  for (const word of claimWords) {
    if (excerptWords.has(word)) intersection++;
  }
  return intersection / claimWords.size;
}

// ── Citation Verification (3-tier) ──

export async function verifyCitations(content: string, state: RunState): Promise<VerifyResult> {
  let checkedContent = content;

  // Strip pipeline-internal emission blocks before any citation processing.
  checkedContent = checkedContent
    .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, "")
    .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, "");

  // H6: Normalize common LLM citation-marker variants to canonical
  // [[itemId:N]] BEFORE the R9/P1/R10 tiers run. Without this, format drift
  // ([itemId:5], [[ItemId:5]], [[itemId: 5]], [[item_id:5]]) silently bypasses
  // every verification tier and lands verbatim in the user report — including
  // fabricated ids. Canonicalizing here also makes downstream rendering
  // (References/Bibliography/note spans) consistent.
  checkedContent = checkedContent.replace(
    /\[+\s*item_?id\s*:\s*(\d+)\s*\]+/gi,
    (_full, id) => `[[itemId:${id}]]`,
  );

  // C2: Count post-normalization citation total for the confidence denominator.
  // Must be counted here (after normalization, before stripping) so non-canonical
  // markers are included — the invalid/unverified/lowSim counts below are all
  // computed against normalized content, so the denominator must match.
  const totalCitations = (checkedContent.match(/\[\[itemId:\d+\]\]/g) || []).length;

  const evidenceEntries = getEvidenceEntries(state);

  // R9: Remove invalid citations (itemId not in evidence store)
  const validItemIds = new Set(
    evidenceEntries
      .filter(e => e.parentItemId && e.parentItemId > 0)
      .map(e => e.parentItemId!),
  );
  const flaggedItemIds = new Set<number>();
  let invalidCount = 0;

  checkedContent = checkedContent.replace(
    /\[\[itemId:(\d+)\]\]/g,
    (fullMatch, idStr) => {
      const itemId = parseInt(idStr, 10);
      if (!validItemIds.has(itemId)) {
        flaggedItemIds.add(itemId);
        invalidCount++;
        return "";
      }
      return fullMatch;
    },
  );

  // P1: Remove unread citations (agent cited without reading evidence).
  // The agent may read via get-item includeNotes (noteId tracked in _readNoteIds)
  // OR via PDF/content tools (itemId tracked in _readItemIds, FIX #7).
  const itemIdToNoteId = new Map<number, number>();
  for (const e of evidenceEntries) {
    if (e.parentItemId && e.noteId > 0) itemIdToNoteId.set(e.parentItemId, e.noteId);
  }
  let unverifiedCount = 0;

  const readNoteIds = new Set(state.mutable._readNoteIds || []);
  const readItemIds = new Set(state.mutable._readItemIds || []);

  // M-6: the old `size > 0 || size > 0` guard skipped the whole P1 layer when
  // the agent read NOTHING — the all-fabricated scenario was precisely the
  // one that went unchecked. With both sets empty every non-flagged citation
  // is unread and gets stripped, which is the intended semantics.
  {
    checkedContent = checkedContent.replace(
      /\[\[itemId:(\d+)\]\]/g,
      (fullMatch, idStr) => {
        const itemId = parseInt(idStr, 10);
        if (flaggedItemIds.has(itemId)) return "";
        const noteId = itemIdToNoteId.get(itemId);
        if (
          noteId &&
          validItemIds.has(itemId) &&
          !readNoteIds.has(noteId) &&
          !readItemIds.has(itemId)
        ) {
          flaggedItemIds.add(itemId);
          unverifiedCount++;
          return "";
        }
        return fullMatch;
      },
    );
  }

  // R10: Remove low-similarity citations (modality-adjusted threshold)
  const itemIdToExcerpt = new Map<number, string>();
  for (const e of evidenceEntries) {
    if (e.parentItemId && e.excerpt) itemIdToExcerpt.set(e.parentItemId, e.excerpt);
  }
  let lowSimCount = 0;

  // Build itemId → modality map from ArgumentStore for adaptive threshold.
  // Speculative claims get a HIGHER strip threshold (0.25) — they need
  // stronger textual grounding to survive. Definitive claims get a LOWER
  // threshold (0.10) — we're more lenient because the argument structure
  // already vouches for them. Unknown/probable/possible → default 0.15.
  // (L-11: values updated to match the actual code below — see simThreshold.)
  const itemIdToModality = new Map<number, string>();
  try {
    const { default: argumentStore } = await import("../../../brain/ArgumentStore");
    for (const itemId of validItemIds) {
      const args = await argumentStore.getArgumentsForItem(itemId);
      if (args.length > 0) {
        // Take the weakest (most conservative) modality among all arguments
        // for this item — that's the limiting epistemic state.
        const modalityRanks: Record<string, number> = { definitive: 0, probable: 1, possible: 2, speculative: 3 };
        let weakestRank = -1;
        let weakestModality = "";
        for (const a of args) {
          const rank = modalityRanks[a.modality] ?? 1;
          if (rank > weakestRank) {
            weakestRank = rank;
            weakestModality = a.modality;
          }
        }
        if (weakestModality) itemIdToModality.set(itemId, weakestModality);
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] citation-verification: " + e);
    // ArgumentStore not available — fall back to uniform 0.1 threshold
  }

  if (itemIdToExcerpt.size > 0) {
    checkedContent = checkedContent.replace(
      /\[\[itemId:(\d+)\]\]/g,
      (fullMatch, idStr, offset) => {
        const itemId = parseInt(idStr, 10);
        if (flaggedItemIds.has(itemId)) return "";
        const excerpt = itemIdToExcerpt.get(itemId);
        if (!excerpt) return fullMatch;

        const ctxStart = Math.max(0, offset - 50);
        const ctxEnd = Math.min(checkedContent.length, offset + fullMatch.length + 50);
        // Strip other [[itemId:N]] markers from claimText before similarity.
        const claimText = checkedContent
          .slice(ctxStart, ctxEnd)
          .replace(/\[\[itemId:\d+\]\]/g, " ");

        // Adaptive threshold: weaker modality → higher bar to survive R10.
        // R10 fix: containment (|claim∩excerpt|/|claim|) replaces Jaccard.
        // Containment is diluted by connective prose in the ~100-char claim
        // window, so thresholds stay low: definitive 0.10 / default 0.15 /
        // speculative 0.25. A fabricated citation (0 shared content tokens)
        // scores ~0 and is always stripped; a faithful one sharing key terms
        // scores 0.2+ and survives.
        const modality = itemIdToModality.get(itemId);
        const simThreshold = modality === "speculative" ? 0.25
          : modality === "definitive" ? 0.10
          : 0.15; // probable/possible/unknown → default

        if (groundingScore(claimText, excerpt) < simThreshold) {
          flaggedItemIds.add(itemId);
          lowSimCount++;
          return "";
        }
        return fullMatch;
      },
    );
  }

  // R8: Strip retracted citations (reuse existing RetractionAdapter + Retraction Watch DB)
  let retractedCount = 0;
  try {
    const { default: retractionAdapter } = await import("../../../zotero/retractionAdapter");
    const retractionMap = await retractionAdapter.checkItemsBatch([...validItemIds]);
    const retractedIds = new Set<number>();
    for (const [id, status] of retractionMap) {
      if (status.isRetracted) retractedIds.add(id);
    }
    if (retractedIds.size > 0) {
      checkedContent = checkedContent.replace(
        /\[\[itemId:(\d+)\]\]/g,
        (fullMatch, idStr) => {
          const itemId = parseInt(idStr, 10);
          if (retractedIds.has(itemId)) { retractedCount++; return ""; }
          return fullMatch;
        },
      );
    }
  } catch (e) {     Zotero.debug("[Leadero] citation-verification: " + e);  /* non-blocking — retraction data may not be downloaded yet */ }

  return { content: checkedContent, invalidCount, unverifiedCount, lowSimCount, retractedCount, totalCitations };
}

// ── Confidence ──

export function calculateConfidence(
  totalCitations: number,
  invalidCount: number,
  unverifiedCount: number,
  lowSimCount: number,
  qualityWarningsCount: number = 0,
  dimensionCoverageRatio: number | undefined = undefined,
  crossSoulAssessment?: string,
  retractedCount: number = 0,
  coverageThreshold: number = 0.5,
): number | null {
  // C2: totalCitations is now passed in (post-normalization count from
  // verifyCitations) instead of re-counting from raw content. The old code
  // counted only canonical [[itemId:N]] markers via regex on rawContent,
  // missing non-canonical markers that verifyCitations normalizes before
  // counting flags — numerator/denominator mismatch.
  if (totalCitations === 0) return null;
  const flaggedCount = invalidCount + unverifiedCount + lowSimCount;
  let score = (totalCitations - flaggedCount) / totalCitations;

  // Quality penalty: each warning reduces score by up to 3%, capped at 30%
  const qualityPenalty = Math.min(0.3, qualityWarningsCount * 0.03);
  score -= qualityPenalty;

  // Retraction penalty: each retracted citation is a severe evidence failure
  if (retractedCount > 0) {
    score -= retractedCount * 0.15;
  }

  // Coverage penalty: if dimension coverage is low, penalize proportionally.
  // C4: use the dynamic threshold (passed from the coverage snapshot) instead
  // of a hardcoded 0.5, so the penalty and the warning agree on what "low" means.
  if (dimensionCoverageRatio !== undefined && dimensionCoverageRatio < coverageThreshold) {
    score -= (coverageThreshold - dimensionCoverageRatio) * 0.4;
  }

  // CrossSoul assessment penalty
  if (crossSoulAssessment === 'reject') score -= 0.5;
  else if (crossSoulAssessment === 'revise') score -= 0.2;

  return Math.max(0, Math.round(score * 100) / 100);
}

// ── Quality Gates ──

/**
 * CoverageCheck — flag when cited items cover < threshold of discovered dimensions.
 */
export function checkDimensionCoverage(
  state: RunState,
  sections: [string, unknown][],
  coverageThreshold: number = 0.5,
): string[] {
  // Guard against invalid thresholds.
  const threshold =
    typeof coverageThreshold === "number" && coverageThreshold > 0 && coverageThreshold <= 1
      ? coverageThreshold
      : 0.5;

  const dims = state.mutable._discoveredDimensions as string[] | undefined;
  if (!dims || dims.length === 0) return [];

  // Collect unique cited itemIds across all sections.
  const citedItemIds = new Set<number>();
  for (const [, content] of sections) {
    const text = typeof content === "string" ? content : "";
    for (const m of text.matchAll(/\[\[itemId:(\d+)\]\]/g)) {
      const id = parseInt(m[1], 10);
      if (id > 0) citedItemIds.add(id);
    }
  }
  if (citedItemIds.size === 0) return [];

  // Map itemId → title via evidence entries (preferred) or Zotero.Items.get fallback.
  const entries = getEvidenceEntries(state);
  const itemIdToTitle = new Map<number, string>();
  for (const e of entries) {
    if (e.parentItemId && e.parentItemId > 0 && e.title) {
      itemIdToTitle.set(e.parentItemId, e.title);
    }
  }
  // Fill any gaps with Zotero.Items.get.
  for (const id of citedItemIds) {
    if (!itemIdToTitle.has(id)) {
      try {
        const item = Zotero.Items.get(id);
        const title = item?.getField?.("title");
        if (title) itemIdToTitle.set(id, title);
      } catch (e) {
        Zotero.debug("[Leadero] citation-verification: " + e);
        // skip inaccessible item
      }
    }
  }

  // Count coverage: a dimension is covered if >=1 cited item title matches it.
  // C3: uses the shared CJK-aware tokenize() (imported from textSimilarity).
  // The previous local tokenizer split on /[\s,;.]+/ which produced a single
  // token for entire Chinese dimension strings — overlap was always 0.

  // Collect per-dimension coverage for the structured snapshot (consumed by
  // buildResult → ResearchReport.dimensionCoverage → frontend radar chart).
  // The warning-string return contract is preserved unchanged.
  const coverageEntries: DimensionCoverageEntry[] = [];
  let covered = 0;
  for (const dim of dims) {
    const dimWords = tokenize(dim);
    if (dimWords.size === 0) { covered++; coverageEntries.push({ dimension: dim, covered: true, matchCount: 0 }); continue; }
    let isCovered = false;
    let matchCount = 0;
    for (const id of citedItemIds) {
      const title = itemIdToTitle.get(id);
      if (!title) continue;
      const titleWords = tokenize(title);
      let overlap = 0;
      for (const w of dimWords) { if (titleWords.has(w)) overlap++; }
      // Coverage threshold tightened from 0.1 → 0.3: the old threshold counted
      // a dimension "covered" if just 1 of 10 title tokens matched (e.g.
      // "machine learning applications" covered by any title with "machine"),
      // systematically overstating coverage and inflating confidence.
      if (overlap / dimWords.size >= 0.3) { isCovered = true; matchCount++; }
    }
    if (isCovered) covered++;
    coverageEntries.push({ dimension: dim, covered: isCovered, matchCount });
  }

  const ratio = covered / dims.length;

  // Compute source-tier breakdown for the evidence map UI.
  let sourceTiers: { primary: number; secondary: number; tertiary: number } | undefined;
  try {
    const items = Zotero.Items.get([...citedItemIds]) || [];
    if (items.length > 0) {
      const tiers = { primary: 0, secondary: 0, tertiary: 0 };
      for (const item of items) {
        const tags = (item.getTags?.() || []).map((t: any) => t.tag || "");
        const tier = classifySourceTier(item.itemType, tags);
        tiers[tier]++;
      }
      sourceTiers = tiers;
    }
  } catch (e) {
    // logError 内部守卫（non-blocking；Zotero 不可用时不造新错误）
    logError("citation-verification:", e);
  }

  // Persist structured coverage snapshot for buildResult (non-breaking: the
  // warning-string qualityGate contract is unchanged; this only adds data).
  state.mutable[DIMENSION_COVERAGE_KEY] = {
    dimensions: coverageEntries,
    coveredCount: covered,
    totalCount: dims.length,
    ratio,
    threshold,
    sourceTiers,
  } as DimensionCoverageSnapshot;

  if (ratio < threshold) {
    return [
      `[Coverage] Citations cover only ${covered}/${dims.length} discovered dimensions (${Math.round(ratio * 100)}%, threshold ${Math.round(threshold * 100)}%) — sections may be ignoring major aspects of the question`,
    ];
  }
  return [];
}

/**
 * CitationBalanceCheck — detect citation over-concentration.
 *
 * Three signals (each emits a separate warning):
 *   1. Single itemId cited >40% of the time
 *   2. Single creator accounts for >50% of cited items
 *   3. Single publication year accounts for >50% of cited items
 */
export function checkCitationBalance(
  state: RunState,
  sections: [string, unknown][],
  strict: boolean = false,
): string[] {
  const warnings: string[] = [];

  // Per-domain thresholds — strict mode tightens the bars.
  const sourceThreshold = strict ? 0.25 : 0.4;
  const creatorThreshold = strict ? 0.35 : 0.5;
  const yearThreshold = strict ? 0.4 : 0.5;

  // Tally itemId frequencies across all sections.
  const itemIdCounts = new Map<number, number>();
  let totalCitations = 0;
  for (const [, content] of sections) {
    const text = typeof content === "string" ? content : "";
    for (const m of text.matchAll(/\[\[itemId:(\d+)\]\]/g)) {
      const id = parseInt(m[1], 10);
      if (id > 0) {
        itemIdCounts.set(id, (itemIdCounts.get(id) ?? 0) + 1);
        totalCitations++;
      }
    }
  }
  if (totalCitations === 0) return warnings;

  // Signal 1: single source over threshold
  let maxItemId = -1;
  let maxItemCount = 0;
  for (const [id, count] of itemIdCounts) {
    if (count > maxItemCount) { maxItemCount = count; maxItemId = id; }
  }
  if (maxItemId > 0 && maxItemCount / totalCitations > sourceThreshold) {
    warnings.push(
      `[CitationBalance] Single source itemId:${maxItemId} accounts for ${maxItemCount}/${totalCitations} citations (${Math.round(maxItemCount / totalCitations * 100)}%, threshold ${Math.round(sourceThreshold * 100)}%) — over-reliance detected`,
    );
  }

  // Signals 2 & 3 require Zotero item metadata. Resolve unique itemIds in bulk.
  const uniqueIds = [...itemIdCounts.keys()];
  const itemsById = new Map<number, any>();
  try {
    const items = Zotero.Items.get(uniqueIds) || [];
    for (const item of items) {
      if (item?.id) itemsById.set(item.id, item);
    }
  } catch (e) {
    Zotero.debug("[Leadero] citation-verification: " + e);
    // best-effort
  }

  if (itemsById.size === 0) return warnings;

  // Signal 2: single creator >50% of cited items (weighted by citation count)
  const creatorCounts = new Map<string, number>();
  let creatorTotal = 0;
  for (const [id, citeCount] of itemIdCounts) {
    const item = itemsById.get(id);
    if (!item) continue;
    try {
      const creators = item.getCreators?.() || [];
      if (creators.length === 0) continue;
      const first = creators[0];
      const key = first?.lastName || first?.name || "Unknown";
      creatorCounts.set(key, (creatorCounts.get(key) ?? 0) + citeCount);
      creatorTotal += citeCount;
    } catch (e) {
      Zotero.debug("[Leadero] citation-verification: " + e);
      // skip item
    }
  }
  if (creatorTotal > 0) {
    let topCreator = "";
    let topCreatorCount = 0;
    for (const [name, count] of creatorCounts) {
      if (count > topCreatorCount) { topCreatorCount = count; topCreator = name; }
    }
    if (topCreator && topCreatorCount / creatorTotal > creatorThreshold) {
      warnings.push(
        `[CitationBalance] Author "${topCreator}" accounts for ${topCreatorCount}/${creatorTotal} cited items (${Math.round(topCreatorCount / creatorTotal * 100)}%, threshold ${Math.round(creatorThreshold * 100)}%) — consider diversifying sources`,
      );
    }
  }

  // Signal 3: single year >50% of cited items (weighted)
  const yearCounts = new Map<string, number>();
  let yearTotal = 0;
  for (const [id, citeCount] of itemIdCounts) {
    const item = itemsById.get(id);
    if (!item) continue;
    try {
      const date = item.getField?.("date");
      if (!date) continue;
      const yearMatch = String(date).match(/\d{4}/);
      if (!yearMatch) continue;
      const year = yearMatch[0];
      yearCounts.set(year, (yearCounts.get(year) ?? 0) + citeCount);
      yearTotal += citeCount;
    } catch (e) {
      Zotero.debug("[Leadero] citation-verification: " + e);
      // skip item
    }
  }
  if (yearTotal > 0) {
    let topYear = "";
    let topYearCount = 0;
    for (const [year, count] of yearCounts) {
      if (count > topYearCount) { topYearCount = count; topYear = year; }
    }
    if (topYear && topYearCount / yearTotal > yearThreshold) {
      warnings.push(
        `[CitationBalance] Year ${topYear} accounts for ${topYearCount}/${yearTotal} cited items (${Math.round(topYearCount / yearTotal * 100)}%, threshold ${Math.round(yearThreshold * 100)}%) — recentism bias detected`,
      );
    }
  }

  // Signal 4: Source-tier concentration
  // tertiary > 60% → over-reliance on secondary/tertiary retellings
  // primary = 0 and total > 10 → no first-hand evidence for core claims
  {
    const tierCounts = { primary: 0, secondary: 0, tertiary: 0 };
    let tierTotal = 0;
    for (const [id, citeCount] of itemIdCounts) {
      const item = itemsById.get(id);
      if (!item) continue;
      try {
        const tags = (item.getTags?.() || []).map((t: any) => t.tag || "");
        const tier = classifySourceTier(item.itemType, tags);
        tierCounts[tier] += citeCount;
        tierTotal += citeCount;
      } catch (e) {         Zotero.debug("[Leadero] citation-verification: " + e);  /* skip */ }
    }
    if (tierTotal > 0) {
      const tertiaryRatio = tierCounts.tertiary / tierTotal;
      if (tertiaryRatio > 0.6) {
        warnings.push(
          `[SourceDiversity] ${Math.round(tertiaryRatio * 100)}% of citations are tertiary sources (blogs, news, web) — over-reliance on retellings rather than primary evidence`,
        );
      }
      if (tierCounts.primary === 0 && tierTotal > 10) {
        warnings.push(
          `[SourceDiversity] No primary sources cited — core claims lack first-hand evidence (original research, raw data, or primary documents)`,
        );
      }
    }
  }

  // Signal 5: Language diversity
  // Only one language and total > 20 → potential linguistic bias
  {
    const langCounts = new Map<string, number>();
    let langTotal = 0;
    for (const [id, citeCount] of itemIdCounts) {
      const item = itemsById.get(id);
      if (!item) continue;
      try {
        const lang = item.getField?.("language") || "unknown";
        langCounts.set(lang, (langCounts.get(lang) ?? 0) + citeCount);
        langTotal += citeCount;
      } catch (e) {         Zotero.debug("[Leadero] citation-verification: " + e);  /* skip */ }
    }
    if (langTotal > 20 && langCounts.size === 1) {
      const [onlyLang] = langCounts.keys();
      if (onlyLang !== "unknown") {
        warnings.push(
          `[SourceDiversity] All ${langTotal} citations are in a single language ("${onlyLang}") — consider including non-${onlyLang} sources to mitigate linguistic bias`,
        );
      }
    }
  }

  // Signal 6: Evidence staleness
  // > 50% of citations older than 10 years → evidence may be outdated
  {
    const currentYear = new Date().getFullYear();
    const tenYearsAgo = currentYear - 10;
    let oldCitations = 0;
    let datedTotal = 0;
    for (const [id, citeCount] of itemIdCounts) {
      const item = itemsById.get(id);
      if (!item) continue;
      try {
        const date = item.getField?.("date");
        if (!date) continue;
        const yearMatch = String(date).match(/\d{4}/);
        if (!yearMatch) continue;
        const year = parseInt(yearMatch[0], 10);
        datedTotal += citeCount;
        if (year < tenYearsAgo) oldCitations += citeCount;
      } catch (e) {         Zotero.debug("[Leadero] citation-verification: " + e);  /* skip */ }
    }
    if (datedTotal > 10 && oldCitations / datedTotal > 0.5) {
      warnings.push(
        `[SourceDiversity] ${Math.round(oldCitations / datedTotal * 100)}% of dated citations are older than 10 years (${oldCitations}/${datedTotal}) — evidence may be outdated, verify against recent literature`,
      );
    }
  }

  return warnings;
}
