/**
 * useAutoScroll — Manages auto-scroll behavior for the message thread.
 * Based on beaver-zotero's useAutoScroll pattern.
 *
 * Key behaviors:
 * - BOTTOM_THRESHOLD (120px): distance from bottom to show scroll-to-bottom button
 * - Cumulative upward scroll (15px): only mark "user scrolled up" after 15px of
 *   cumulative upward scrolling. Downward scroll resets immediately.
 * - Content shrinkage detection: maintain scroll position when content shrinks.
 * - Debounce (150ms): batch rapid dependency changes before checking scroll.
 * - Throttle (10px): ignore scroll events smaller than 10px movement.
 *
 * NOTE: Using `messages.length + isExecuting` as dependency can produce the same
 * value when isExecuting flips false and a new message appears simultaneously
 * (e.g. execution_end + reloadMessages: length+1 + 0 === length + 1). The caller
 * should pass a unique key (like `messages.length * 2 + isExecuting`) or a
 * messages-updated counter to avoid this collision.
 */

import { useEffect, useRef, useCallback, useState } from 'react';

const BOTTOM_THRESHOLD = 120;
const CUMULATIVE_UP_THRESHOLD = 15;
const SCROLL_THROTTLE_PX = 10;
const DEBOUNCE_MS = 150;

/**
 * Returns [containerRef, scrollToBottom, userScrolledUp]
 */
export function useAutoScroll(
  dependency: any,
): [React.RefObject<HTMLDivElement | null>, () => void, boolean] {
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const prevScrollHeightRef = useRef(0);
  const cumulativeUpRef = useRef(0);
  const lastScrollTopRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [userScrolledUp, setUserScrolledUp] = useState(false);

  // Detect user scroll with cumulative upward detection + throttle
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function handleScroll() {
      const scrollTop = el.scrollTop;
      const delta = lastScrollTopRef.current - scrollTop; // positive = scrolled up

      // Throttle: ignore small movements
      if (Math.abs(scrollTop - lastScrollTopRef.current) < SCROLL_THROTTLE_PX) {
        lastScrollTopRef.current = scrollTop;
        return;
      }

      if (delta > 0) {
        // User scrolled up — accumulate
        cumulativeUpRef.current += delta;
        if (cumulativeUpRef.current >= CUMULATIVE_UP_THRESHOLD) {
          userScrolledRef.current = true;
          setUserScrolledUp(true);
        }
      } else {
        // User scrolled down — reset immediately
        cumulativeUpRef.current = 0;
        const distanceFromBottom = el.scrollHeight - scrollTop - el.clientHeight;
        if (distanceFromBottom <= BOTTOM_THRESHOLD) {
          userScrolledRef.current = false;
          setUserScrolledUp(false);
        }
      }

      lastScrollTopRef.current = scrollTop;
    }

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  // Auto-scroll when dependency changes (debounced)
  useEffect(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(() => {
      const el = containerRef.current;
      if (!el) return;

      if (!userScrolledRef.current) {
        const prevHeight = prevScrollHeightRef.current;
        if (prevHeight > 0 && el.scrollHeight < prevHeight) {
          // Content shrunk — maintain position (don't auto-scroll)
        } else {
          el.scrollTop = el.scrollHeight;
        }
      }

      requestAnimationFrame(() => {
        if (el) prevScrollHeightRef.current = el.scrollHeight;
      });
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [dependency]);

  const scrollToBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    userScrolledRef.current = false;
    cumulativeUpRef.current = 0;
    setUserScrolledUp(false);
    el.scrollTop = el.scrollHeight;
  }, []);

  return [containerRef, scrollToBottom, userScrolledUp];
}
