/**
 * PDF Analysis Pipeline Unit Tests
 *
 * Tests the pure-logic layout detectors and the pipeline's
 * data flow with mocked pdf.js document loading.
 */

import { expect } from "chai";
import type { PdfTextBlock } from "../../src/core/pdf/PdfIR";
import type { LineSegment } from "../../src/core/pdf/PdfStructAnalyzer";
import { detectColumns } from "../../src/core/pdf/layout/ColumnDetector";
import { detectHeadersAndFooters } from "../../src/core/pdf/layout/HeaderFooterDetector";
import { detectTables } from "../../src/core/pdf/layout/TableDetector";
import { detectFormulas } from "../../src/core/pdf/layout/FormulaDetector";
import { detectCharts } from "../../src/core/pdf/layout/ChartDetector";
import { detectScanPage } from "../../src/core/pdf/layout/ScanDetector";
import { detectSections, classifyBlock } from "../../src/core/pdf/layout/SectionDetector";
import { isDecorativeImage, encodePng } from "../../src/core/skill/builtin/atomic/pdf-image-extractor";
import { analyzePdfStructure } from "../../src/core/skill/builtin/atomic/pdf-structure-analyzer";

// ─── Helpers ─────────────────────────────────────────────────────────

function makeBlock(
  text: string,
  x: number,
  y: number,
  width = 100,
  height = 12,
  fontSize = 10,
  fontName = "Times New Roman",
): PdfTextBlock {
  return { text, bbox: { x, y, width, height }, fontSize, fontName, hasEOL: false };
}

// ─── ColumnDetector ──────────────────────────────────────────────────

describe("ColumnDetector", () => {
  it("should detect single-column layout for centered text", () => {
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 10; i++) {
      blocks.push(makeBlock(`Paragraph ${i}`, 72, 700 - i * 30, 450, 12));
    }
    const result = detectColumns(blocks, 612, 792, 1);
    expect(result.layout).to.be.null;
    expect(result.sortedBlocks[0].text).to.equal("Paragraph 0");
  });

  it("should detect dual-column layout", () => {
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 15; i++) {
      blocks.push(makeBlock(`Left ${i}`, 72, 700 - i * 30, 200, 12));
    }
    for (let i = 0; i < 15; i++) {
      blocks.push(makeBlock(`Right ${i}`, 330, 700 - i * 30, 200, 12));
    }
    const result = detectColumns(blocks, 612, 792, 1);
    expect(result.layout).to.not.be.null;
    if (result.layout) {
      expect(result.layout.confidence).to.be.greaterThan(0.3);
    }
  });

  it("should handle empty input", () => {
    const result = detectColumns([], 612, 792, 1);
    expect(result.layout).to.be.null;
    expect(result.sortedBlocks).to.deep.equal([]);
  });
});

// ─── HeaderFooterDetector ────────────────────────────────────────────

describe("HeaderFooterDetector", () => {
  it("should detect repeating page numbers in footer", () => {
    const pages = [];
    for (let p = 1; p <= 6; p++) {
      pages.push({
        pageNumber: p,
        pageHeight: 792,
        textBlocks: [
          makeBlock(String(p), 300, 20, 12, 12),
          makeBlock(`Body text page ${p}`, 72, 400, 400, 12),
        ],
      });
    }

    const result = detectHeadersAndFooters(pages);
    expect(result.repeatedElements.length).to.be.greaterThan(0);
    const pageNumbers = result.repeatedElements.filter(
      (e: any) => e.region === "page-number",
    );
    expect(pageNumbers.length).to.be.greaterThan(0);
  });

  it("should detect repeating headers across pages", () => {
    const headerText = "Journal of Testing";
    const pages = [];
    for (let p = 1; p <= 5; p++) {
      pages.push({
        pageNumber: p,
        pageHeight: 792,
        textBlocks: [
          makeBlock(headerText, 72, 780, 200, 10),
          makeBlock(`Content on page ${p}`, 72, 400, 400, 12),
        ],
      });
    }

    const result = detectHeadersAndFooters(pages);
    const headers = result.repeatedElements.filter(
      (e: any) => e.text === headerText,
    );
    expect(headers.length).to.be.greaterThan(0);
  });

  it("should not filter body text on single-page documents", () => {
    const pages = [
      {
        pageNumber: 1,
        pageHeight: 792,
        textBlocks: [
          makeBlock("Title", 72, 750, 200, 14),
          makeBlock("Abstract text here", 72, 700, 400, 10),
        ],
      },
    ];

    const result = detectHeadersAndFooters(pages);
    expect(result.repeatedElements.length).to.equal(0);
  });
});

// ─── TableDetector ───────────────────────────────────────────────────

describe("TableDetector", () => {
  it("should detect a simple 3x3 table", () => {
    const blocks: PdfTextBlock[] = [];
    const cols = [72, 200, 330];
    const labels = [
      ["Name", "Age", "Score"],
      ["Alice", "25", "95"],
      ["Bob", "30", "88"],
    ];

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        blocks.push(makeBlock(labels[r][c], cols[c], 600 - r * 20, 80, 12));
      }
    }

    const tables = detectTables(blocks, 1);
    expect(tables.length).to.be.greaterThan(0);
    if (tables.length > 0) {
      expect(tables[0].rows.length).to.equal(3);
      expect(tables[0].confidence).to.be.greaterThan(0.3);
    }
  });

  it("should return empty for insufficient blocks", () => {
    const blocks = [
      makeBlock("Just", 72, 600, 40, 12),
      makeBlock("two", 150, 600, 40, 12),
    ];
    const tables = detectTables(blocks, 1);
    expect(tables).to.deep.equal([]);
  });

  it("should detect table with line segments (edge-intersection strategy)", () => {
    const blocks: PdfTextBlock[] = [];
    const cols = [100, 250, 400];
    const labels = [
      ["Header1", "Header2", "Header3"],
      ["Data1", "Data2", "Data3"],
      ["Data4", "Data5", "Data6"],
    ];

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        blocks.push(makeBlock(labels[r][c], cols[c], 500 - r * 30, 100, 12));
      }
    }

    // Create line segments forming a 3x3 grid
    const lineSegments: LineSegment[] = [];
    // 4 horizontal lines (y positions: 500+12=512, 482+12=494, 464+12=476, 440+12=452)
    const hYs = [512, 494, 476, 452];
    for (const y of hYs) {
      lineSegments.push({
        x1: 95, y1: y, x2: 505, y2: y,
        isHorizontal: true, isVertical: false,
      });
    }
    // 4 vertical lines (x positions: 95, 245, 395, 505)
    const vXs = [95, 245, 395, 505];
    for (const x of vXs) {
      lineSegments.push({
        x1: x, y1: 452, x2: x, y2: 512,
        isHorizontal: false, isVertical: true,
      });
    }

    const tables = detectTables(blocks, 1, lineSegments);
    expect(tables.length).to.be.greaterThan(0);
    if (tables.length > 0) {
      expect(tables[0].rows.length).to.equal(3);
      expect(tables[0].rows[0].cells.length).to.be.greaterThanOrEqual(3);
      expect(tables[0].confidence).to.be.greaterThan(0.4);
    }
  });

  it("should detect multiple tables on a single page", () => {
    const blocks: PdfTextBlock[] = [];
    const labels = [
      ["A", "B", "C"],
      ["1", "2", "3"],
    ];

    // Table 1: y range 600-570
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        blocks.push(makeBlock(labels[r][c], 72 + c * 100, 600 - r * 20, 80, 12));
      }
    }

    // Table 2: y range 400-370 (well separated)
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        blocks.push(makeBlock(labels[r][c], 72 + c * 100, 400 - r * 20, 80, 12));
      }
    }

    // Line segments for both tables
    const lineSegments: LineSegment[] = [];

    // Table 1 lines
    for (const y of [612, 592, 572]) {
      lineSegments.push({
        x1: 72, y1: y, x2: 372, y2: y,
        isHorizontal: true, isVertical: false,
      });
    }
    for (const x of [72, 172, 272, 372]) {
      lineSegments.push({
        x1: x, y1: 572, x2: x, y2: 612,
        isHorizontal: false, isVertical: true,
      });
    }

    // Table 2 lines
    for (const y of [412, 392, 372]) {
      lineSegments.push({
        x1: 72, y1: y, x2: 372, y2: y,
        isHorizontal: true, isVertical: false,
      });
    }
    for (const x of [72, 172, 272, 372]) {
      lineSegments.push({
        x1: x, y1: 372, x2: x, y2: 412,
        isHorizontal: false, isVertical: true,
      });
    }

    const tables = detectTables(blocks, 1, lineSegments);
    expect(tables.length).to.equal(2);
  });
});

// ─── FormulaDetector ─────────────────────────────────────────────────

describe("FormulaDetector", () => {
  it("should detect formulas from math font names", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("f(x)dx = 1", 72, 400, 200, 14, 12, "CMMI10"),
      makeBlock("Normal text paragraph", 72, 350, 300, 12, 10, "Times New Roman"),
    ];

    const formulas = detectFormulas(blocks, 1);
    expect(formulas.length).to.be.greaterThan(0);
    if (formulas.length > 0) {
      expect(formulas[0].confidence).to.be.greaterThan(0.4);
    }
  });

  it("should detect formulas from Unicode math symbols", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("\u2200x \u2208 \u211D: \u2203\u03B5 > 0 \u2200\u03B4 \u2208 \u2115", 72, 400, 200, 14, 12, "Arial"),
    ];

    const formulas = detectFormulas(blocks, 1);
    expect(formulas.length).to.be.greaterThan(0);
  });

  it("should not detect normal text as formulas", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("This is a normal paragraph with no math content.", 72, 400, 400, 12, 10, "Times New Roman"),
    ];

    const formulas = detectFormulas(blocks, 1);
    expect(formulas.length).to.equal(0);
  });
});

// ─── ScanDetector ────────────────────────────────────────────────────

describe("ScanDetector", () => {
  it("should detect scanned pages with low text density", () => {
    const blocks = [makeBlock("1", 300, 20, 10, 10)];
    const result = detectScanPage(blocks, 612, 792);
    expect(result.isScanned).to.be.true;
    expect(result.confidence).to.be.greaterThan(0.5);
  });

  it("should not flag normal text pages as scanned", () => {
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 20; i++) {
      blocks.push(makeBlock(`Text block ${i} with enough content`, 72, 700 - i * 30, 400, 12));
    }
    const result = detectScanPage(blocks, 612, 792);
    expect(result.isScanned).to.be.false;
  });

  it("should detect scanned pages with large images", () => {
    const blocks: PdfTextBlock[] = [];
    const images = [{ width: 550, height: 750 }];
    const result = detectScanPage(blocks, 612, 792, images);
    expect(result.isScanned).to.be.true;
    expect(result.signals.hasLargeImage).to.be.true;
  });
});

// ─── ChartDetector ───────────────────────────────────────────────────

describe("ChartDetector", () => {
  it("should classify bar-chart from rectangle-heavy cluster", () => {
    const clusters = [
      {
        bbox: { x: 100, y: 200, width: 300, height: 200 },
        rectCount: 10,
        lineCount: 2,
        curveCount: 0,
        fillOps: 8,
        strokeOps: 2,
        imageCount: 0,
      },
    ];
    const textBlocks = [
      makeBlock("100", 100, 195, 30, 10),
      makeBlock("Figure 1: Results", 100, 410, 150, 10),
    ];

    const charts = detectCharts(clusters, textBlocks, 1, 612, 792);
    // totalOps = 10+2+0+8+2+0 = 22 >= MIN_CLUSTER_OPS(20)
    expect(charts.length).to.equal(1);
    expect(charts[0].detectedType).to.equal("bar-chart");
  });

  it("should return empty for small drawing clusters", () => {
    const clusters = [
      {
        bbox: { x: 100, y: 200, width: 50, height: 50 },
        rectCount: 1,
        lineCount: 1,
        curveCount: 0,
        fillOps: 1,
        strokeOps: 1,
        imageCount: 0,
      },
    ];

    const charts = detectCharts(clusters, [], 1, 612, 792);
    expect(charts).to.deep.equal([]);
  });
});

// ─── Pipeline Error Path ─────────────────────────────────────────────

describe("PdfAnalyzerPipeline - Error Handling", () => {
  it("should return error for non-existent item", async () => {
    const result = await analyzePdfStructure(99999);
    expect(result.success).to.be.false;
    expect(result.error).to.exist;
  });
});

// ─── SectionDetector ────────────────────────────────────────────────

describe("SectionDetector", () => {
  const bodyFontSize = 10;

  it("should detect named section headings", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Abstract", 72, 700, 100, 12, bodyFontSize),
      makeBlock("This is the abstract body text.", 72, 680, 400, 12, bodyFontSize),
      makeBlock("Introduction", 72, 640, 100, 12, bodyFontSize),
      makeBlock("This is the introduction.", 72, 620, 400, 12, bodyFontSize),
    ];
    const result = detectSections(blocks);
    expect(result.headings.length).to.be.greaterThan(0);
    const ids = result.headings.map((h) => h.text);
    expect(ids).to.include("Abstract");
    expect(ids).to.include("Introduction");
  });

  it("should detect numbered headings", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("1.Introduction", 72, 700, 200, 14, bodyFontSize),
      makeBlock("Some body text here", 72, 680, 400, 12, bodyFontSize),
      makeBlock("2.1Methods", 72, 640, 200, 12, bodyFontSize),
    ];
    const result = detectSections(blocks);
    expect(result.headings.length).to.be.greaterThan(0);
    expect(result.headings[0].level).to.equal(2);
    expect(result.headings[0].confidence).to.be.greaterThan(0.8);
  });

  it("should detect headings by font size", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Title Text", 72, 700, 200, 20, 18), // 18pt heading
      makeBlock("Body text one", 72, 660, 400, 12, bodyFontSize),
      makeBlock("Body text two", 72, 640, 400, 12, bodyFontSize),
    ];
    const result = detectSections(blocks);
    const titleHeading = result.headings.find((h) => h.text === "Title Text");
    expect(titleHeading).to.exist;
    expect(titleHeading!.confidence).to.be.greaterThan(0.5);
  });

  it("should detect figure captions", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Body text", 72, 700, 400, 12, bodyFontSize),
      makeBlock("Figure 1: System architecture overview", 72, 500, 400, 10, 9),
      makeBlock("More body text", 72, 480, 400, 12, bodyFontSize),
    ];
    const result = detectSections(blocks);
    expect(result.captions.length).to.equal(1);
    expect(result.captions[0].captionType).to.equal("figure");
    expect(result.captions[0].number).to.equal("1");
  });

  it("should detect table captions", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Table 1: Comparison of methods", 72, 700, 300, 10, 9),
    ];
    const result = detectSections(blocks);
    expect(result.captions.length).to.equal(1);
    expect(result.captions[0].captionType).to.equal("table");
  });

  it("should not detect normal body text as heading", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("This is just normal body text.", 72, 700, 400, 12, bodyFontSize),
      makeBlock("Another paragraph of text here.", 72, 680, 400, 12, bodyFontSize),
    ];
    const result = detectSections(blocks);
    expect(result.headings.length).to.equal(0);
    expect(result.captions.length).to.equal(0);
  });

  it("classifyBlock should return correct roles", () => {
    expect(classifyBlock(makeBlock("Abstract", 72, 700, 100, 12, bodyFontSize), bodyFontSize).role).to.equal("heading");
    expect(classifyBlock(makeBlock("Figure 2: Results", 72, 500, 200, 10, 9), bodyFontSize).role).to.equal("caption");
    expect(classifyBlock(makeBlock("Normal text paragraph", 72, 600, 400, 12, bodyFontSize), bodyFontSize).role).to.equal("body");
  });

  it("should handle empty input", () => {
    const result = detectSections([]);
    expect(result.headings).to.deep.equal([]);
    expect(result.captions).to.deep.equal([]);
    expect(result.bodyFontSize).to.equal(10);
  });
});

// ─── Image Extraction Utilities ─────────────────────────────────────

describe("Image Extraction Utilities", () => {
  it("should filter small decorative images", () => {
    // < 50x50 pixels
    expect(isDecorativeImage(30, 30, 2048)).to.be.true;
    // < 1KB
    expect(isDecorativeImage(100, 100, 500)).to.be.true;
    // Extreme aspect ratio
    expect(isDecorativeImage(500, 10, 2048)).to.be.true;
  });

  it("should pass legitimate images", () => {
    expect(isDecorativeImage(200, 200, 50000)).to.be.false;
    expect(isDecorativeImage(800, 600, 200000)).to.be.false;
    expect(isDecorativeImage(100, 100, 5000)).to.be.false;
  });

  it("should encode a valid PNG from RGB pixels", () => {
    // 2x2 RGB image
    const width = 2;
    const height = 2;
    const channels = 3;
    const pixels = new Uint8Array(width * height * channels);
    // Fill with recognizable pattern: R, G, B, R, G, B, ...
    pixels[0] = 255; pixels[1] = 0; pixels[2] = 0;     // red
    pixels[3] = 0;   pixels[4] = 255; pixels[5] = 0;   // green
    pixels[6] = 0;   pixels[7] = 0;   pixels[8] = 255; // blue
    pixels[9] = 255; pixels[10] = 255; pixels[11] = 0;  // yellow

    const png = encodePng(pixels, width, height, channels);

    // PNG signature starts with 137, 80, 78, 71
    expect(png[0]).to.equal(137);
    expect(png[1]).to.equal(80);
    expect(png[2]).to.equal(78);
    expect(png[3]).to.equal(71);

    // Should have reasonable size (signature + IHDR + IDAT + IEND)
    expect(png.length).to.be.greaterThan(40);

    // Should contain IHDR chunk at offset 8 (after 8-byte signature)
    const ihdrType = String.fromCharCode(png[12], png[13], png[14], png[15]);
    expect(ihdrType).to.equal("IHDR");
  });

  it("should encode a valid grayscale PNG", () => {
    const width = 3;
    const height = 1;
    const pixels = new Uint8Array([128, 64, 192]);

    const png = encodePng(pixels, width, height, 1);
    expect(png.length).to.be.greaterThan(30);
    expect(png[0]).to.equal(137); // PNG signature
  });
});
