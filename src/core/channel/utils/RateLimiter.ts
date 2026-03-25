/**
 * RateLimiter - Token bucket rate limiting
 *
 * Implements the token bucket algorithm for rate limiting.
 * Tokens are refilled over time, and each request consumes one token.
 * If no tokens are available, the request waits until tokens are available.
 *
 * @module core/channel/utils/RateLimiter
 */

/**
 * Token bucket rate limiter
 */
export class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly capacity: number;
  private readonly refillRate: number; // tokens per millisecond

  /**
   * Create a new rate limiter
   *
   * @param requestsPerSecond - Maximum requests per second
   */
  constructor(requestsPerSecond: number) {
    this.capacity = requestsPerSecond;
    this.tokens = requestsPerSecond;
    this.refillRate = requestsPerSecond / 1000;
    this.lastRefill = Date.now();
  }

  /**
   * Acquire a token (wait if necessary)
   * If tokens are available, returns immediately.
   * Otherwise, waits until enough tokens are available.
   */
  async acquire(): Promise<void> {
    this.refill();

    if (this.tokens >= 1) {
      this.tokens--;
      return;
    }

    // Calculate wait time needed
    const waitTime = (1 - this.tokens) / this.refillRate;

    // Wait a minimum of 1ms to avoid tight loops
    const actualWaitTime = Math.max(1, Math.floor(waitTime));

    await new Promise(resolve => setTimeout(resolve, actualWaitTime));

    // Refill again after waiting
    this.refill();
    this.tokens--;
  }

  /**
   * Try to acquire a token without waiting
   *
   * @returns true if a token was acquired, false otherwise
   */
  tryAcquire(): boolean {
    this.refill();

    if (this.tokens >= 1) {
      this.tokens--;
      return true;
    }

    return false;
  }

  /**
   * Get the current number of available tokens
   */
  getAvailableTokens(): number {
    this.refill();
    return this.tokens;
  }

  /**
   * Refill tokens based on elapsed time
   */
  private refill(): void {
    const now = Date.now();
    const elapsed = now - this.lastRefill;
    const tokensToAdd = elapsed * this.refillRate;

    this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
    this.lastRefill = now;
  }

  /**
   * Reset the rate limiter (clear all tokens)
   */
  reset(): void {
    this.tokens = this.capacity;
    this.lastRefill = Date.now();
  }
}
