/**
 * sessionsPagination atoms — pagination state contract test (P0 UI optimization)
 *
 * Verifies the new pagination atoms added alongside sessionsAtom:
 *   - hasMoreSessionsAtom (default true: assume more until first load completes)
 *   - sessionsOffsetAtom  (default 0: nothing loaded yet)
 *   - isLoadingMoreSessionsAtom (default false)
 *
 * These atoms back the incremental "load more" flow in SessionPane/SessionList,
 * decoupling the session collection from full in-memory loads.
 */
import { describe, it, expect } from "vitest";
import { createStore } from "jotai";
import {
  sessionsAtom,
  hasMoreSessionsAtom,
  sessionsOffsetAtom,
  isLoadingMoreSessionsAtom,
} from "../../../src/react/atoms/sidebar";

describe("sessions pagination atoms", () => {
  it("sessionsAtom starts empty", () => {
    const store = createStore();
    expect(store.get(sessionsAtom)).toEqual([]);
  });

  it("hasMoreSessionsAtom defaults to true (optimistic)", () => {
    const store = createStore();
    expect(store.get(hasMoreSessionsAtom)).toBe(true);
  });

  it("sessionsOffsetAtom defaults to 0", () => {
    const store = createStore();
    expect(store.get(sessionsOffsetAtom)).toBe(0);
  });

  it("isLoadingMoreSessionsAtom defaults to false", () => {
    const store = createStore();
    expect(store.get(isLoadingMoreSessionsAtom)).toBe(false);
  });

  it("simulates a first-page load: set sessions + offset + hasMore", () => {
    const store = createStore();
    const page = [{ id: "s1" }, { id: "s2" }] as any;

    store.set(sessionsAtom, page);
    store.set(sessionsOffsetAtom, page.length);
    store.set(hasMoreSessionsAtom, page.length < 10); // total=10

    expect(store.get(sessionsAtom)).toHaveLength(2);
    expect(store.get(sessionsOffsetAtom)).toBe(2);
    expect(store.get(hasMoreSessionsAtom)).toBe(true);
  });

  it("simulates loading a second page: append + advance offset", () => {
    const store = createStore();
    const page1 = [{ id: "s1" }, { id: "s2" }] as any;
    const page2 = [{ id: "s3" }, { id: "s4" }] as any;

    store.set(sessionsAtom, page1);
    store.set(sessionsOffsetAtom, page1.length);

    // Append page2 (the pattern SessionPane.loadMoreSessions uses)
    store.set(sessionsAtom, (prev) => [...prev, ...page2]);
    store.set(sessionsOffsetAtom, (prev) => prev + page2.length);

    expect(store.get(sessionsAtom)).toHaveLength(4);
    expect(store.get(sessionsOffsetAtom)).toBe(4);
  });

  it("simulates end of pagination: hasMore flips to false", () => {
    const store = createStore();
    const total = 1;
    const loaded = 1;
    store.set(sessionsAtom, [{ id: "s1" }] as any);
    store.set(sessionsOffsetAtom, loaded);
    // hasMore = loaded < total → false when everything is loaded
    store.set(hasMoreSessionsAtom, loaded < total);

    expect(store.get(hasMoreSessionsAtom)).toBe(false);
  });

  it("isLoadingMore toggles during a fetch", () => {
    const store = createStore();
    expect(store.get(isLoadingMoreSessionsAtom)).toBe(false);
    store.set(isLoadingMoreSessionsAtom, true);
    expect(store.get(isLoadingMoreSessionsAtom)).toBe(true);
    store.set(isLoadingMoreSessionsAtom, false);
    expect(store.get(isLoadingMoreSessionsAtom)).toBe(false);
  });
});
