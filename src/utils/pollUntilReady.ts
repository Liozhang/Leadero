/**
 * Polls until a condition is met, then executes an action.
 * Returns an abort function to cancel the poll at any time.
 */
export function pollUntilReady(
  check: () => boolean,
  action: () => void,
  maxAttempts = 50,
  interval = 200,
): () => void {
  if (check()) { action(); return () => {}; }
  let attempts = 0;
  const id = setInterval(() => {
    if (check() || ++attempts > maxAttempts) {
      clearInterval(id);
      if (check()) action();
    }
  }, interval);
  return () => clearInterval(id);
}
