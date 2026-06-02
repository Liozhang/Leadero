/**
 * Paper Scorer — barrel re-export
 *
 * Re-exports quality scoring (heuristicScorePaper, aiScorePaper) and
 * relevance scoring (scoreRelevance) from their sub-modules.
 * Search scoring functions (fuseScores, heuristicScoreSearchResult, etc.)
 * live in src/core/search/scoring/ and are NOT re-exported here.
 */

// Re-export — paper quality & relevance scoring only
export type { ScoreDimension, PaperScore, ScoreFactor } from "./paper-quality-scorer";
export { heuristicScorePaper, aiScorePaper } from "./paper-quality-scorer";
export { scoreRelevance } from "./paper-relevance-scorer";
