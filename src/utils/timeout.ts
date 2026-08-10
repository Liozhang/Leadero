/**
 * withTimeout — wrap an arbitrary promise with a wall-clock timeout.
 *
 * The timeout rejection is distinguishable from a normal business error by its
 * message ("… timed out after …ms"), so callers can decide whether to retry,
 * degrade, or surface a user-facing warning.
 *
 * The race winner triggers cleanup on the loser via .finally() so we do not
 * leak timers after either path resolves/rejects.
 */

export function withTimeout<T>(promise: Promise<T>, ms: number, label = "operation"): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  });
}
