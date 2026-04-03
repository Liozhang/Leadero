/**
 * Utility helper functions
 */

/**
 * Generate a UUID v4-compatible identifier
 * Format: timestamp_random
 */
export function generateUUID(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Generate a prefixed UUID
 */
export function generatePrefixedId(prefix: string): string {
  return `${prefix}_${generateUUID()}`;
}

/**
 * Deep clone an object
 */
export function deepClone<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

/**
 * Delay for specified milliseconds
 */
export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry a function with exponential backoff
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  baseDelay: number = 1000
): Promise<T> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      lastError = error;

      if (attempt === maxAttempts) {
        break;
      }

      const delay = calculateBackoff(attempt, baseDelay);
      await delayPromise(delay);
    }
  }

  throw lastError;
}

function calculateBackoff(attempt: number, baseDelay: number): number {
  const exp = Math.min(attempt, 10);
  const delay = baseDelay * Math.pow(2, exp);
  const jitter = Math.random() * 0.3 * delay;
  return Math.floor(delay + jitter);
}

function delayPromise(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
