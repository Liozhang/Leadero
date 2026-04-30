/**
 * useAutoScroll — Manages auto-scroll behavior for the message thread.
 *
 * Two scroll modes:
 * - 'bottom': immediate scroll to absolute bottom, ALWAYS (user sending message).
 * - 'response': debounced, positions last agent-run at 1/3 viewport for reading,
 *   only if user hasn't scrolled away (>50% viewport from bottom).
 *
 * Key behaviors:
 * - Viewport-relative threshold: user is "away" when scrolled > 50% viewport from bottom.
 *   Scrolling back within that zone re-enables auto-scroll.
 * - Cumulative upward scroll (15px): only mark "user scrolled up" after 15px of
 *   cumulative upward scrolling. Downward scroll resets immediately.
 * - Content shrinkage detection: maintain scroll position when content shrinks.
 * - Debounce (400ms): for 'response' mode, wait for content to settle before positioning.
 * - Throttle (10px): ignore scroll events smaller than 10px movement.
 */

import { useEffect, useRef, useCallback, useState } from 'react';

const CUMULATIVE_UP_THRESHOLD = 15;
const SCROLL_THROTTLE_PX = 10;
const RESPONSE_DEBOUNCE_MS = 400; // longer debounce for streaming content to settle
const BOTTOM_ZONE_RATIO = 0.5; // user must be within bottom 50% viewport to re-enable auto-scroll

/**
 * Returns [containerRef, scrollToBottom, userScrolledUp]
 *
 * @param dependency - value that changes when messages or execution state changes
 * @param scrollMode - 'bottom' for immediate bottom scroll, 'response' for positioned reading scroll
 */
export function useAutoScroll(
  dependency: any,
  scrollMode: 'bottom' | 'response' = 'bottom',
  isExecuting: boolean = false,
): [React.RefObject<HTMLDivElement | null>, () => void, boolean] {
  const containerRef = useRef<HTMLDivElement>(null);
  const userScrolledRef = useRef(false);
  const prevScrollHeightRef = useRef(0);
  const cumulativeUpRef = useRef(0);
  const lastScrollTopRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevIsExecutingRef = useRef(false);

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
        // User scrolled down — reset immediately if within bottom zone
        cumulativeUpRef.current = 0;
        const distanceFromBottom = el.scrollHeight - scrollTop - el.clientHeight;
        if (distanceFromBottom <= el.clientHeight * BOTTOM_ZONE_RATIO) {
          userScrolledRef.current = false;
          setUserScrolledUp(false);
        }
      }

      lastScrollTopRef.current = scrollTop;
    }

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  // Track execution transition for response detection
  useEffect(() => {
    prevIsExecutingRef.current = isExecuting;
  }, [isExecuting]);

  // Auto-scroll when dependency changes
  useEffect(() => {
    const justFinishedExecuting = prevIsExecutingRef.current && !isExecuting;
    // Use 'response' behavior when execution just ended (new assistant message)
    const effectiveMode = justFinishedExecuting ? 'response' : scrollMode;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (effectiveMode === 'bottom') {
      // User message: ALWAYS scroll to bottom immediately, even if user is browsing history
      const el = containerRef.current;
      if (!el) return;

      const prevHeight = prevScrollHeightRef.current;
      if (prevHeight > 0 && el.scrollHeight < prevHeight) {
        // Content shrunk — maintain position
      } else {
        // Reset user-scrolled state since user just sent a message
        userScrolledRef.current = false;
        cumulativeUpRef.current = 0;
        setUserScrolledUp(false);
        el.scrollTop = el.scrollHeight;
      }

      requestAnimationFrame(() => {
        if (el) prevScrollHeightRef.current = el.scrollHeight;
      });
    } else {
      // Assistant response: debounced, position the last agent-run at 1/3 viewport.
      // Only auto-scroll if user hasn't scrolled away (browsing history).
      debounceTimerRef.current = setTimeout(() => {
        const el = containerRef.current;
        if (!el) return;

        if (!userScrolledRef.current) {
          const prevHeight = prevScrollHeightRef.current;
          if (prevHeight > 0 && el.scrollHeight < prevHeight) {
            // Content shrunk — maintain position
          } else {
            // Find the last agent-run element and position it for reading
            const runs = el.querySelectorAll('.leadero-agent-run');
            const lastRun = runs[runs.length - 1] as HTMLElement | undefined;
            if (lastRun) {
              const runTop = lastRun.offsetTop;
              // Position the top of the response at 30% viewport height (= 2/3 down)
              const targetScroll = Math.max(0, runTop - el.clientHeight * 0.3);
              el.scrollTop = targetScroll;
            } else {
              // No agent-run found, scroll to bottom as fallback
              el.scrollTop = el.scrollHeight;
            }
          }
        }

        requestAnimationFrame(() => {
          if (el) prevScrollHeightRef.current = el.scrollHeight;
        });
      }, RESPONSE_DEBOUNCE_MS);
    }

    return () => {
      if (debounceTimerRef.current && effectiveMode !== 'bottom') {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [dependency, scrollMode, isExecuting]);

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
