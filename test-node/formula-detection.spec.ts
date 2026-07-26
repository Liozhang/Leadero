/* eslint-disable no-undef */
/**
 * formula-detection.spec — Unit tests for the formula-paragraph heuristic.
 *
 * ODL folds formula characters into ordinary paragraph text. The translator
 * would corrupt those math symbols, so odlToAssembly flags dense-formula
 * paragraphs for vision-model LaTeX extraction. These tests pin the heuristic's
 * true-positive and false-positive behavior.
 *
 * Pure functions — no JVM/Zotero. Run: npm run test:unit -- formula-detection
 */

import { describe, it, expect } from "vitest";
import {
  isFormulaParagraph,
  odlAnalysisToAssembly,
} from "../src/core/pdf/translation/odlToAssembly";
import type { PdfDocumentAnalysis } from "../src/core/pdf/PdfIR";

describe("isFormulaParagraph", () => {
  it("flags a paragraph with Greek letters + operators", () => {
    expect(isFormulaParagraph("where α = 0.05 and β ≥ 0.8")).toBe(true);
  });

  it("flags LaTeX command residue (\\frac, \\sum)", () => {
    expect(isFormulaParagraph("the term \\frac{a}{b} gives \\sum x_i")).toBe(
      true,
    );
  });

  it("flags summation/integral symbols", () => {
    expect(isFormulaParagraph("total ∑ x_i and integral ∫ f(x) dx")).toBe(true);
  });

  it("does NOT flag plain English text", () => {
    expect(isFormulaParagraph("The results show a significant effect.")).toBe(
      false,
    );
  });

  it("does NOT flag a single stray Greek letter (below threshold)", () => {
    // Only one formula char → below default threshold of 2 → not flagged.
    expect(isFormulaParagraph("The alpha channel is opaque.")).toBe(false);
  });

  it("respects a custom threshold", () => {
    expect(isFormulaParagraph("β only", 1)).toBe(true);
    expect(isFormulaParagraph("β only", 2)).toBe(false);
  });

  it("handles empty / whitespace text", () => {
    expect(isFormulaParagraph("")).toBe(false);
    expect(isFormulaParagraph("   ")).toBe(false);
  });
});

describe("odlAnalysisToAssembly formula block extraction", () => {
  function buildAnalysis(texts: string[]): PdfDocumentAnalysis {
    return {
      source: "tier2-opendataloader-pdf",
      totalPages: 1,
      pages: [
        {
          pageNumber: 1,
          width: 612,
          height: 792,
          textBlocks: texts.map((t) => ({
            text: t,
            bbox: { x: 50, y: 700, width: 200, height: 15 },
            fontSize: 10,
            fontName: "Helvetica",
            hasEOL: false,
          })),
          regions: [],
          tables: [],
          columns: null,
          chartAreas: [],
          formulas: [],
          repeatedElements: [],
          citations: [],
          isScanned: false,
        },
      ],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: "",
      confidence: 0.9,
      hasRawItems: false,
      processingMs: 0,
    };
  }

  it("collects formula blocks with correct paragraphIndex + bbox", () => {
    const analysis = buildAnalysis([
      "Normal intro sentence.", // index 0, not formula
      "so α + β ≥ γ holds", // index 1, formula
      "Another plain paragraph.", // index 2, not formula
      "∫ f(x) dx = ∑ y_i", // index 3, formula
    ]);

    const { formulaBlocks, assemblies } = odlAnalysisToAssembly(analysis);

    expect(formulaBlocks).toHaveLength(2);
    expect(formulaBlocks[0].paragraphIndex).toBe(1);
    expect(formulaBlocks[0].pageNumber).toBe(1);
    expect(formulaBlocks[0].bbox).toEqual({
      x: 50,
      y: 700,
      width: 200,
      height: 15,
    });
    expect(formulaBlocks[0].originalText).toBe("so α + β ≥ γ holds");
    expect(formulaBlocks[1].paragraphIndex).toBe(3);

    // The assembly still contains all 4 paragraphs (none dropped).
    expect(assemblies[0].paragraphs).toHaveLength(4);
  });

  it("returns no formula blocks for a text-only document", () => {
    const analysis = buildAnalysis([
      "All plain text here.",
      "Nothing mathematical at all.",
    ]);
    const { formulaBlocks } = odlAnalysisToAssembly(analysis);
    expect(formulaBlocks).toEqual([]);
  });
});
