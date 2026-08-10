/**
 * TokenBudgetEstimator — Dynamic chars-per-token estimation.
 *
 * Starts at 2.5 (Chinese-mixed text average) and self-calibrates
 * using actual token counts from API responses via exponential moving average.
 */

const INITIAL_CHARS_PER_TOKEN = 2.5;
const EMA_ALPHA = 0.3; // weight of new observation

class TokenBudgetEstimator {
  private charsPerToken = INITIAL_CHARS_PER_TOKEN;

  /**
   * Calibrate the ratio using actual API response data.
   * Call after each API round with the input character count and reported tokens.
   */
  calibrate(totalChars: number, actualInputTokens: number): void {
    if (actualInputTokens <= 0 || totalChars <= 0) return;
    const measured = totalChars / actualInputTokens;
    // Clamp to reasonable range (1..6 chars/token)
    const clamped = Math.max(1, Math.min(6, measured));
    this.charsPerToken = this.charsPerToken * (1 - EMA_ALPHA) + clamped * EMA_ALPHA;
  }

  /**
   * Estimate token count from character count using the calibrated ratio.
   */
  estimate(chars: number): number {
    return Math.ceil(chars / this.charsPerToken);
  }

  /**
   * Get the current chars-per-token ratio (for debugging/testing).
   */
  getCharsPerToken(): number {
    return this.charsPerToken;
  }

  /**
   * Reset to initial ratio (e.g., on session switch).
   */
  reset(): void {
    this.charsPerToken = INITIAL_CHARS_PER_TOKEN;
  }
}

export default new TokenBudgetEstimator();
