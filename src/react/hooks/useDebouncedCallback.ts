import { useRef, useEffect, useCallback } from 'react';

/**
 * Returns a debounced version of `callback` that delays invocation until
 * `delay` ms have elapsed without further calls. Always invokes the latest
 * closure (callbackRef), so props/state captured at call time stay fresh.
 *
 * Cleans up any pending timer on unmount — no setState-after-unmount warnings.
 */
export function useDebouncedCallback<T extends (...args: any[]) => void>(
  callback: T,
  delay: number,
): T {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbackRef = useRef(callback);

  // Keep latest closure without re-creating the debounced function
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  // Clear any pending timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return useCallback((...args: Parameters<T>) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      callbackRef.current(...args);
    }, delay);
  }, [delay]) as T;
}
