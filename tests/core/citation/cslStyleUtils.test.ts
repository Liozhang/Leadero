/**
 * Unit tests for isNumericStyle — drives whether resolveCitations uses CSL preview
 * (author-date) or first-appearance index numbering (numeric).
 */
import { describe, it, expect } from "vitest";
import { isNumericStyle } from "../../../src/core/citation/cslStyleUtils";

describe("isNumericStyle", () => {
  it("flags explicit numeric / ieee / vancouver / gb7714-numeric", () => {
    expect(isNumericStyle("ieee")).toBe(true);
    expect(isNumericStyle("vancouver")).toBe(true);
    expect(isNumericStyle("gb7714-2015-numeric")).toBe(true);
    expect(isNumericStyle("nature")).toBe(true);
    expect(isNumericStyle("acm-sig")).toBe(true);
    expect(isNumericStyle("ieee-with-url")).toBe(true);
  });

  it("treats author-date styles as non-numeric", () => {
    expect(isNumericStyle("apa")).toBe(false);
    expect(isNumericStyle("gb7714-2015-author-date")).toBe(false);
    expect(isNumericStyle("springer-basic-author-date")).toBe(false);
    expect(isNumericStyle("mla")).toBe(false);
    expect(isNumericStyle("chicago")).toBe(false);
  });

  it("handles empty / nullish safely", () => {
    expect(isNumericStyle("")).toBe(false);
    expect(isNumericStyle(undefined)).toBe(false);
    expect(isNumericStyle(null)).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isNumericStyle("IEEE")).toBe(true);
    expect(isNumericStyle("Vancouver")).toBe(true);
  });
});
