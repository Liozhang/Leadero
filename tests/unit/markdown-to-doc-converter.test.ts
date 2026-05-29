/**
 * Unit tests for MarkdownToDocConverter
 *
 * Tests conversion of markdown to DOCX Uint8Array.
 * This module uses marked + docx libraries, no Zotero mock needed.
 */

import { expect } from "chai";
import { Packer } from "docx";

// Polyfill Packer.toUint8Array for Node.js (Zotero SpiderMonkey has it natively)
if (typeof (Packer as any).toUint8Array !== "function") {
  (Packer as any).toUint8Array = async (doc: any): Promise<Uint8Array> => {
    const buffer = await Packer.toBuffer(doc);
    return new Uint8Array(buffer);
  };
}

import { MarkdownToDocConverter } from "../../src/core/export/MarkdownToDocConverter";

// ─── Helper ────────────────────────────────────────────────────────

async function convertAndGetDocx(md: string): Promise<Uint8Array> {
  return await MarkdownToDocConverter.convert(md);
}

// ─── Tests ─────────────────────────────────────────────────────────

describe("MarkdownToDocConverter", () => {
  // ── Headings ─────────────────────────────────────────────────

  describe("headings", () => {
    it("should convert H1", async () => {
      const result = await convertAndGetDocx("# Heading 1");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert H2-H6", async () => {
      const md = `## Heading 2\n### Heading 3\n#### Heading 4\n##### Heading 5\n###### Heading 6`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should handle multiple headings", async () => {
      const md = `# Title\n## Section 1\n### Subsection\n## Section 2`;
      const result = await convertAndGetDocx(md);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Paragraph + thematic break ───────────────────────────────

  describe("paragraph and thematic break", () => {
    it("should convert plain paragraphs", async () => {
      const result = await convertAndGetDocx("Hello world.\n\nSecond paragraph.");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert thematic break (---)", async () => {
      const result = await convertAndGetDocx("Above\n\n---\n\nBelow");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert thematic break (***)", async () => {
      const result = await convertAndGetDocx("Above\n\n***\n\nBelow");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Lists ────────────────────────────────────────────────────

  describe("lists", () => {
    it("should convert unordered list", async () => {
      const md = `- Item A\n- Item B\n- Item C`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert ordered list", async () => {
      const md = `1. First\n2. Second\n3. Third`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert nested list", async () => {
      const md = `- Item A\n  - Nested 1\n  - Nested 2\n- Item B`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Table ────────────────────────────────────────────────────

  describe("table", () => {
    it("should convert a table", async () => {
      const md = `| Name  | Age |\n|-------|-----|\n| Alice | 30  |\n| Bob   | 25  |`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should handle single-column table", async () => {
      const md = `| Name  |\n|-------|\n| Alice |`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Blockquote ───────────────────────────────────────────────

  describe("blockquote", () => {
    it("should convert blockquote", async () => {
      const md = `> This is a quote.\n> Another line.`;
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Code block ───────────────────────────────────────────────

  describe("code block", () => {
    it("should convert fenced code block", async () => {
      const md = "```javascript\nconst x = 1;\nconsole.log(x);\n```";
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert code block without language", async () => {
      const md = "```\nsome code\n```";
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should handle multi-line code block", async () => {
      const md = "```python\ndef hello():\n    print('hello')\n    return True\n```";
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Inline formatting ────────────────────────────────────────

  describe("inline formatting", () => {
    it("should convert bold text", async () => {
      const result = await convertAndGetDocx("This is **bold** text.");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert italic text", async () => {
      const result = await convertAndGetDocx("This is *italic* text.");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert inline code", async () => {
      const result = await convertAndGetDocx("Use the `console.log` function.");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert links", async () => {
      const result = await convertAndGetDocx("Visit [Google](https://google.com).");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should convert strikethrough", async () => {
      const result = await convertAndGetDocx("This is ~~deleted~~ text.");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });

    it("should handle combined formatting", async () => {
      const md = "This has **bold** and *italic* and `code` and [link](https://example.com).";
      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Empty input ──────────────────────────────────────────────

  describe("empty input", () => {
    it("should handle empty string", async () => {
      const result = await convertAndGetDocx("");
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });

  // ── Complex document ─────────────────────────────────────────

  describe("complex document", () => {
    it("should convert a full document with mixed elements", async () => {
      const md = `# Research Paper

## Abstract

This paper discusses **important findings** about *machine learning*.

## Methods

1. Data collection
2. Preprocessing
3. Model training

### Code Example

\`\`\`python
model = train(data)
\`\`\`

## Results

| Metric | Value |
|--------|-------|
| Accuracy | 95%   |
| F1       | 0.93  |

> The results demonstrate significant improvement.

---

Conclusion: see [paper](https://example.com).`;

      const result = await convertAndGetDocx(md);
      expect(result).to.be.instanceOf(Uint8Array);
      expect(result.length).to.be.greaterThan(0);
    });
  });
});
