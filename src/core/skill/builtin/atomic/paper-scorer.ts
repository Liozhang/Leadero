/**
 * Paper Scorer — barrel re-export
 *
 * Split into sub-modules for SRP. All existing import paths remain valid.
 */

// Re-export barrel — 保持所有现有 import 路径不变
export type { ScoreDimension, PaperScore, ScoreFactor } from "./paper-quality-scorer";
export { heuristicScorePaper, aiScorePaper } from "./paper-quality-scorer";
export { scoreRelevance } from "./paper-relevance-scorer";
export { fetchFullText } from "./web-content-fetcher";
export { DOMAIN_AUTHORITY, heuristicScoreSearchResult } from "./search-result-scorer";
export type { SearchResultMeta, HeuristicResult } from "./search-result-scorer";
export { fuseScores } from "./score-fusion";
