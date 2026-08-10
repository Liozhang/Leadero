/**
 * Compare OpenDataLoader adapter output against raw pdfjs-dist text extraction.
 *
 * Run: npx tsx test/odl-vs-pdfjs-compare.ts
 */

import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

const __filename = fileURLToPath(import.meta.url);
const __dirname = __filename.substring(0, __filename.lastIndexOf("/") || __filename.lastIndexOf("\\"));

async function main() {
  // 1. Load OpenDataLoader JSON output
  const jsonPath = "D:/github_code/leadero/test/odl-out/b.json";
  const rawJson = readFileSync(jsonPath, "utf-8");
  const root = JSON.parse(rawJson);

  // 2. Adapt to PdfDocumentAnalysis
  const adapted = adaptOpenDataLoaderJson(root);

  console.log("=== OpenDataLoader Adapter Output ===");
  console.log("totalPages:", adapted.totalPages);
  console.log("pages:", adapted.pages.length);
  console.log("allTables:", adapted.allTables.length);
  console.log("allFormulas:", adapted.allFormulas.length);
  console.log("allChartAreas:", adapted.allChartAreas.length);
  console.log("filteredText length:", adapted.filteredText.length);
  console.log("filteredMarkdown length:", adapted.filteredMarkdown.length);
  console.log("confidence:", adapted.confidence);

  // 3. Count structural elements
  const headingCount = adapted.pages.reduce((sum, p) => {
    return sum + p.textBlocks.filter(b => b.text.startsWith("#")).length;
  }, 0);
  console.log("heading textBlocks:", headingCount);

  // 4. Extract raw text via pdfjs-dist for comparison
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdfPath = "D:/github_code/leadero/test/fixtures/b.pdf";
  const pdfData = new Uint8Array(await readFile(pdfPath));
  const doc = await pdfjs.getDocument({ data: pdfData }).promise;

  let rawText = "";
  for (let i = 1; i <= Math.min(10, doc.numPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const pageText = content.items.map((item: any) => item.str).join(" ");
    rawText += `\n--- Page ${i} ---\n${pageText}`;
  }

  console.log("\n=== Raw pdfjs-dist text (first 10 pages) ===");
  console.log(rawText.slice(0, 2000));

  console.log("\n=== Adapter filteredMarkdown (first 10 pages) ===");
  // The adapter's filteredMarkdown includes page markers per page
  console.log(adapted.filteredMarkdown.slice(0, 2000));

  // 5. Compare word counts
  const adapterWords = adapted.filteredText.split(/\s+/).filter(Boolean).length;
  const rawWords = rawText.split(/\s+/).filter(Boolean).length;
  console.log("\n=== Word count comparison (first 10 pages) ===");
  console.log("Raw pdfjs-dist words:", rawWords);
  console.log("Adapter words:", adapterWords);
  console.log("Coverage:", adapterWords / rawWords > 0.8 ? "GOOD" : "LOW");

  // 6. Check heading quality
  const page1Headings = adapted.pages[0].textBlocks.filter(b => b.text.startsWith("#"));
  console.log("\n=== Page 1 headings from adapter ===");
  for (const h of page1Headings.slice(0, 5)) {
    console.log(h.text.slice(0, 80));
  }

  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
