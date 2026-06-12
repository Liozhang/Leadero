/**
 * Academic Article Scorer — 4-dimension academic-specific scoring
 *
 * Ported from spider_article/src/academic/scoring.py.
 * Complements the general heuristicScoreSearchResult() with academic-specific dimensions.
 *
 * Dimensions (total 0-100):
 *   1. Citation Impact      (0-30)
 *   2. Journal Tier         (0-30)
 *   3. Recency              (0-15)
 *   4. Peer Review Status   (0-15)
 */

import type { ScoreFactor } from "../../skill/builtin/atomic/paper-quality-scorer";

// ---------------------------------------------------------------------------
// Input / Output types
// ---------------------------------------------------------------------------

/** Input metadata for academic scoring */
export interface AcademicArticleMeta {
  title: string;
  abstract: string;
  citationCount: number;
  year: number | string;
  source: string;
  /** Journal / conference / container title */
  containerTitle?: string;
  /** e.g. "journalArticle" | "preprint" | "conferencePaper" | "review" */
  publicationType?: string;
  /** DOI — presence implies formal publication */
  doi?: string;
}

/** Output of academic scoring */
export interface AcademicScorerResult {
  /** Total score 0-100 */
  score: number;
  /** Per-dimension breakdown */
  factors: ScoreFactor[];
}

// ---------------------------------------------------------------------------
// Scoring helpers
// ---------------------------------------------------------------------------

function citationScore(citations: number): number {
  if (citations > 100) return 30;
  if (citations > 50)  return 25;
  if (citations > 20)  return 20;
  if (citations > 5)   return 12;
  if (citations > 0)   return 6;
  return 0;
}

function journalTierScore(containerTitle: string | undefined, source: string): number {
  const domainLower = (source ?? "").toLowerCase();
  if (domainLower.includes(".edu") || domainLower.includes("ac.")) return 12;
  if (domainLower.includes("doi.org")) return 8;
  return 5;
}

function recencyScore(year: number | string): number {
  if (year === undefined || year === null || year === "") return 3;

  const pubYear = typeof year === "string"
    ? parseInt(year.match(/\d{4}/)?.[0] ?? "0", 10)
    : year;

  if (isNaN(pubYear) || pubYear === 0) return 3;

  const currentYear = new Date().getFullYear();
  if (pubYear === currentYear)     return 15;
  if (pubYear === currentYear - 1) return 12;
  if (pubYear >= currentYear - 2)  return 8;
  return 3;
}

function peerReviewScore(publicationType: string | undefined, doi: string | undefined): number {
  const hasDoi = !!doi;
  const pt = (publicationType ?? "").toLowerCase();

  if (pt === "journalarticle" || pt === "journal_article" || pt === "journal article") return 15;
  if (pt === "review")                    return 15;
  if (pt === "clinicaltrial" || pt === "clinical_trial") return 15;
  if (pt === "preprint")                  return hasDoi ? 10 : 5;
  if (pt === "conferencepaper" || pt === "conference_paper") return 8;

  // Unknown type: DOI implies formal publication
  return hasDoi ? 10 : 3;
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/**
 * Score an academic article across 4 dimensions.
 *
 * Total: 0-100 (citation 33 + journal 33 + recency 17 + peerReview 17).
 */
export function scoreAcademicArticle(meta: AcademicArticleMeta): AcademicScorerResult {
  const factors: ScoreFactor[] = [];

  // 1. Citation Impact (0-30)
  const s1 = citationScore(meta.citationCount);
  factors.push({
    name: "Citation Impact",
    score: s1,
    weight: 0.33,
    contribution: s1 * 0.33,
    note: `${meta.citationCount} citations`,
  });

  // 2. Journal Tier (0-30)
  const s2 = journalTierScore(meta.containerTitle, meta.source);
  factors.push({
    name: "Journal Tier",
    score: s2,
    weight: 0.33,
    contribution: s2 * 0.33,
    note: meta.containerTitle ?? meta.source,
  });

  // 3. Recency (0-15)
  const s3 = recencyScore(meta.year);
  factors.push({
    name: "Recency",
    score: s3,
    weight: 0.17,
    contribution: s3 * 0.17,
    note: `${meta.year}`,
  });

  // 4. Peer Review Status (0-15)
  const s4 = peerReviewScore(meta.publicationType, meta.doi);
  factors.push({
    name: "Peer Review",
    score: s4,
    weight: 0.17,
    contribution: s4 * 0.17,
    note: meta.publicationType ?? (meta.doi ? "has DOI" : "unknown"),
  });

  const total = Math.round(factors.reduce((sum, f) => sum + f.contribution, 0));

  return { score: total, factors };
}