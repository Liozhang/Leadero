/**
 * Real PDF Analysis Test
 *
 * Loads a real academic PDF using pdf.js directly (no Zotero dependency),
 * runs through all layout detectors, and prints results.
 *
 * Usage: npx tsx tests/pdf-real-test.ts <path-to-pdf>
 */

import { readFileSync } from "fs";
import { analyzePage } from "../src/core/pdf/PdfPageAnalyzer";
import { detectColumns } from "../src/core/pdf/layout/ColumnDetector";
import { detectHeadersAndFooters } from "../src/core/pdf/layout/HeaderFooterDetector";
import { detectTables } from "../src/core/pdf/layout/TableDetector";
import { detectFormulas } from "../src/core/pdf/layout/FormulaDetector";
import { detectScanPage } from "../src/core/pdf/layout/ScanDetector";
import { renderTableMarkdown } from "../src/core/pdf/PdfAnalyzerPipeline";

// pdf.js — legacy build for Node.js (no DOMMatrix required)
import { createRequire } from "module";
import { resolve } from "path";
const req = createRequire(import.meta.url);
const pdfjsPath = resolve(
  process.cwd(),
  "node_modules/@pdf2md/core/node_modules/pdfjs-dist/legacy/build/pdf.mjs",
);
const pdfjsLib = req(pdfjsPath);

const pdfPath = process.argv[2] || "C:/Users/ZHHlo/Zotero/storage/8T2WUYNA/2312.pdf";

async function main() {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`PDF Analysis: ${pdfPath}`);
  console.log(`${"=".repeat(60)}\n`);

  // Load PDF
  const data = new Uint8Array(readFileSync(pdfPath));
  const doc = await pdfjsLib.getDocument({
    data,
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;

  const totalPages = doc.numPages;
  console.log(`Total pages: ${totalPages}\n`);

  // Phase 1: Extract text blocks per page
  const pageResults: Array<{
    pageNumber: number;
    textBlocks: any[];
    pageWidth: number;
    pageHeight: number;
  }> = [];

  const startTime = Date.now();

  for (let i = 1; i <= Math.min(totalPages, 10); i++) {
    const page = await doc.getPage(i);
    const result = await analyzePage(page);
    pageResults.push({
      pageNumber: i,
      textBlocks: result.textBlocks,
      pageWidth: result.pageWidth,
      pageHeight: result.pageHeight,
    });
  }

  console.log(`Phase 1 (text extraction): ${Date.now() - startTime}ms\n`);

  // Phase 2: Header/footer detection (cross-page)
  const hfResult = detectHeadersAndFooters(
    pageResults.map((p) => ({
      pageNumber: p.pageNumber,
      textBlocks: p.textBlocks,
      pageHeight: p.pageHeight,
    })),
  );

  console.log("--- Header/Footer Detection ---");
  if (hfResult.repeatedElements.length > 0) {
    for (const elem of hfResult.repeatedElements.slice(0, 10)) {
      console.log(
        `  [${elem.region}] "${elem.text.slice(0, 50)}" (pages: ${elem.occurrences})`,
      );
    }
  } else {
    console.log("  No repeated elements detected");
  }
  console.log();

  // Remove filtered blocks
  const removalTexts = new Set(hfResult.repeatedElements.map((e) => e.text));
  const filteredPages = pageResults.map((p) => ({
    ...p,
    textBlocks: p.textBlocks.filter((b) => !removalTexts.has(b.text)),
  }));

  // Phase 3: Per-page analysis
  for (const page of filteredPages) {
    console.log(`--- Page ${page.pageNumber} ---`);

    // Column detection
    const colResult = detectColumns(
      page.textBlocks,
      page.pageWidth,
      page.pageHeight,
      page.pageNumber,
    );
    if (colResult.layout) {
      console.log(
        `  Columns: ${colResult.layout.columns.length} (confidence: ${colResult.layout.confidence.toFixed(2)})`,
      );
    } else {
      console.log("  Columns: single-column");
    }

    // Table detection
    const tables = detectTables(page.textBlocks, page.pageNumber);
    if (tables.length > 0) {
      for (const table of tables) {
        console.log(
          `  Table: ${table.rows.length} rows × ${table.rows[0]?.cells.length ?? 0} cols` +
            ` (confidence: ${table.confidence.toFixed(2)})` +
            (table.caption ? ` caption: "${table.caption.slice(0, 60)}"` : ""),
        );
        // Print first 3 rows
        for (let r = 0; r < Math.min(3, table.rows.length); r++) {
          const cells = table.rows[r].cells.map((c: any) => c.text.trim()).join(" | ");
          console.log(`    ${cells}`);
        }
        if (table.rows.length > 3) {
          console.log(`    ... (${table.rows.length - 3} more rows)`);
        }
      }
    } else {
      console.log("  Tables: none detected");
    }

    // Formula detection
    const formulas = detectFormulas(page.textBlocks, page.pageNumber);
    if (formulas.length > 0) {
      for (const f of formulas.slice(0, 5)) {
        console.log(
          `  Formula: ${f.isDisplay ? "display" : "inline"}` +
            ` (conf: ${f.confidence.toFixed(2)})` +
            (f.textRepresentation ? ` "${f.textRepresentation.slice(0, 50)}"` : ""),
        );
      }
      if (formulas.length > 5) {
        console.log(`  ... ${formulas.length - 5} more formulas`);
      }
    } else {
      console.log("  Formulas: none detected");
    }

    // Scan detection
    const scan = detectScanPage(page.textBlocks, page.pageWidth, page.pageHeight);
    if (scan.isScanned) {
      console.log(`  Scanned: YES (confidence: ${scan.confidence.toFixed(2)})`);
    }

    // Sample text (first 5 blocks)
    const sampleBlocks = page.textBlocks.slice(0, 5);
    if (sampleBlocks.length > 0) {
      console.log("  Text sample:");
      for (const b of sampleBlocks) {
        console.log(`    [${b.fontName} ${b.fontSize.toFixed(1)}pt] ${b.text.slice(0, 80)}`);
      }
    }

    console.log();
  }

  // Summary
  const elapsed = Date.now() - startTime;
  console.log(`${"=".repeat(60)}`);
  console.log(`Summary: ${filteredPages.length} pages analyzed in ${elapsed}ms`);
  console.log(
    `Headers/footers filtered: ${hfResult.repeatedElements.length} elements`,
  );

  const allTables = filteredPages.flatMap((p) =>
    detectTables(p.textBlocks, p.pageNumber),
  );
  const allFormulas = filteredPages.flatMap((p) =>
    detectFormulas(p.textBlocks, p.pageNumber),
  );
  const columnPages = filteredPages.filter(
    (p) => detectColumns(p.textBlocks, p.pageWidth, p.pageHeight, p.pageNumber).layout !== null,
  );
  const scannedPages = filteredPages.filter(
    (p) => detectScanPage(p.textBlocks, p.pageWidth, p.pageHeight).isScanned,
  );

  console.log(`Tables detected: ${allTables.length}`);
  console.log(`Formulas detected: ${allFormulas.length}`);
  console.log(`Pages with columns: ${columnPages.length} (${columnPages.map((p) => p.pageNumber).join(", ") || "none"})`);
  console.log(`Scanned pages: ${scannedPages.length} (${scannedPages.map((p) => p.pageNumber).join(", ") || "none"})`);
  console.log(`${"=".repeat(60)}\n`);
}

main().catch((e) => {
  console.error("Error:", e.message);
  process.exit(1);
});
