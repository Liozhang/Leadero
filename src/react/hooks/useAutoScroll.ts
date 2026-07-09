/**
 * useAutoScroll — Manages auto-scroll behavior for the message thread.
 *
 * Two scroll modes:
 * - 'bottom': immediate scroll to absolute bottom, ALWAYS (user sending message).
 * - 'response': debounced, scrolls to first unread content at viewport top,
 *   only if user hasn't scrolled away during execution.
 *
 * Key behaviors:
 * - Unread tracking: when execution starts, records the last visible agent-run.
 *   When execution ends, positions the next agent-run at viewport top.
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
const RESPONSE_DEBOUNCE_MS = 400;
const BOTTOM_ZONE_RATIO = 0.5;

/**
 * Returns [containerRef, scrollToBottom, userScrolledUp]
 *
 * @param dependency - value that changes when messages or execution state changes
 * @param scrollMode - 'bottom' for immediate bottom scroll, 'response' for positioned reading scroll
 * @param isExecuting - whether agent is currently executing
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
  /** The last visible agent-run element when execution started (for unread tracking) */
  const lastVisibleRunRef = useRef<HTMLElement | null>(null);

  const [userScrolledUp, setUserScrolledUp] = useState(false);

  // Detect user scroll with cumulative upward detection + throttle
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleScroll = () => {
      const scrollTop = el.scrollTop;
      const delta = lastScrollTopRef.current - scrollTop; // positive = scrolled up

      if (Math.abs(scrollTop - lastScrollTopRef.current) < SCROLL_THROTTLE_PX) {
        lastScrollTopRef.current = scrollTop;
        return;
      }

      if (delta > 0) {
        cumulativeUpRef.current += delta;
        if (cumulativeUpRef.current >= CUMULATIVE_UP_THRESHOLD) {
          userScrolledRef.current = true;
          setUserScrolledUp(true);
        }
      } else {
        cumulativeUpRef.current = 0;
        const distanceFromBottom = el.scrollHeight - scrollTop - el.clientHeight;
        if (distanceFromBottom <= el.clientHeight * BOTTOM_ZONE_RATIO) {
          userScrolledRef.current = false;
          setUserScrolledUp(false);
        }
      }

      lastScrollTopRef.current = scrollTop;
    };

    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  // Track execution transitions and snapshot last visible run
  useEffect(() => {
    const wasExecuting = prevIsExecutingRef.current;
    prevIsExecutingRef.current = isExecuting;

    if (!wasExecuting && isExecuting) {
      // Execution just started — snapshot the last visible agent-run
      const el = containerRef.current;
      if (el) {
        const runs = el.querySelectorAll('.leadero-agent-run');
        const viewBottom = el.scrollTop + el.clientHeight;
        let lastVisible: HTMLElement | null = null;
        for (let i = 0; i < runs.length; i++) {
          const run = runs[i] as HTMLElement;
          if (run.offsetTop < viewBottom) {
            lastVisible = run;
          }
        }
        lastVisibleRunRef.current = lastVisible;
      }
      // Reset user-scrolled state for the new execution
      userScrolledRef.current = false;
      cumulativeUpRef.current = 0;
      setUserScrolledUp(false);
    }
  }, [isExecuting]);

  // rAF-based scroll tracking during execution.
  // The scroll container has a fixed size (flex layout); only scrollHeight
  // changes as content grows. ResizeObserver can't detect scrollHeight
  // changes on a fixed-size container, so we poll with rAF but throttle
  // the actual scrollTop assignment to ~10fps to reduce layout thrashing.
  // prevScrollHeightRef is updated every frame to avoid stale references.
  useEffect(() => {
    if (!isExecuting) return;

    let rafId: number;
    let lastScrollTime = 0;
    const SCROLL_THROTTLE_MS = 100;

    const track = (now: number) => {
      const el = containerRef.current;
      if (el) {
        // Always track scrollHeight to keep reference current
        prevScrollHeightRef.current = el.scrollHeight;
        // Throttle the actual scroll assignment
        if (!userScrolledRef.current && now - lastScrollTime >= SCROLL_THROTTLE_MS) {
          lastScrollTime = now;
          el.scrollTop = el.scrollHeight;
        }
      }
      rafId = requestAnimationFrame(track);
    };
    rafId = requestAnimationFrame(track);
    return () => cancelAnimationFrame(rafId);
  }, [isExecuting]);

  // Auto-scroll when dependency changes
  useEffect(() => {
    const effectiveMode = scrollMode;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (effectiveMode === 'bottom') {
      const el = containerRef.current;
      if (!el) return;

      const prevHeight = prevScrollHeightRef.current;
      if (prevHeight > 0 && el.scrollHeight < prevHeight) {
        // Content shrunk — maintain position
      } else {
        userScrolledRef.current = false;
        cumulativeUpRef.current = 0;
        setUserScrolledUp(false);
        el.scrollTop = el.scrollHeight;
      }

      requestAnimationFrame(() => {
        if (el) prevScrollHeightRef.current = el.scrollHeight;
      });
    } else {
      // Assistant response: debounced, scroll to first unread content at viewport top.
      // Only auto-scroll if user hasn't scrolled away during execution.
      debounceTimerRef.current = setTimeout(() => {
        const el = containerRef.current;
        if (!el) return;

        if (!userScrolledRef.current) {
          const prevHeight = prevScrollHeightRef.current;
          if (prevHeight > 0 && el.scrollHeight < prevHeight) {
            // Content shrunk — maintain position
          } else {
            // If already near bottom, scroll to bottom instead of positioning
            // to avoid pulling the viewport away from the latest content.
            const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            if (distanceFromBottom <= el.clientHeight * BOTTOM_ZONE_RATIO) {
              el.scrollTop = el.scrollHeight;
            } else {
              // Find the first unread agent-run (the one after the snapshot)
              const snapshot = lastVisibleRunRef.current;
              const runs = el.querySelectorAll('.leadero-agent-run');
              let target: HTMLElement | undefined;
              if (snapshot) {
                // Find the next run after the snapshot
                let found = false;
                for (let i = 0; i < runs.length; i++) {
                  if (found) {
                    target = runs[i] as HTMLElement;
                    break;
                  }
                  if (runs[i] === snapshot) found = true;
                }
              }
              // Fallback: last run (snapshot may be stale or null)
              if (!target && runs.length > 0) {
                target = runs[runs.length - 1] as HTMLElement;
              }
              if (target) {
                // Position the top of the first unread run at viewport top
                el.scrollTop = target.offsetTop;
              } else {
                el.scrollTop = el.scrollHeight;
              }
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
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  return [containerRef, scrollToBottom, userScrolledUp];
}
