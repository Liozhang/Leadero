/**
 * Unit tests for preprocessCitations — citation marker → HTML span transform.
 *
 * Covers backward compatibility (plain / :page= / :ann= markers unchanged) and
 * the new §8 embedded-evidence metadata (|title=…|doi=…|url=…|verified=…) which
 * becomes data-* attributes + a native hover tooltip.
 */
import { describe, it, expect } from "vitest";
import { preprocessCitations } from "../../../../../src/react/components/Markdown/preprocess/citations";

describe("preprocessCitations — itemId markers", () => {
  it("renders plain [[itemId:N]] as a citation-link span (backward compat)", () => {
    const out = preprocessCitations("See [[itemId:123]].");
    expect(out).toContain('<span class="citation-link" data-item-id="123">[123]</span>');
    expect(out).not.toContain("data-title=");
  });

  it("maps :page= and :ann= to data-page-label / data-annotation-key", () => {
    expect(preprocessCitations("[[itemId:1:page=5]]")).toContain('data-page-label="5"');
    expect(preprocessCitations("[[itemId:1:ann=ABC]]")).toContain(
      'data-annotation-key="ABC"',
    );
  });

  it("parses |meta into data-* attributes and a hover title", () => {
    const out = preprocessCitations(
      "[[itemId:7|title=Deep Learning|doi=10.1/dl|url=https://x.io|verified=2026-08-12]]",
    );
    expect(out).toContain('data-item-id="7"');
    expect(out).toContain('data-title="Deep Learning"');
    expect(out).toContain('data-doi="10.1/dl"');
    expect(out).toContain('data-url="https://x.io"');
    expect(out).toContain('data-verified-at="2026-08-12"');
    // hover tooltip combines title + DOI
    expect(out).toContain('title="Deep Learning · DOI: 10.1/dl"');
  });

  it("combines :page= extra with |meta", () => {
    const out = preprocessCitations("[[itemId:3:page=9|title=T]]");
    expect(out).toContain('data-page-label="9"');
    expect(out).toContain('data-title="T"');
  });

  it("strips malformed [[itemId:non-digit]] to plain text", () => {
    const out = preprocessCitations("[[itemId:abc]]");
    expect(out).toBe("abc");
  });

  it("escapes HTML metacharacters in metadata values", () => {
    const out = preprocessCitations("[[itemId:1|title=A<B>&C]]");
    expect(out).not.toContain("<B>");
    expect(out).toContain("&lt;B&gt;");
  });
});

describe("preprocessCitations — cslMap (resolved in-text citations)", () => {
  it("uses the resolved CSL string as visible text when present (no extra brackets)", () => {
    const out = preprocessCitations("[[itemId:42]]", { 42: "(Smith, 2023)" });
    expect(out).toContain(">(Smith, 2023)<");
    expect(out).toContain('data-item-id="42"');
    // Should not wrap in extra [42] brackets
    expect(out).not.toContain("[42]");
  });

  it("falls back to [itemId] when cslMap misses the id", () => {
    const out = preprocessCitations("[[itemId:42]]", { 99: "(Doe, 2020)" });
    expect(out).toContain("[42]");
  });

  it("works without cslMap (backward compatible)", () => {
    const out = preprocessCitations("[[itemId:7]]");
    expect(out).toContain("[7]");
  });

  it("escapes HTML in the resolved CSL string", () => {
    const out = preprocessCitations("[[itemId:1]]", { 1: "(O'Brien & Co, 2021)" });
    expect(out).toContain("&amp;");
  });

  it("numeric-style resolved text replaces visible content too", () => {
    const out = preprocessCitations("[[itemId:5]]", { 5: "[1]" });
    expect(out).toContain(">[1]<");
  });
});

