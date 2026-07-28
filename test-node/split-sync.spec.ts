/* eslint-disable no-undef */
/**
 * split-sync.spec — Unit tests for the split-view sync helpers.
 *
 * Covers:
 *   - viewStateToInternal (pageNumber → pageIndex, default fallbacks)
 *   - statesDiffer (page + offset change detection)
 *
 * These are pure functions extracted from splitViewFactory so the sync
 * contract can be verified without a Zotero runtime.
 *
 * Run: npm run test:unit -- split-sync
 */

import { describe, it, expect } from "vitest";
import { viewStateToInternal, statesDiffer } from "../src/core/pdf/splitview/splitViewFactory";

describe("viewStateToInternal", () => {
  it("converts 1-indexed pageNumber to 0-indexed pageIndex", () => {
    expect(viewStateToInternal({ pageNumber: 1, scale: 1, top: 0, left: 0 })).toEqual({
      pageIndex: 0,
      scale: 1,
      top: 0,
      left: 0,
    });
    expect(viewStateToInternal({ pageNumber: 5, scale: 1.5, top: 0.3, left: 0.1 })).toEqual({
      pageIndex: 4,
      scale: 1.5,
      top: 0.3,
      left: 0.1,
    });
  });

  it("defaults pageNumber to 1 when absent (so pageIndex falls back to 0)", () => {
    expect(viewStateToInternal({ scale: 1, top: 0, left: 0 })).toEqual({
      pageIndex: 0,
      scale: 1,
      top: 0,
      left: 0,
    });
  });

  it("defaults scale/top/left to 1/0/0 when absent", () => {
    expect(viewStateToInternal({ pageNumber: 3 })).toEqual({
      pageIndex: 2,
      scale: 1,
      top: 0,
      left: 0,
    });
  });

  it("handles completely empty input", () => {
    expect(viewStateToInternal({})).toEqual({
      pageIndex: 0,
      scale: 1,
      top: 0,
      left: 0,
    });
  });

  it("handles null/undefined fields gracefully", () => {
    expect(viewStateToInternal({ pageNumber: null, scale: undefined, top: null, left: undefined })).toEqual({
      pageIndex: 0,
      scale: 1,
      top: 0,
      left: 0,
    });
  });
});

describe("statesDiffer", () => {
  const base = { pageIndex: 2, top: 0.5, left: 0.2 };

  it("returns true when prev is null (first read)", () => {
    expect(statesDiffer(base, null)).toBe(true);
  });

  it("returns false when states are identical", () => {
    expect(statesDiffer(base, base)).toBe(false);
  });

  it("returns true on pageIndex change", () => {
    expect(statesDiffer({ ...base, pageIndex: 3 }, base)).toBe(true);
  });

  it("returns true when top delta exceeds threshold", () => {
    expect(statesDiffer({ ...base, top: 0.6 }, base, 0.05)).toBe(true);
  });

  it("returns false when top delta is within threshold", () => {
    expect(statesDiffer({ ...base, top: 0.51 }, base, 0.05)).toBe(false);
  });

  it("returns true when left delta exceeds threshold", () => {
    expect(statesDiffer({ ...base, left: 0.4 }, base, 0.1)).toBe(true);
  });

  it("returns false when left delta is within threshold", () => {
    expect(statesDiffer({ ...base, left: 0.21 }, base, 0.1)).toBe(false);
  });

  it("treats undefined/null top/left as 0", () => {
    const curr = { pageIndex: 0, top: undefined, left: null };
    const prev = { pageIndex: 0, top: 0, left: 0 };
    expect(statesDiffer(curr, prev, 0.01)).toBe(false);
  });
});
