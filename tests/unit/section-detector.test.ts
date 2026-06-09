/**
 * SectionDetector Tests
 *
 * Tests section heading and caption detection using font size heuristics
 * and regex pattern matching on PdfTextBlock[] data.
 */

import { expect } from "chai";
import {
  detectSections,
  classifyBlock,
  type BlockRole,
} from "../../src/core/pdf/layout/SectionDetector";
import type { PdfTextBlock } from "../../src/core/pdf/PdfIR";

// Helper to create a PdfTextBlock quickly
function block(
  text: string,
  fontSize: number,
  opts: Partial<PdfTextBlock> = {},
): PdfTextBlock {
  return {
    text,
    fontSize,
    fontName: opts.fontName ?? "TimesNewRoman",
    bbox: opts.bbox ?? { x: 0, y: 0, width: 200, height: fontSize },
    hasEOL: opts.hasEOL ?? false,
  };
}

describe("SectionDetector", () => {
  // ─── Font size statistics ──────────────────────────────────────────

  describe("detectSections — body font size estimation", () => {
    it("should return default bodyFontSize of 10 for empty blocks", () => {
      const result = detectSections([]);
      expect(result.bodyFontSize).to.equal(10);
    });

    it("should compute body font size as mode (most frequent by text weight)", () => {
      // 5 blocks at size 12 (body), 1 at size 18 (heading)
      const blocks = [
        block("This is body text that is somewhat longer for weight", 12),
        block("More body text content in the document here", 12),
        block("Even more body text for this paragraph", 12),
        block("Continuing with body text", 12),
        block("Final body text block", 12),
        block("Introduction", 18),
      ];
      const result = detectSections(blocks);
      expect(result.bodyFontSize).to.equal(12);
    });
  });

  // ─── Pattern-based heading detection ───────────────────────────────

  describe("detectSections — pattern-matched headings", () => {
    it("should detect 'Abstract' as a level-2 heading", () => {
      const blocks = [block("Abstract", 12), block("This is the abstract text.", 10)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].text).to.equal("Abstract");
      expect(result.headings[0].level).to.equal(2);
      expect(result.headings[0].confidence).to.equal(0.9);
    });

    it("should detect 'INTRODUCTION' as a level-2 heading (case insensitive)", () => {
      const blocks = [block("INTRODUCTION", 12)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(2);
    });

    it("should detect Chinese headings like '摘要'", () => {
      const blocks = [block("摘要", 14)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].text).to.equal("摘要");
    });

    it("should detect numbered sections like '1. Introduction'", () => {
      const blocks = [block("1. Introduction", 12)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(2);
    });

    it("should detect sub-sections like '1.1 Background'", () => {
      const blocks = [block("1.1 Background", 12)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(3);
    });

    it("should detect parenthetical numbered sections like '(1) Methods'", () => {
      const blocks = [block("(1) Methods", 12)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(2);
    });

    it("should detect 'References' as a heading", () => {
      const blocks = [block("References", 12)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
    });

    it("should detect 'Conclusion' and 'Conclusions'", () => {
      const r1 = detectSections([block("Conclusion", 12)]);
      const r2 = detectSections([block("Conclusions", 12)]);
      expect(r1.headings).to.have.length(1);
      expect(r2.headings).to.have.length(1);
    });

    it("should detect Chinese numbered headings like '第一章 绪论'", () => {
      const blocks = [block("第一章 绪论", 14)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(2);
    });

    it("should detect 'Chapter 1' pattern", () => {
      const blocks = [block("Chapter 1 The Beginning", 14)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(1);
      expect(result.headings[0].level).to.equal(2);
    });

    it("should NOT detect short text (< 2 chars) as heading", () => {
      const blocks = [block("A", 14)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(0);
    });

    it("should NOT detect very long text (> 200 chars) as heading", () => {
      const longText = "A".repeat(201);
      const blocks = [block(longText, 14)];
      const result = detectSections(blocks);
      expect(result.headings).to.have.length(0);
    });
  });

  // ─── Font-size-based heading detection ─────────────────────────────

  describe("detectSections — font-size-based heading detection", () => {
    it("should detect large font as heading when no pattern matches", () => {
      const blocks = [
        block("This is body text that is long enough for weighting purposes", 10),
        block("This is more body text for the paragraph", 10),
        block("This is even more body text content", 10),
        block("Some Interesting Topic", 18), // 1.8x ratio → level 2
      ];
      const result = detectSections(blocks);
      // Pattern match may not match, but font size should
      const fontHeadings = result.headings.filter(
        h => h.text === "Some Interesting Topic",
      );
      expect(fontHeadings).to.have.length(1);
      expect(fontHeadings[0].level).to.equal(2);
    });

    it("should detect slightly larger font as subheading (level 3)", () => {
      const blocks = [
        block("Body text paragraph that is moderately long for weighting", 10),
        block("Another body paragraph with more content in it", 10),
        block("Another body paragraph with more content", 10),
        block("Sub Heading", 13), // 1.3x ratio → level 3
      ];
      const result = detectSections(blocks);
      const sub = result.headings.filter(h => h.text === "Sub Heading");
      expect(sub).to.have.length(1);
      expect(sub[0].level).to.equal(3);
    });
  });

  // ─── Bold font detection ───────────────────────────────────────────

  describe("detectSections — bold font heuristic", () => {
    it("should detect bold short text as subheading", () => {
      const blocks = [
        block("Body text paragraph that is moderately long", 10),
        block("Another body text paragraph here", 10),
        block("Another body text paragraph here too", 10),
        block("Bold Heading", 10.5, { fontName: "Arial-Bold" }),
      ];
      const result = detectSections(blocks);
      const boldH = result.headings.filter(h => h.text === "Bold Heading");
      expect(boldH).to.have.length(1);
      expect(boldH[0].level).to.equal(3);
      expect(boldH[0].confidence).to.equal(0.6);
    });
  });

  // ─── Caption detection ─────────────────────────────────────────────

  describe("detectSections — caption detection", () => {
    it("should detect 'Figure 1' captions", () => {
      const blocks = [block("Figure 1. A diagram of the system architecture", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.captions[0].captionType).to.equal("figure");
      expect(result.captions[0].number).to.equal("1");
    });

    it("should detect 'Fig. 2' captions", () => {
      const blocks = [block("Fig. 2: Performance results", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.captions[0].captionType).to.equal("figure");
      expect(result.captions[0].number).to.equal("2");
    });

    it("should detect 'Table 3' captions", () => {
      const blocks = [block("Table 3 Experimental parameters", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.captions[0].captionType).to.equal("table");
      expect(result.captions[0].number).to.equal("3");
    });

    it("should detect Chinese figure captions '图 1'", () => {
      const blocks = [block("图 1 系统架构", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.captions[0].captionType).to.equal("figure");
      expect(result.captions[0].number).to.equal("1");
    });

    it("should detect 'Scheme 1' captions", () => {
      const blocks = [block("Scheme 1. Synthetic route", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.captions[0].captionType).to.equal("scheme");
    });

    it("should prioritize captions over headings", () => {
      const blocks = [block("Figure 1. Diagram", 10)];
      const result = detectSections(blocks);
      expect(result.captions).to.have.length(1);
      expect(result.headings).to.have.length(0);
    });
  });

  // ─── classifyBlock ─────────────────────────────────────────────────

  describe("classifyBlock", () => {
    it("should classify body text as 'body'", () => {
      const b = block("Normal body text", 10);
      const result = classifyBlock(b, 10);
      expect(result.role).to.equal("body");
      expect(result.confidence).to.equal(1.0);
    });

    it("should classify a heading pattern as 'heading'", () => {
      const b = block("Introduction", 10);
      const result = classifyBlock(b, 10);
      expect(result.role).to.equal("heading");
      expect(result.level).to.equal(2);
    });

    it("should classify a sub-heading pattern as 'subheading'", () => {
      const b = block("1.1 Methods", 10);
      const result = classifyBlock(b, 10);
      expect(result.role).to.equal("subheading");
      expect(result.level).to.equal(3);
    });

    it("should classify a figure caption as 'caption'", () => {
      const b = block("Figure 1. A diagram", 10);
      const result = classifyBlock(b, 10);
      expect(result.role).to.equal("caption");
    });
  });
});
