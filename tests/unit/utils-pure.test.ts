/**
 * Pure Utility Functions Tests
 *
 * Tests for zero-dependency utility functions used across Leadero.
 * These are foundational building blocks — correctness here prevents
 * subtle bugs everywhere (XSS from broken escaping, wrong diffs, etc.)
 */

import { expect } from "chai";
import { cosineSimilarity } from "../../src/utils/cosineSimilarity";
import { escapeHtml } from "../../src/utils/escapeHtml";
import { computeDiff, diffToHtml, type DiffLine } from "../../src/utils/diffPreview";
import { uint8ArrayToBase64 } from "../../src/utils/encoding";

// ─── cosineSimilarity ────────────────────────────────────────────────

describe("cosineSimilarity", () => {
  it("should return 1 for identical vectors", () => {
    const v = [1, 2, 3, 4, 5];
    expect(cosineSimilarity(v, v)).to.be.approximately(1, 0.001);
  });

  it("should return 0 for orthogonal vectors", () => {
    // [1,0] and [0,1] are orthogonal
    expect(cosineSimilarity([1, 0], [0, 1])).to.be.approximately(0, 0.001);
  });

  it("should return -1 for opposite vectors", () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).to.be.approximately(-1, 0.001);
  });

  it("should return 0 for mismatched lengths", () => {
    expect(cosineSimilarity([1, 2], [1, 2, 3])).to.equal(0);
  });

  it("should return 0 for empty vectors", () => {
    expect(cosineSimilarity([], [])).to.equal(0);
  });

  it("should handle zero vectors (all-zero elements) via epsilon", () => {
    // denominator = sqrt(0)*sqrt(0) + epsilon ≈ epsilon, so result ≈ 0/epsilon = 0
    const result = cosineSimilarity([0, 0, 0], [0, 0, 0]);
    expect(result).to.be.approximately(0, 0.001);
  });

  // --- Academic use case: embedding similarity for paper search ---
  it("should compute high similarity for near-duplicate paper embeddings", () => {
    // Simulated embedding vectors for two papers about the same topic
    const paper1 = [0.12, 0.85, 0.34, 0.67, 0.23, 0.91, 0.45];
    const paper2 = [0.13, 0.83, 0.35, 0.68, 0.24, 0.89, 0.46];
    expect(cosineSimilarity(paper1, paper2)).to.be.greaterThan(0.99);
  });

  it("should compute low similarity for unrelated paper embeddings", () => {
    const mlPaper = [0.9, 0.1, 0.8, 0.05];
    const historyPaper = [0.05, 0.85, 0.1, 0.9];
    expect(cosineSimilarity(mlPaper, historyPaper)).to.be.lessThan(0.3);
  });
});

// ─── escapeHtml ──────────────────────────────────────────────────────

describe("escapeHtml", () => {
  it("should escape all five HTML special characters", () => {
    expect(escapeHtml("&<>\"'")).to.equal("&amp;&lt;&gt;&quot;&#039;");
  });

  it("should return unchanged text without special characters", () => {
    const text = "Hello World 123";
    expect(escapeHtml(text)).to.equal(text);
  });

  it("should handle empty string", () => {
    expect(escapeHtml("")).to.equal("");
  });

  // --- Academic use case: paper titles with special characters ---
  it("should escape paper title with angle brackets (e.g., mathematics)", () => {
    expect(escapeHtml("Proof that x < y > z")).to.equal(
      "Proof that x &lt; y &gt; z",
    );
  });

  it("should escape citation text with quotes", () => {
    expect(escapeHtml('Smith said "hello"')).to.equal(
      "Smith said &quot;hello&quot;",
    );
  });

  it("should handle ampersand in author names (e.g., AT&T)", () => {
    expect(escapeHtml("AT&T Research")).to.equal("AT&amp;T Research");
  });

  it("should escape multiple occurrences", () => {
    expect(escapeHtml("a & b & c")).to.equal("a &amp; b &amp; c");
  });
});

// ─── computeDiff / diffToHtml ────────────────────────────────────────

describe("computeDiff", () => {
  it("should return all unchanged for identical text", () => {
    const diff = computeDiff("Hello\nWorld", "Hello\nWorld");
    expect(diff.every((d) => d.type === "unchanged")).to.be.true;
    expect(diff).to.have.length(2);
  });

  it("should mark all as removed when new text is empty", () => {
    const diff = computeDiff("Line 1\nLine 2", "");
    // All original lines should be removed, and there may be an empty line from split
    const removes = diff.filter((d) => d.type === "remove");
    expect(removes.length).to.be.greaterThan(0);
  });

  it("should mark all as added when original is empty", () => {
    const diff = computeDiff("", "New line");
    const adds = diff.filter((d) => d.type === "add");
    expect(adds.length).to.be.greaterThan(0);
    expect(adds[0].content).to.equal("New line");
  });

  it("should detect a single line change", () => {
    const diff = computeDiff("Hello\nWorld", "Hello\nEarth");
    const changed = diff.filter((d) => d.type !== "unchanged");
    // Should have 1 removal (World) and 1 addition (Earth)
    expect(changed.some((d) => d.type === "remove" && d.content === "World")).to.be.true;
    expect(changed.some((d) => d.type === "add" && d.content === "Earth")).to.be.true;
  });

  it("should handle CRLF line endings", () => {
    const diff = computeDiff("Line 1\r\nLine 2", "Line 1\nLine 2");
    expect(diff.every((d) => d.type === "unchanged")).to.be.true;
  });

  it("should handle insertion at beginning", () => {
    const diff = computeDiff("B\nC", "A\nB\nC");
    const firstChange = diff.find((d) => d.type === "add");
    expect(firstChange).to.exist;
    expect(firstChange!.content).to.equal("A");
  });

  it("should handle insertion at end", () => {
    const diff = computeDiff("A\nB", "A\nB\nC");
    const added = diff.filter((d) => d.type === "add");
    expect(added).to.have.length(1);
    expect(added[0].content).to.equal("C");
  });

  // --- Academic use case: AI rewriting a paper paragraph ---
  it("should diff a rewritten academic paragraph", () => {
    const original = "We propose a novel method for entity recognition.";
    const rewritten = "We introduce a new approach for named entity recognition.";
    const diff = computeDiff(original, rewritten);
    // Should have some changes
    expect(diff.some((d) => d.type !== "unchanged")).to.be.true;
    // Both should contain "recognition."
    expect(diff.some((d) => d.content.includes("recognition."))).to.be.true;
  });
});

describe("diffToHtml", () => {
  it("should render add lines with + prefix", () => {
    const diff: DiffLine[] = [{ type: "add", content: "new line" }];
    const html = diffToHtml(diff);
    expect(html).to.include("diff-add");
    expect(html).to.include("+ new line");
  });

  it("should render remove lines with - prefix", () => {
    const diff: DiffLine[] = [{ type: "remove", content: "old line" }];
    const html = diffToHtml(diff);
    expect(html).to.include("diff-remove");
    expect(html).to.include("- old line");
  });

  it("should render unchanged lines with space prefix", () => {
    const diff: DiffLine[] = [{ type: "unchanged", content: "same" }];
    const html = diffToHtml(diff);
    expect(html).to.include("diff-unchanged");
    expect(html).to.include("diff-unchanged");
    expect(html).to.include("same");
    // Spaces are literal in the HTML output
    expect(html).to.include("  same");
  });

  it("should escape HTML in diff content", () => {
    const diff: DiffLine[] = [{ type: "add", content: "<script>alert(1)</script>" }];
    const html = diffToHtml(diff);
    expect(html).to.not.include("<script>");
    expect(html).to.include("&lt;script&gt;");
  });

  it("should handle empty diff array", () => {
    expect(diffToHtml([])).to.equal("");
  });
});

// ─── uint8ArrayToBase64 ──────────────────────────────────────────────

describe("uint8ArrayToBase64", () => {
  it("should encode empty array", () => {
    expect(uint8ArrayToBase64(new Uint8Array(0))).to.equal("");
  });

  it("should encode 'Hello' correctly", () => {
    // 'Hello' = [72, 101, 108, 108, 111] → base64 "SGVsbG8="
    const bytes = new Uint8Array([72, 101, 108, 108, 111]);
    expect(uint8ArrayToBase64(bytes)).to.equal("SGVsbG8=");
  });

  it("should encode single byte", () => {
    expect(uint8ArrayToBase64(new Uint8Array([65]))).to.equal("QQ==");
  });

  it("should encode binary data with all byte values", () => {
    // Create a buffer with known content
    const bytes = new Uint8Array([0, 127, 128, 255]);
    const result = uint8ArrayToBase64(bytes);
    // Verify it's valid base64 (only contains base64 chars + padding)
    expect(result).to.match(/^[A-Za-z0-9+/]+=*$/);
  });

  // --- Academic use case: encoding image thumbnails from PDF ---
  it("should handle large arrays without stack overflow (chunked processing)", () => {
    // Create a 16KB array (> 8192 chunk size to test chunking)
    const large = new Uint8Array(16 * 1024);
    for (let i = 0; i < large.length; i++) {
      large[i] = i % 256;
    }
    const result = uint8ArrayToBase64(large);
    expect(result.length).to.be.greaterThan(0);
    // Base64 output length = ceil(n/3) * 4
    expect(result.length).to.equal(Math.ceil(large.length / 3) * 4);
  });
});
