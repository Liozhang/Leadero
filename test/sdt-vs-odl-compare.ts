/**
 * sdt-vs-odl-compare.ts — Side-by-side comparison of SDT vs ODL for PDF→markdown.
 *
 * Compares two real outputs:
 *   - SDT: zotero/reader/structured-document-text/test/fixtures/pdf/1.json
 *           (Trace-based JIT paper, 14 pages, 249 blocks)
 *   - ODL: leadero/test/odl-out/b.json
 *           (ukbflow R package docs, 73 pages, 110K markdown)
 *
 * Run: npx tsx test/sdt-vs-odl-compare.ts
 */

import { readFileSync } from "node:fs";
import { getFulltextFromStructuredText } from "../../zotero/reader/structured-document-text/src/fulltext.js";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

// =============================================================================
// Load real data
// =============================================================================

const SDT_FIXTURE = "D:/github_code/zotero/reader/structured-document-text/test/fixtures/pdf/1.json";
const ODL_FIXTURE = "D:/github_code/leadero/test/odl-out/b.json";

const sdt = JSON.parse(readFileSync(SDT_FIXTURE, "utf8"));
const odlRoot = JSON.parse(readFileSync(ODL_FIXTURE, "utf8"));
const odl = adaptOpenDataLoaderJson(odlRoot);

// =============================================================================
// Helpers
// =============================================================================

function separator(title: string) {
  console.log("\n" + "=".repeat(70));
  console.log("  " + title);
  console.log("=".repeat(70));
}

function countTypes(blocks: any[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of blocks) {
    counts[b.type] = (counts[b.type] || 0) + 1;
  }
  return counts;
}

function maxDepth(obj: any, d = 0): number {
  if (!obj || typeof obj !== "object") return d;
  if (Array.isArray(obj)) {
    return Math.max(0, ...obj.map((item) => maxDepth(item, d + 1)));
  }
  let child = d;
  for (const key of Object.keys(obj)) {
    child = Math.max(child, maxDepth((obj as any)[key], d + 1));
  }
  return child;
}

function outlineDepth(items: any[]): number {
  if (!items?.length) return 0;
  return 1 + Math.max(...items.map((i: any) => outlineDepth(i.children || [])));
}

// =============================================================================
// 1. Document overview
// =============================================================================

separator("1. DOCUMENT OVERVIEW");

console.log("\nSDT (JIT paper, 14 pages):");
console.log(`  Pages:           ${sdt.catalog.pages.length}`);
console.log(`  Top-level blocks: ${sdt.content.length}`);
console.log(`  Outline entries:  ${sdt.catalog.outline.length}`);
console.log(`  Outline depth:    ${outlineDepth(sdt.catalog.outline)}`);
console.log(`  Schema version:   ${sdt.schemaVersion}`);
console.log(`  Processor:        ${sdt.metadata.processor.type} v${sdt.metadata.processor.version}`);
console.log(`  Source:           ${sdt.metadata.source.contentType}`);

const sdtFulltext = getFulltextFromStructuredText(sdt, sdt.catalog.pages.map((_: any, i: number) => i));
console.log(`  Fulltext chars:   ${sdtFulltext.length}`);
console.log(`  Fulltext lines:   ${sdtFulltext.split("\n").length}`);

console.log("\nODL (ukbflow docs, 73 pages):");
console.log(`  Pages:            ${odl.totalPages}`);
console.log(`  Pages adapted:    ${odl.pages.length}`);
console.log(`  Total kids:       ${odlRoot.kids?.length || "N/A"}`);
console.log(`  Outline entries:  N/A (ODL has no outline)`);
console.log(`  filteredText:     ${odl.filteredText.length} chars`);
console.log(`  filteredMarkdown: ${odl.filteredMarkdown.length} chars`);
console.log(`  confidence:       ${odl.confidence}`);
console.log(`  source:          ${odl.source}`);

// =============================================================================
// 2. Block type distribution
// =============================================================================

separator("2. BLOCK TYPE DISTRIBUTION");

const sdtTypes = countTypes(sdt.content);
console.log("\nSDT block types:");
for (const [type, count] of Object.entries(sdtTypes).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${type.padEnd(20)} ${count.toString().padStart(4)} (${(count / sdt.content.length * 100).toFixed(1)}%)`);
}

const odlTypes = countTypes(odlRoot.kids || []);
console.log("\nODL element types:");
for (const [type, count] of Object.entries(odlTypes).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${type.padEnd(20)} ${count.toString().padStart(4)} (${(count / (odlRoot.kids?.length || 1) * 100).toFixed(1)}%)`);
}

// =============================================================================
// 3. Heading / structure quality
// =============================================================================

separator("3. HEADING / STRUCTURE QUALITY");

const sdtHeadings = sdt.content.filter((b: any) => b.type === "heading");
console.log(`\nSDT headings: ${sdtHeadings.length}`);
console.log("  Level distribution:");
const sdtLevels: Record<string, number> = {};
for (const h of sdtHeadings) {
  const lvl = h.level ?? "unknown";
  sdtLevels[lvl] = (sdtLevels[lvl] || 0) + 1;
}
for (const [lvl, count] of Object.entries(sdtLevels).sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log(`    H${lvl.padEnd(6)} ${count}`);
}
console.log("  Sample headings:");
for (const h of sdtHeadings.slice(0, 8)) {
  const text = h.content?.map((t: any) => t.text).join("").slice(0, 50);
  console.log(`    [${h.level ?? "?"}] ${text}`);
}

const odlHeadings = (odlRoot.kids || []).filter((k: any) => k.type === "heading");
console.log(`\nODL headings: ${odlHeadings.length}`);
console.log("  Level distribution:");
const odlLevels: Record<string, number> = {};
for (const h of odlHeadings) {
  const lvl = h.headingLevel ?? "?";
  odlLevels[lvl] = (odlLevels[lvl] || 0) + 1;
}
for (const [lvl, count] of Object.entries(odlLevels).sort((a, b) => Number(a[0]) - Number(b[0]))) {
  console.log(`    H${lvl.padEnd(6)} ${count}`);
}
console.log("  Sample headings:");
for (const h of odlHeadings.slice(0, 8)) {
  console.log(`    [${h.headingLevel ?? "?"}] ${(h.content || "").slice(0, 50)}`);
}

// =============================================================================
// 4. Tables
// =============================================================================

separator("4. TABLES");

const sdtTables = sdt.content.filter((b: any) => b.type === "table");
console.log(`\nSDT tables: ${sdtTables.length}`);
for (const t of sdtTables) {
  console.log(`  Table at block ${sdt.content.indexOf(t)}`);
  console.log(`  caption: ${t.caption?.content?.map((x: any) => x.text).join("") || "(none)"}`);
  console.log(`  rows: ${t.rows?.length ?? "unknown"}  cols: ${t.rows?.[0]?.cells?.length ?? "?"}`);
}

const odlTables = (odlRoot.kids || []).filter((k: any) => k.type === "table");
console.log(`\nODL tables: ${odlTables.length}`);
for (const t of odlTables.slice(0, 3)) {
  console.log(`  Table at page ${t["page number"]}`);
  console.log(`  rows: ${t.rows?.length ?? "?"}  cols: ${t.rows?.[0]?.cells?.length ?? "?"}`);
  if (t.rows?.[0]?.cells) {
    const firstRow = t.rows[0].cells.map((c: any) => (c.content || "").slice(0, 15)).join(" | ");
    console.log(`  first row: ${firstRow}`);
  }
}

// =============================================================================
// 5. Figures / Images
// =============================================================================

separator("5. FIGURES / IMAGES");

const sdtImages = sdt.content.filter((b: any) => b.type === "image");
console.log(`\nSDT images: ${sdtImages.length}`);
for (const img of sdtImages.slice(0, 3)) {
  const caption = img.caption?.content?.map((t: any) => t.text).join("").slice(0, 60);
  console.log(`  image at block ${sdt.content.indexOf(img)}  caption: ${caption || "(none)"}`);
}

const odlImages = (odlRoot.kids || []).filter((k: any) => k.type === "image");
console.log(`\nODL images: ${odlImages.length}`);
for (const img of odlImages.slice(0, 3)) {
  console.log(`  image at page ${img["page number"]}  bbox: ${img["bounding box"]?.join(" x ")}`);
  console.log(`  source: ${img.source ? "yes" : "no"}  data: ${img.data ? "yes (" + img.data.length + " chars)" : "no"}`);
}

// =============================================================================
// 6. Reading order / dual-column
// =============================================================================

separator("6. READING ORDER (DUAL-COLUMN CHECK)");

console.log("\nSDT page 1 block sequence (first 12 blocks):");
const page1End = sdt.catalog.pages[0].contentRange[1][0];
const page1Blocks = sdt.content.slice(0, page1End);
for (let i = 0; i < Math.min(12, page1Blocks.length); i++) {
  const b = page1Blocks[i];
  const text = b.content?.map((t: any) => t.text).join("").slice(0, 35);
  console.log(`  [${i.toString().padStart(2)}] ${b.type.padEnd(14)} ${text}...`);
}
console.log("  -> Reading order follows part chains (nextPart/previousPart) for split paragraphs");

console.log("\nODL page 1 element sequence (first 12 kids on page 1):");
const odlPage1 = (odlRoot.kids || []).filter((k: any) => k["page number"] === 1);
for (let i = 0; i < Math.min(12, odlPage1.length); i++) {
  const k = odlPage1[i];
  console.log(`  [${i.toString().padStart(2)}] ${k.type.padEnd(14)} ${(k.content || "").slice(0, 35)}...`);
}
console.log("  -> ODL uses spatial bbox order; dual-column correction depends on ODL layout engine");

// =============================================================================
// 7. Anchor / position precision
// =============================================================================

separator("7. ANCHOR / POSITION PRECISION");

const sdtWithAnchors = sdt.content.filter((b: any) => b.anchor).length;
const sdtWithPageRects = sdt.content.filter((b: any) => b.anchor?.pageRects).length;
const sdtWithTextMap = sdt.content.filter((b: any) => b.content?.some((t: any) => t.anchor?.textMap)).length;
console.log(`\nSDT anchor coverage:`);
console.log(`  blocks with anchor:         ${sdtWithAnchors} / ${sdt.content.length} (${(sdtWithAnchors / sdt.content.length * 100).toFixed(1)}%)`);
console.log(`  blocks with pageRects:      ${sdtWithPageRects} / ${sdt.content.length} (${(sdtWithPageRects / sdt.content.length * 100).toFixed(1)}%)`);
console.log(`  blocks with textMap spans:  ${sdtWithTextMap} / ${sdt.content.length} (${(sdtWithTextMap / sdt.content.length * 100).toFixed(1)}%)`);
console.log("  -> Enables: Reading Mode, annotations, search highlighting, read-aloud sync");

let odlWithBbox = 0;
let odlWithFont = 0;
for (const k of odlRoot.kids || []) {
  if (k["bounding box"]) odlWithBbox++;
  if (k["font size"]) odlWithFont++;
}
console.log(`\nODL position coverage:`);
console.log(`  elements with bbox:         ${odlWithBbox} / ${odlRoot.kids?.length || 0} (${(odlWithBbox / (odlRoot.kids?.length || 1) * 100).toFixed(1)}%)`);
console.log(`  elements with font size:    ${odlWithFont} / ${odlRoot.kids?.length || 0} (${(odlWithFont / (odlRoot.kids?.length || 1) * 100).toFixed(1)}%)`);
console.log("  -> Enables: layout-preserving translation, split-view, bbox-based rendering");

// =============================================================================
// 8. Markdown output quality
// =============================================================================

separator("8. MARKDOWN OUTPUT QUALITY");

// Convert SDT to markdown-like text
function sdtToMarkdown(blocks: any[], indent = ""): string {
  const parts: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case "heading":
        const level = block.level || 1;
        const text = block.content?.map((t: any) => t.text).join("") || "";
        parts.push(`${"#".repeat(level)} ${text}`);
        break;
      case "paragraph":
        parts.push(block.content?.map((t: any) => t.text).join("") || "");
        break;
      case "list":
        for (const item of block.content || []) {
          const itemText = item.content?.map((t: any) => t.text).join("") || "";
          parts.push(`- ${itemText}`);
        }
        break;
      case "preformatted":
        parts.push("```");
        parts.push(block.content?.map((t: any) => t.text).join("") || "");
        parts.push("```");
        break;
      case "image":
        parts.push(`[Image: ${block.caption?.content?.map((t: any) => t.text).join("") || "untitled"}]`);
        break;
      case "table":
        parts.push("[Table: structure available but no markdown table output in current SDT]");
        break;
      default:
        parts.push(block.content?.map((t: any) => t.text).join("") || "");
    }
  }
  return parts.join("\n\n");
}

const sdtMarkdown = sdtToMarkdown(sdt.content);
console.log(`\nSDT -> markdown (simulated conversion):`);
console.log(`  chars:   ${sdtMarkdown.length}`);
console.log(`  lines:   ${sdtMarkdown.split("\n").length}`);
console.log(`  headings: ${(sdtMarkdown.match(/^#+\s/gm) || []).length}`);
console.log(`  code blocks: ${(sdtMarkdown.match(/```/g) || []).length / 2}`);
console.log("\n  First 500 chars:");
console.log("  " + sdtMarkdown.slice(0, 500).replace(/\n/g, "\n  "));

console.log(`\nODL -> markdown (actual adapter output):`);
console.log(`  chars:   ${odl.filteredMarkdown.length}`);
console.log(`  lines:   ${odl.filteredMarkdown.split("\n").length}`);
console.log(`  headings: ${(odl.filteredMarkdown.match(/^#+\s/gm) || []).length}`);
console.log(`  tables:   ${(odl.filteredMarkdown.match(/^\|.+\|$/gm) || []).length} table rows`);
console.log("\n  First 500 chars:");
console.log("  " + odl.filteredMarkdown.slice(0, 500).replace(/\n/g, "\n  "));

// =============================================================================
// 9. Speed / performance
// =============================================================================

separator("9. SPEED / PERFORMANCE");

console.log("\nSDT:");
console.log("  Generation: Done once by document-worker (off-main-thread)");
console.log("  Storage:    Binary .sdt pack on disk (cached)");
console.log("  Read:       Pure JS, no JVM, ~instant for cached packs");
console.log("  Pack size:  138,362 bytes (14-page academic paper with anchors)");

console.log("\nODL:");
console.log("  Generation: java -jar opendataloader-pdf-cli.jar (JVM spawn)");
console.log("  Storage:    JSON in AICache (Leadero) or .sdt cache (Zotero)");
console.log("  Read:       JSON parse + adapter mapping");
console.log("  ODL JSON:   438,041 bytes (73-page R package docs)");
console.log(`  processingMs: ${odl.processingMs || "N/A"} (stored in PdfIR)`);

// =============================================================================
// 10. Feature matrix
// =============================================================================

separator("10. FEATURE MATRIX");

const features: [string, string, string][] = [
  ["Heading hierarchy",   "Native (type+level)",        "Native (headingLevel)"],
  ["Reading order",       "Part chains (nextPart/prev)", "Spatial bbox order"],
  ["Dual-column fix",     "Yes (native)",                "Yes (ODL engine)"],
  ["Tables",              "Schema only (not emitted)",   "Yes (markdown | pipes)"],
  ["Images",              "Yes (with caption + crops)",  "Yes (with base64 data)"],
  ["Formulas",            "Preformatted / textMap",      "Formula type + latex"],
  ["Code blocks",         "Preformatted",                "TextBlock / paragraph"],
  ["Outline / TOC",       "Yes (native)",                "No"],
  ["Page mapping",        "contentRange (blocks)",       "page number per kid"],
  ["Position anchors",    "textMap + pageRects",         "boundingBox + fontSize"],
  ["Character offsets",   "Yes (textMap)",               "No (bbox only)"],
  ["Search integration",  "SDTView DOM search",          "Post-hoc text search"],
  ["Annotations",         "SDT→PDF position mapper",     "No direct support"],
  ["Read Aloud",          "SDT segments",                "No"],
  ["Markdown output",     "Needs conversion",            "Native filteredMarkdown"],
  ["Cache format",        "Binary .sdt",                 "JSON"],
  ["JVM required",        "No",                          "Yes"],
  ["Generation speed",    "Fast (JS)",                   "Slow (JVM startup)"],
  ["Off-thread safe",     "Yes (document-worker)",       "No (blocking JVM)"],
];

console.log("\nFeature                    | SDT                        | ODL");
console.log("-".repeat(80));
for (const [feat, sdtF, odlF] of features) {
  console.log(`${feat.padEnd(26)} | ${sdtF.padEnd(26)} | ${odlF}`);
}

// =============================================================================
// 11. Verdict
// =============================================================================

separator("11. VERDICT");

console.log(`
SDT is better when:
  - You need structure (headings, outline, TOC) for navigation
  - You want fast, JVM-free access to cached full text
  - You need page-accurate section extraction (get pages 3-5)
  - The paper is text-heavy (most CS/math papers)
  - You want dual-column correction already handled
  - You need search / read-aloud / annotations on top

ODL is better when:
  - You need tables (SDT currently doesn't emit them for PDFs)
  - You need layout-preserving translation (bbox + fontSize required)
  - The PDF has complex figures/charts ODL can describe
  - You want ready-to-use markdown without conversion
  - You need formula latex extraction (ODL emits latex field)

Hybrid recommendation:
  - Use SDT for text-heavy papers (majority case) — faster, cleaner, structured
  - Fall back to ODL when SDT detects tables or when layout-preserving translation is needed
  - Cache both results (SDT pack + ODL markdown) for maximum flexibility
`);
