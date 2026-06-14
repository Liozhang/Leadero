/**
 * sectionParser tests — PDF section identification + chunking.
 *
 * Pure functions, no I/O. Covers numbering strip, EN+ZH section heading
 * recognition, fallback trigger conditions, abbreviation-aware boundary
 * detection, and over-long section sub-chunking.
 */

import { expect } from "chai";
import { parseSections, ParseMethod, SectionCategory } from "../../src/core/search/sectionParser";

describe("parseSections", () => {
  // ── empty / whitespace input ──

  describe("empty input", () => {
    it("returns empty chunks for empty string", () => {
      const r = parseSections("");
      expect(r.chunks).to.have.length(0);
    });

    it("returns empty chunks for whitespace-only input", () => {
      const r = parseSections("   \n\n  \t  ");
      expect(r.chunks).to.have.length(0);
    });
  });

  // ── section heading recognition ──

  describe("section heading recognition", () => {
    it("identifies a standard English paper structure", () => {
      const text = [
        "My Paper Title",
        "Author Name",
        "",
        "Abstract",
        "We study the impact of chunking on retrieval.",
        "",
        "1. Introduction",
        "Retrieval-augmented generation is important.",
        "Many systems exist.",
        "",
        "2. Methods",
        "We use cosine similarity with epsilon.",
        "The pipeline has three steps.",
        "",
        "3. Results",
        "Accuracy improved by 12%.",
        "",
        "4. Conclusion",
        "We showed chunking matters.",
      ].join("\n");

      const r = parseSections(text);
      expect(r.method).to.equal("section");
      const cats = r.chunks.map((c) => c.sectionCategory);
      expect(cats).to.include("abstract");
      expect(cats).to.include("intro");
      expect(cats).to.include("method");
      expect(cats).to.include("results");
      expect(cats).to.include("conclusion");
    });

    it("identifies Chinese paper sections", () => {
      const text = [
        "论文标题",
        "",
        "摘要",
        "本文研究语义搜索。",
        "",
        "1. 引言",
        "语义搜索很重要。",
        "",
        "2. 方法",
        "我们使用余弦相似度。",
        "",
        "3. 结果",
        "准确率提升 12%。",
        "",
        "4. 结论",
        "分块策略影响检索质量。",
      ].join("\n");

      const r = parseSections(text);
      expect(r.method).to.equal("section");
      const cats = r.chunks.map((c) => c.sectionCategory);
      expect(cats).to.include("abstract");
      expect(cats).to.include("method");
      expect(cats).to.include("results");
    });

    it("recognizes 'Materials and Methods' before generic 'Methods'", () => {
      const text = "Intro text.\n\nMaterials and Methods\nWe describe materials.\n";
      const r = parseSections(text);
      const methodChunk = r.chunks.find((c) => c.sectionCategory === "method");
      expect(methodChunk).to.exist;
      expect(methodChunk!.sectionName.toLowerCase()).to.contain("materials");
    });

    it("recognizes numbered headings without space (1.Introduction)", () => {
      const text = "Title\n\n1.Introduction\nBody text here.\n";
      const r = parseSections(text);
      expect(r.chunks.some((c) => c.sectionCategory === "intro")).to.be.true;
    });
  });

  // ── numbering strip ──

  describe("numbering variants", () => {
    const cases: Array<[string, string]> = [
      ["1. Introduction", "Introduction"],
      ["1.1 Background", "Background"],
      ["1.1.1 Detailed", "Detailed"],
      ["1、引言", "引言"],
      ["一、引言", "引言"],
      ["II. Methods", "Methods"],
      ["A. Approach", "Approach"],
    ];
    for (const [input, expectedName] of cases) {
      it(`strips numbering from "${input}"`, () => {
        const text = `Header\n\n${input}\nBody.\n`;
        const r = parseSections(text);
        const match = r.chunks.find((c) => c.sectionName.toLowerCase().includes(expectedName.toLowerCase()));
        expect(match, `expected a chunk whose name contains "${expectedName}"`).to.exist;
      });
    }
  });

  describe("numbering strip does not injure normal text", () => {
    it("does not strip leading 'I' from 'Introduction' (single-char roman)", () => {
      // "Introduction" starts with "I" — a naive roman rule would eat it.
      const text = "Introduction\n\nBody text.\n";
      const r = parseSections(text);
      // Should still recognize Introduction as an intro section
      expect(r.chunks.some((c) => c.sectionCategory === "intro")).to.be.true;
    });

    it("does not strip 'M' from author line 'M. Smith'", () => {
      // Author block — should NOT be treated as a roman-numeral heading
      const text = "M. Smith\nSome University\n\nAbstract\nBody.\n";
      const r = parseSections(text);
      // The header chunk should not have been corrupted into "Smith" section
      const abstractChunk = r.chunks.find((c) => c.sectionCategory === "abstract");
      expect(abstractChunk).to.exist;
    });
  });

  // ── fallback ──

  describe("fallback to fixed-size chunking", () => {
    it("falls back when no section headings are recognized", () => {
      // A wall of text with no recognizable headings
      const text = Array.from({ length: 50 }, (_, i) =>
        `Line ${i}: this is body text without any section heading markers.`,
      ).join("\n");
      const r = parseSections(text);
      expect(r.method).to.equal("fallback");
      expect(r.chunks.length).to.be.greaterThan(0);
      expect(r.chunks.every((c) => c.sectionCategory === "other")).to.be.true;
    });

    it("does NOT fall back when only Abstract is recognized (empty header)", () => {
      // No title block before Abstract — header chunk is empty.
      const text = "Abstract\nWe study chunking.\n";
      const r = parseSections(text);
      expect(r.method).to.equal("section");
      expect(r.chunks.some((c) => c.sectionCategory === "abstract")).to.be.true;
    });
  });

  // ── boundary detection (abbreviation safety) ──

  describe("boundary detection does not split abbreviations", () => {
    it("keeps 'Fig. 1' together (does not treat as sentence end)", () => {
      // Build a section long enough to trigger chunking, full of "Fig. N" refs.
      const lines = Array.from({ length: 40 }, (_, i) =>
        `See Fig. ${i + 1} for detail. The value is ${i}.`,
      );
      const text = `Methods\n${lines.join(" ")}\n`;
      const r = parseSections(text);
      expect(r.method).to.equal("section");
      // No chunk should end with "Fig." mid-abbreviation
      for (const c of r.chunks) {
        expect(c.chunkText.endsWith("Fig.")).to.equal(false);
      }
    });

    it("keeps 'et al.' together", () => {
      const lines = Array.from({ length: 40 }, () =>
        "Smith et al. showed similar results. The effect was significant.",
      );
      const text = `Related Work\n${lines.join(" ")}\n`;
      const r = parseSections(text);
      for (const c of r.chunks) {
        expect(c.chunkText.endsWith("et al.")).to.equal(false);
        expect(c.chunkText.endsWith("al.")).to.equal(false);
      }
    });

    it("respects actual sentence-ending period + capital", () => {
      // Many sentences, should split on real sentence boundaries
      const sentences = Array.from({ length: 60 }, (_, i) =>
        `Sentence number ${i} ends here. Next one begins.`,
      );
      const text = `Methods\n${sentences.join(" ")}\n`;
      const r = parseSections(text);
      expect(r.chunks.length).to.be.greaterThan(1);
    });
  });

  // ── long section sub-chunking ──

  describe("long section sub-chunking", () => {
    it("splits an over-long section into multiple chunks with same category", () => {
      // A methods section > MAX_SECTION_CHARS (2000)
      const longMethod = Array.from({ length: 100 }, (_, i) =>
        `Method step ${i}: do something important here.`,
      ).join(" ");
      const text = `Introduction\nIntro text.\n\nMethods\n${longMethod}\n`;
      const r = parseSections(text);
      const methodChunks = r.chunks.filter((c) => c.sectionCategory === "method");
      expect(methodChunks.length).to.be.greaterThan(1);
      // All sub-chunks should carry the methods category + name
      expect(methodChunks.every((c) => c.sectionName.toLowerCase().includes("method"))).to.be.true;
    });
  });

  // ── overlap behavior ──

  describe("chunk overlap", () => {
    it("produces overlapping chunks in fallback mode (content continuity)", () => {
      const text = Array.from({ length: 200 }, (_, i) => `word${i}`).join(" ");
      const r = parseSections(text);
      expect(r.method).to.equal("fallback");
      expect(r.chunks.length).to.be.greaterThan(1);
      // Chunks should not have hard gaps — at minimum, total chars covered
      // (with overlap) should exceed unique text length for ≥2 chunks
      const totalChars = r.chunks.reduce((s, c) => s + c.charCount, 0);
      expect(totalChars).to.be.greaterThan(text.length);
    });
  });

  // ── chunk integrity ──

  describe("chunk integrity", () => {
    it("every chunk has non-empty text", () => {
      const text = "Abstract\nContent here.\n\nIntroduction\nMore content.\n";
      const r = parseSections(text);
      for (const c of r.chunks) {
        expect(c.chunkText.length).to.be.greaterThan(0);
        expect(c.charCount).to.equal(c.chunkText.length);
      }
    });

    it("sectionCategory is always a valid enum value", () => {
      const valid: SectionCategory[] = [
        "abstract", "intro", "method", "results",
        "discussion", "conclusion", "references", "header", "other",
      ];
      const text = "Abstract\nA.\n\nMethods\nM.\n";
      const r = parseSections(text);
      for (const c of r.chunks) {
        expect(valid).to.include(c.sectionCategory);
      }
    });

    it("method is always 'section' or 'fallback'", () => {
      const valid: ParseMethod[] = ["section", "fallback"];
      expect(valid).to.include(parseSections("Abstract\nx\n").method);
      expect(valid).to.include(parseSections("plain text").method);
      expect(valid).to.include(parseSections("").method);
    });
  });
});
