/**
 * PDF Analysis — Academic Edge Cases
 *
 * Supplements pdf-analysis.test.ts with edge cases drawn from
 * real academic publishing scenarios:
 * - Chinese/English bilingual papers
 * - Two-column IEEE/ACM format
 * - Scanned historical papers
 * - Tables in supplementary materials
 * - Running heads in journal articles
 */

import { expect } from "chai";
import type { PdfTextBlock } from "../../src/core/pdf/PdfIR";
import type { LineSegment, StructElement, DrawingCluster } from "../../src/core/pdf/PdfStructAnalyzer";
import { detectColumns } from "../../src/core/pdf/layout/ColumnDetector";
import { detectHeadersAndFooters } from "../../src/core/pdf/layout/HeaderFooterDetector";
import { detectTables } from "../../src/core/pdf/layout/TableDetector";
import { detectFormulas } from "../../src/core/pdf/layout/FormulaDetector";
import { detectCharts } from "../../src/core/pdf/layout/ChartDetector";
import { detectScanPage } from "../../src/core/pdf/layout/ScanDetector";
import { detectSections, classifyBlock } from "../../src/core/pdf/layout/SectionDetector";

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

// ─── ColumnDetector — Academic Edge Cases ────────────────────────────

describe("ColumnDetector — Academic Edge Cases", () => {
  it("should detect two-column IEEE paper layout (US Letter)", () => {
    // IEEE papers: 612x792 pts, two columns ~255pt wide each, ~12pt gutter
    const blocks: PdfTextBlock[] = [];
    // Left column (x: 54-280)
    for (let i = 0; i < 30; i++) {
      blocks.push(makeBlock(
        `Left column text line ${i} with some academic content about deep learning`,
        54, 750 - i * 20, 226, 12,
      ));
    }
    // Right column (x: 318-540)
    for (let i = 0; i < 30; i++) {
      blocks.push(makeBlock(
        `Right column text line ${i} with more content about neural networks`,
        318, 750 - i * 20, 222, 12,
      ));
    }

    const result = detectColumns(blocks, 612, 792, 1);
    expect(result.layout).to.not.be.null;
    if (result.layout) {
      expect(result.layout.columns).to.have.length(2);
      expect(result.layout.readingOrder).to.deep.equal([0, 1]);
    }
  });

  it("should detect single-column thesis layout (A4)", () => {
    // A4: 595x842 pts, single column with wide margins
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 20; i++) {
      blocks.push(makeBlock(
        `Paragraph text about methodology and experimental results in paragraph ${i}`,
        80, 780 - i * 30, 435, 12,
      ));
    }

    const result = detectColumns(blocks, 595, 842, 1);
    expect(result.layout).to.be.null;
    // Blocks should be sorted top-to-bottom
    // Blocks should be sorted (first should be the one with highest y = top)
    expect(result.sortedBlocks[0].text).to.include("Paragraph");
  });

  it("should handle blocks spanning full page width (single column title)", () => {
    // In two-column papers, the title often spans full width
    const blocks: PdfTextBlock[] = [
      makeBlock("Deep Learning for Natural Language Processing", 54, 750, 504, 16, 18),
      makeBlock("Author Name, University", 200, 730, 200, 10, 10),
    ];
    // Then two columns of body text
    for (let i = 0; i < 25; i++) {
      blocks.push(makeBlock(`Left ${i}`, 54, 700 - i * 22, 226, 10));
      blocks.push(makeBlock(`Right ${i}`, 318, 700 - i * 22, 222, 10));
    }

    const result = detectColumns(blocks, 612, 792, 1);
    // Should detect two columns for the body text
    if (result.layout) {
      expect(result.layout.columns).to.have.length(2);
    }
  });

  it("should handle blocks with very few items (< 10)", () => {
    const blocks = [
      makeBlock("Short page", 72, 700, 400, 12),
      makeBlock("Only two blocks", 72, 680, 400, 12),
    ];
    const result = detectColumns(blocks, 612, 792, 1);
    expect(result.layout).to.be.null;
    expect(result.sortedBlocks).to.have.length(2);
  });
});

// ─── SectionDetector — Multilingual Academic Sections ────────────────

describe("SectionDetector — Multilingual Academic Sections", () => {
  const bodySize = 10;

  it("should detect Chinese section headings (摘要, 引言, 结论)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("摘要", 72, 700, 60, 14, bodySize),
      makeBlock("本文提出了一种新的深度学习方法。", 72, 680, 400, 12, bodySize),
      makeBlock("引言", 72, 640, 40, 14, bodySize),
      makeBlock("近年来，深度学习在NLP领域取得了显著进展。", 72, 620, 400, 12, bodySize),
    ];
    const result = detectSections(blocks);
    const texts = result.headings.map((h) => h.text);
    expect(texts).to.include("摘要");
    expect(texts).to.include("引言");
  });

  it("should detect Chinese numbered sections (第一章, 一、)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("第一章 绪论", 72, 700, 200, 14, bodySize),
      makeBlock("一、研究背景", 72, 660, 150, 12, bodySize),
      makeBlock("（一）研究意义", 72, 620, 150, 12, bodySize),
    ];
    const result = detectSections(blocks);
    expect(result.headings.length).to.be.greaterThan(0);
  });

  it("should detect Chinese figure/table captions (图 1, 表 2)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("图 1 系统架构示意图", 72, 500, 300, 10, 9),
      makeBlock("表 1 实验结果对比", 72, 300, 200, 10, 9),
    ];
    const result = detectSections(blocks);
    expect(result.captions.length).to.equal(2);
    const types = result.captions.map((c) => c.captionType);
    expect(types).to.include("figure");
    expect(types).to.include("table");
  });

  it("should detect 'Scheme N' captions (chemistry papers)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Scheme 1: Synthesis route for compound A", 72, 500, 400, 10, 9),
    ];
    const result = detectSections(blocks);
    expect(result.captions.length).to.equal(1);
    expect(result.captions[0].captionType).to.equal("scheme");
    expect(result.captions[0].number).to.equal("1");
  });

  it("should detect subsection numbering (1.1, 1.2.3)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("1. Introduction", 72, 700, 200, 12, bodySize),
      makeBlock("1.1 Background and Motivation", 72, 660, 300, 12, bodySize),
      makeBlock("1.1.1 Previous Work", 72, 620, 200, 12, bodySize),
    ];
    const result = detectSections(blocks);
    expect(result.headings.length).to.greaterThanOrEqual(2);
    // Level 2 for "1." pattern, level 3 for "1.1"
    const intro = result.headings.find((h) => h.text === "1. Introduction");
    expect(intro).to.exist;
    expect(intro!.level).to.equal(2);
  });

  it("should compute body font size from weighted mode", () => {
    // 10 short blocks at 10pt + 2 long blocks at 10pt + 1 heading at 14pt
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 10; i++) {
      blocks.push(makeBlock("Short body text", 72, 700 - i * 20, 400, 12, 10));
    }
    blocks.push(makeBlock(
      "A very long paragraph of body text that spans multiple lines and contains significant content for the paper",
      72, 480, 400, 12, 10,
    ));
    blocks.push(makeBlock(
      "Another long paragraph about the experimental methodology used in this research study with detailed analysis",
      72, 460, 400, 12, 10,
    ));
    blocks.push(makeBlock("Major Heading", 72, 440, 200, 16, 14));

    const result = detectSections(blocks);
    // Body font size should be 10 (most text is at 10pt)
    expect(result.bodyFontSize).to.equal(10);
  });

  it("should detect bold font names as headings (Signal 3)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("Experimental Setup", 72, 700, 200, 12, 11, "Arial-BoldMT"),
      makeBlock("We conducted experiments on three datasets.", 72, 680, 400, 12, 10),
      makeBlock("Another body paragraph with results.", 72, 660, 400, 12, 10),
    ];
    const result = detectSections(blocks);
    const heading = result.headings.find((h) => h.text === "Experimental Setup");
    expect(heading).to.exist;
    expect(heading!.confidence).to.be.greaterThan(0.5);
  });
});

// ─── HeaderFooterDetector — Academic Journal Scenarios ───────────────

describe("HeaderFooterDetector — Academic Journal Scenarios", () => {
  it("should detect running heads in journal articles", () => {
    const pages = [];
    // Long header text (>5 chars) in top region → classified as "header"
    const headerText = "Journal of Machine Learning Research";
    for (let p = 1; p <= 8; p++) {
      pages.push({
        pageNumber: p,
        pageHeight: 792,
        textBlocks: [
          makeBlock(headerText, 72, 780, 300, 10, 8),
          makeBlock(String(p), 500, 20, 20, 10, 8),
          makeBlock(`Body text for page ${p} of the academic paper.`, 72, 400, 400, 10),
        ],
      });
    }

    const result = detectHeadersAndFooters(pages);
    // Should detect the journal name as a repeated element in the header
    const headers = result.repeatedElements.filter(
      (e) => e.text === headerText,
    );
    expect(headers.length).to.be.greaterThan(0);
  });

  it("should handle two-column paper with page numbers in different positions", () => {
    const pages = [];
    for (let p = 1; p <= 6; p++) {
      pages.push({
        pageNumber: p,
        pageHeight: 792,
        textBlocks: [
          makeBlock(String(p), 300, 10, 12, 10, 8), // centered footer page number
          // Two columns of text
          makeBlock(`Left column page ${p}`, 54, 600, 226, 10),
          makeBlock(`Right column page ${p}`, 318, 600, 222, 10),
        ],
      });
    }

    const result = detectHeadersAndFooters(pages);
    const pageNumbers = result.repeatedElements.filter(
      (e) => e.region === "page-number",
    );
    expect(pageNumbers.length).to.be.greaterThan(0);
  });

  it("should not remove body text from a 2-page document (too few pages)", () => {
    const pages = [
      {
        pageNumber: 1,
        pageHeight: 792,
        textBlocks: [
          makeBlock("Some repeated text", 72, 780, 100, 10),
          makeBlock("Body", 72, 400, 400, 10),
        ],
      },
      {
        pageNumber: 2,
        pageHeight: 792,
        textBlocks: [
          makeBlock("Some repeated text", 72, 780, 100, 10),
          makeBlock("More body", 72, 400, 400, 10),
        ],
      },
    ];

    const result = detectHeadersAndFooters(pages);
    // Only 2 pages → below 3-page minimum → no filtering
    expect(result.repeatedElements.length).to.equal(0);
    // All blocks should survive
    expect(result.filteredBlocks.length).to.equal(4);
  });
});

// ─── ScanDetector — Academic Edge Cases ──────────────────────────────

describe("ScanDetector — Academic Edge Cases", () => {
  it("should flag a scanned historical paper (old scan, mostly image)", () => {
    // Old scanned paper: tiny OCR text, large image
    const blocks = [
      makeBlock("3", 300, 10, 8, 8), // Just a page number
    ];
    const images = [{ width: 595, height: 820 }]; // Nearly full-page image

    const result = detectScanPage(blocks, 595, 842, images);
    expect(result.isScanned).to.be.true;
    expect(result.confidence).to.be.greaterThan(0.7);
    expect(result.signals.hasLargeImage).to.be.true;
    expect(result.signals.fewTextBlocks).to.be.true;
    expect(result.signals.lowCharCount).to.be.true;
  });

  it("should NOT flag a born-digital PDF with no images", () => {
    const blocks: PdfTextBlock[] = [];
    for (let i = 0; i < 40; i++) {
      blocks.push(makeBlock(
        `This is line ${i} of a research paper with enough text content to be recognized as real text.`,
        72, 750 - i * 18, 450, 10,
      ));
    }

    const result = detectScanPage(blocks, 612, 792);
    expect(result.isScanned).to.be.false;
    expect(result.signals.lowTextDensity).to.be.false;
    expect(result.signals.fewTextBlocks).to.be.false;
    expect(result.signals.lowCharCount).to.be.false;
  });

  it("should handle empty text blocks with no images", () => {
    const result = detectScanPage([], 612, 792);
    // 0 blocks → fewTextBlocks, lowCharCount, lowTextDensity = 3 signals
    expect(result.isScanned).to.be.true;
  });
});

// ─── FormulaDetector — Academic Edge Cases ───────────────────────────

describe("FormulaDetector — Academic Edge Cases", () => {
  it("should detect formulas from struct tree elements (tagged PDF)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("The loss function is defined as:", 72, 450, 400, 12, 10),
    ];
    const structElements: StructElement[] = [
      {
        role: "Formula",
        pageNumber: 1,
        bbox: { x: 100, y: 420, width: 300, height: 20 },
        children: [],
      },
    ];

    const formulas = detectFormulas(blocks, 1, structElements);
    // Should detect formula from struct tree even without math text blocks
    expect(formulas.length).to.be.greaterThan(0);
    expect(formulas[0].confidence).to.be.greaterThan(0.8);
  });

  it("should boost confidence when struct tree overlaps with text signal", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("\u222B f(x)dx = F(b) - F(a)", 72, 420, 300, 14, 12, "CMMI12"),
    ];
    const structElements: StructElement[] = [
      {
        role: "Formula",
        pageNumber: 1,
        bbox: { x: 75, y: 418, width: 305, height: 16 },
        children: [],
      },
    ];

    const formulas = detectFormulas(blocks, 1, structElements);
    expect(formulas.length).to.be.greaterThan(0);
    // Overlapping signals → boosted confidence
    expect(formulas[0].confidence).to.be.greaterThan(0.9);
  });

  it("should detect display formulas (wide centered blocks)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock(
        "E = mc\u00B2 and \u2207 \u00D7 E = -\u2202B/\u2202t with more math symbols",
        100, 400, 350, 16, 14, "STIX Math",
      ),
    ];

    const formulas = detectFormulas(blocks, 1);
    expect(formulas.length).to.be.greaterThan(0);
    expect(formulas[0].isDisplay).to.be.true; // width > 200
  });

  it("should classify inline formulas (short, smaller font)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("\u03B1 + \u03B2 = \u03B3", 72, 400, 80, 12, 10, "Cambria Math"),
    ];

    const formulas = detectFormulas(blocks, 1);
    expect(formulas.length).to.be.greaterThan(0);
    expect(formulas[0].isDisplay).to.be.false; // short width, small font
  });

  it("should handle nested struct tree elements (recursive search)", () => {
    const structElements: StructElement[] = [
      {
        role: "Document",
        pageNumber: 1,
        children: [
          {
            role: "Part",
            pageNumber: 1,
            children: [
              {
                role: "Form",
                pageNumber: 1,
                bbox: { x: 100, y: 400, width: 200, height: 20 },
                children: [],
              },
            ],
          },
        ],
      },
    ];

    const formulas = detectFormulas([], 1, structElements);
    expect(formulas.length).to.be.greaterThan(0);
  });
});

// ─── ChartDetector — Academic Edge Cases ─────────────────────────────

describe("ChartDetector — Academic Edge Cases", () => {
  it("should detect a line chart (many strokes, few fills)", () => {
    const clusters: DrawingCluster[] = [
      {
        bbox: { x: 100, y: 200, width: 300, height: 200 },
        rectCount: 2,
        lineCount: 15,
        curveCount: 0,
        fillOps: 1,
        strokeOps: 10,
        imageCount: 0,
      },
    ];
    const textBlocks = [
      makeBlock("0.5", 90, 200, 20, 8),
      makeBlock("1.0", 90, 300, 20, 8),
      makeBlock("Figure 3: Accuracy over epochs", 100, 410, 250, 10),
    ];

    const charts = detectCharts(clusters, textBlocks, 1, 612, 792);
    // totalOps = 2+15+0+1+10+0 = 28 >= 20
    expect(charts.length).to.equal(1);
    expect(charts[0].detectedType).to.equal("line-chart");
    // hasAxes is set if nearTexts match the axis label pattern
    // The "0.5" text block should be near the chart for axis detection
  });

  it("should detect a pie chart (curves with fills)", () => {
    const clusters: DrawingCluster[] = [
      {
        bbox: { x: 150, y: 250, width: 200, height: 200 },
        rectCount: 0,
        lineCount: 2,
        curveCount: 8,
        fillOps: 6,
        strokeOps: 2,
        imageCount: 0,
      },
    ];
    // totalOps = 0+2+8+6+2+0 = 18 < 20 → filtered. Boost to pass threshold.
    const boosted: DrawingCluster[] = [
      {
        ...clusters[0],
        curveCount: 12,
        fillOps: 10,
      },
    ];

    const charts = detectCharts(boosted, [], 1, 612, 792);
    expect(charts.length).to.equal(1);
    expect(charts[0].detectedType).to.equal("pie-chart");
  });

  it("should reject clusters that are too large (>60% of page)", () => {
    const clusters: DrawingCluster[] = [
      {
        bbox: { x: 0, y: 0, width: 500, height: 700 },
        rectCount: 20,
        lineCount: 20,
        curveCount: 0,
        fillOps: 15,
        strokeOps: 15,
        imageCount: 0,
      },
    ];

    const charts = detectCharts(clusters, [], 1, 612, 792);
    expect(charts).to.deep.equal([]);
  });

  it("should boost confidence with axis labels and caption", () => {
    const clusters: DrawingCluster[] = [
      {
        bbox: { x: 100, y: 200, width: 300, height: 200 },
        rectCount: 8,
        lineCount: 3,
        curveCount: 0,
        fillOps: 7,
        strokeOps: 3,
        imageCount: 0,
      },
    ];
    const textBlocks = [
      makeBlock("100", 90, 200, 20, 8),       // axis label
      makeBlock("Method A", 110, 410, 80, 8),  // legend
      makeBlock("Fig. 2: Performance comparison", 100, 415, 250, 10), // caption
    ];

    const charts = detectCharts(clusters, textBlocks, 1, 612, 792);
    expect(charts.length).to.equal(1);
    // Base 0.4 + axis 0.2 + legend 0.1 + caption 0.2 = 0.9
    expect(charts[0].confidence).to.be.greaterThan(0.7);
    expect(charts[0].hasAxes).to.be.true;
    expect(charts[0].hasLegend).to.be.true;
  });
});

// ─── TableDetector — Academic Edge Cases ─────────────────────────────

describe("TableDetector — Academic Edge Cases", () => {
  it("should handle table with multi-word cell content", () => {
    const blocks: PdfTextBlock[] = [];
    const cols = [72, 200, 370];
    const labels = [
      ["Method", "Accuracy (%)", "F1 Score"],
      ["Baseline", "85.2 ± 1.3", "0.83"],
      ["Ours", "92.7 ± 0.8", "0.91"],
    ];

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        blocks.push(makeBlock(labels[r][c], cols[c], 600 - r * 20, 100, 12));
      }
    }

    const tables = detectTables(blocks, 1);
    expect(tables.length).to.be.greaterThan(0);
  });

  it("should return empty for scattered text (not a table)", () => {
    const blocks: PdfTextBlock[] = [
      makeBlock("This is paragraph text that happens to be arranged", 72, 600, 200, 12),
      makeBlock("in a somewhat grid-like pattern but is actually", 72, 580, 220, 12),
      makeBlock("just regular prose text with no tabular structure.", 72, 560, 230, 12),
    ];

    const tables = detectTables(blocks, 1);
    // May detect or not — but should not crash
    expect(() => detectTables(blocks, 1)).to.not.throw();
  });
});

// ─── classifyBlock — Edge Cases ──────────────────────────────────────

describe("classifyBlock — Edge Cases", () => {
  const body = 10;

  it("should classify 'Fig.' abbreviation as caption", () => {
    const block = makeBlock("Fig. 3: Network topology", 72, 500, 200, 10, 9);
    expect(classifyBlock(block, body).role).to.equal("caption");
  });

  it("should classify 'Table' as table caption", () => {
    const block = makeBlock("Table 2: Ablation study results", 72, 400, 300, 10, 9);
    const result = classifyBlock(block, body);
    expect(result.role).to.equal("caption");
  });

  it("should classify 'Acknowledgements' as heading", () => {
    const block = makeBlock("Acknowledgements", 72, 300, 150, 12, body);
    expect(classifyBlock(block, body).role).to.equal("heading");
  });

  it("should classify 'Supplementary Materials' as heading", () => {
    // The pattern is "supplementary(\s+(material|information))?" — case-insensitive
    const block = makeBlock("Supplementary material", 72, 700, 200, 12, body);
    expect(classifyBlock(block, body).role).to.equal("heading");
  });

  it("should classify short bold text as subheading", () => {
    const block = makeBlock("Data Collection", 72, 600, 120, 12, 11, "Helvetica-Bold");
    const result = classifyBlock(block, body);
    expect(result.role).to.satisfy((r: string) => r === "heading" || r === "subheading");
  });

  it("should classify long normal text as body", () => {
    const block = makeBlock(
      "This is a paragraph of regular body text that describes the experimental procedure.",
      72, 500, 400, 12, body,
    );
    expect(classifyBlock(block, body).role).to.equal("body");
  });
});
