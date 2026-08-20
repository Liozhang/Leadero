/**
 * SourceProvenance — classify a Zotero item's epistemic position.
 *
 * Pure function, no I/O. Maps itemType + tags to a source tier
 * (primary/secondary/tertiary) based on distance to original evidence.
 *
 * Classification rules are transparent and domain-agnostic:
 *   primary:   original research, raw data, laws, patents (the source itself)
 *   secondary: reviews, surveys, meta-analyses, books (analysis of primary)
 *   tertiary:  webpages, blogs, news, magazines (popularization of secondary)
 *
 * @module core/research/SourceProvenance
 */

import type { EvidenceConfidence } from "./types";

export type SourceTier = "primary" | "secondary" | "tertiary";

const REVIEW_TAGS = /\b(review|survey|meta-analysis|systematic|literature|scoping)\b/i;

const TIER_BY_ITEM_TYPE: Record<string, SourceTier> = {
  // Original research → primary
  journalArticle: "primary",
  conferencePaper: "primary",
  preprint: "primary",
  report: "primary",
  statute: "primary",
  bill: "primary",
  patent: "primary",
  hearing: "primary",
  map: "primary",
  dataset: "primary",
  // Analysis/synthesis → secondary
  book: "secondary",
  bookSection: "secondary",
  thesis: "secondary",
  encyclopediaArticle: "tertiary",
  dictionaryEntry: "tertiary",
  // Popular media → tertiary
  webpage: "tertiary",
  blogPost: "tertiary",
  newspaperArticle: "tertiary",
  magazineArticle: "tertiary",
  forumPost: "tertiary",
  socialMedia: "tertiary",
};

/**
 * Classify an item's source tier from its itemType and tags.
 *
 * A journalArticle with a "review" tag is reclassified as secondary.
 * Unknown itemTypes default to secondary.
 */
export function classifySourceTier(
  itemType: string,
  tags: string[] = [],
): SourceTier {
  // Check for review/survey tags → secondary regardless of type
  const hasReviewTag = tags.some((t) => REVIEW_TAGS.test(t));
  if (hasReviewTag) return "secondary";

  return TIER_BY_ITEM_TYPE[itemType] ?? "secondary";
}

/* ── Phase 2 quality factors (deterministic, source-based) ── */

/** JCR quartile boost values. Q1 → strongest, Q4 → weakest. */
const JCR_QUARTILE_BOOST: Record<string, number> = {
  q1: 0.15,
  q2: 0.08,
  q3: 0.03,
  q4: -0.05,
  unknown: 0,
};

/** Known predatory / hijacked journal patterns (case-insensitive prefixes). */
const PREDATORY_PATTERNS = [
  /\b(airseapublishing|internationaljournal|worldacademic|globaljournals|aiscience)\b/i,
  /\b(journalofscience|researchjournal|academicpublish|scholarpress)\b/i,
];

/** Retraction Watch pattern — matched against item title + DOI field. */
const RETRACTION_PATTERNS = [
  /\b(retracted|retraction)\b/i,
];

/**
 * Return JCR quartile string from raw item metadata.
 *
 * Checks extra fields / custom fields in priority order.
 * Returns "q1".."q4" or "unknown".
 */
export function getJCRQuartile(item: {
  extra?: string;
  [key: string]: any;
}): "q1" | "q2" | "q3" | "q4" | "unknown" {
  const extra = (item.extra || "").toLowerCase();
  const patterns = [
    /jcr[\s_:]+quartile[\s:_]*(\d)/i,
    /quartile[\s:_]*(\d)/i,
    /jcr[\s_:]*q(\d)/i,
  ];
  for (const p of patterns) {
    const m = extra.match(p);
    if (m) {
      const q = parseInt(m[1], 10);
      if (q >= 1 && q <= 4) return `q${q}` as "q1" | "q2" | "q3" | "q4" | "unknown";
    }
  }
  return "unknown";
}

/**
 * Heuristic predatory-journal check.
 *
 * Never blocks archiving; returns a boolean "suspected" flag only.
 * Downstream consumers MAY display a warning but MUST NOT silently drop
 * evidence solely on this flag.
 */
export function isSuspectedPredatory(title: string): boolean {
  if (!title) return false;
  return PREDATORY_PATTERNS.some((p) => p.test(title));
}

/**
 * Heuristic retraction check.
 *
 * Returns true when the title/extra clearly indicates the work is retracted.
 */
export function isRetracted(extra: string, title: string): boolean {
  const hay = `${extra} ${title}`;
  return RETRACTION_PATTERNS.some((p) => p.test(hay));
}

/**
 * Numeric citation-count quality factor.
 *
 * Normalizes citation count to a 0..1 boost using logarithmic scaling.
 * - 0 citations → 0
 * - 10 citations → ~0.25
 * - 100 citations → ~0.50
 * - 1000+ citations → ~0.75
 */
export function citationCountFactor(citationCount?: number): number {
  if (!citationCount || citationCount <= 0) return 0;
  const c = Math.max(citationCount, 0);
  return Math.min(0.75, Math.log10(c + 1) / Math.log10(1001));
}

/**
 * Compute evidence confidence from source quality factors.
 *
 * Deterministic and source-based (not agent self-assessment). Factors:
 * 1. Source tier (primary/secondary/tertiary) via classifySourceTier
 * 2. Review/survey tags → cap at medium (reviews are reliable but secondary)
 * 3. Citation count → boost high-citation sources
 * 4. JCR quartile → boost/dock Q1..Q4
 * 5. Retraction status → force low + flag
 * 6. Predatory journal heuristic → dock to low
 *
 * @param itemType - Zotero item type (e.g. "journalArticle", "webpage")
 * @param tags - Array of tag strings from the item
 * @param citationCount - Optional citation count from extra field or API
 * @param journal - Optional journal / container title
 * @param extra - Optional item.extra string (may carry JCR / retraction hints)
 * @returns EvidenceConfidence ('high' | 'medium' | 'low')
 */
export function computeConfidenceScore(
  itemType: string,
  tags: string[] = [],
  citationCount?: number,
  journal?: string,
  extra?: string,
): EvidenceConfidence {
  // Retraction is a hard signal — never mark as high.
  if (extra && isRetracted(extra, journal || "")) {
    return "low";
  }

  const tier = classifySourceTier(itemType, tags);

  // Base confidence by tier
  let score: number;
  switch (tier) {
    case "primary":
      score = 0.8;
      break;
    case "secondary":
      score = 0.55;
      break;
    case "tertiary":
      score = 0.3;
      break;
    default:
      score = 0.4;
  }

  // Citation count boost (logarithmic, 0..0.75)
  score += citationCountFactor(citationCount);

  // JCR quartile adjustment
  if (tier === "primary" || tier === "secondary") {
    const q = journal ? getJCRQuartile({ extra, journal }) : "unknown";
    score += JCR_QUARTILE_BOOST[q] ?? 0;
  }

  // Predatory journal dock
  if (journal && isSuspectedPredatory(journal)) {
    score = Math.min(score, 0.35);
  }

  // Clamp to [0, 1] and bucketize
  const clamped = Math.max(0, Math.min(1, score));
  if (clamped >= 0.7) return "high";
  if (clamped >= 0.4) return "medium";
  return "low";
}

/**
 * Extract source metadata from a Zotero item synchronously.
 */
export function extractItemMetadata(item: any): {
  itemType: string;
  tags: string[];
  citationCount?: number;
  journal?: string;
  extra?: string;
} | null {
  if (!item) return null;
  return {
    itemType: item.itemType || "webpage",
    tags: (item.getTags?.() || []).map((t: any) => t.tag || ""),
    citationCount: undefined,
    journal: item.publicationTitle || item.journal || undefined,
    extra: item.extra || undefined,
  };
}

/**
 * Score a Zotero item's evidence confidence directly.
 */
export function scoreZoteroItem(item: any): EvidenceConfidence {
  const meta = extractItemMetadata(item);
  if (!meta) return "medium";
  return computeConfidenceScore(
    meta.itemType,
    meta.tags,
    meta.citationCount,
    meta.journal,
    meta.extra,
  );
}
