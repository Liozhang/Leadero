/**
 * Score Fusion — combines AI and heuristic scores
 *
 * Extracted from paper-scorer.ts for SRP.
 */

/**
 * Fuse AI and heuristic scores
 *
 * - AI success: aiScore * aiWeight + heuristicScore * (1 - aiWeight)
 * - AI failure (aiScore === 0): heuristicScore * 0.6, capped at 50
 */
export function fuseScores(
  aiScore: number,
  heuristicScore: number,
  aiWeight: number = 0.8,
): number {
  if (aiScore === 0) {
    return Math.round(Math.min(heuristicScore * 0.6, 50));
  }
  return Math.round(aiScore * aiWeight + heuristicScore * (1 - aiWeight));
}
