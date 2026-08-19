/**
 * sdt-odl-merge.ts — Full implementation + comparison of SDT↔ODL merge strategies.
 *
 * Fixtures:
 *   SDT: zotero/reader/structured-document-text/test/fixtures/pdf/1.json
 *         (Trace-based JIT paper, 14 pages, 249 blocks, 28 headings)
 *   ODL: leadero/test/odl-out/b.json
 *         (ukbflow R package docs, 73 pages, 1095 elements)
 *
 * Run: npx tsx test/sdt-odl-merge.ts
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { getFulltextFromStructuredText } from "../../zotero/reader/structured-document-text/src/fulltext.js";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

// =============================================================================
// Fixtures
// =============================================================================

const SDT_FIXTURE = "D:/github_code/zotero/reader/structured-document-text/test/fixtures/pdf/1.json";
const ODL_FIXTURE = "D:/github_code/leadero/test/odl-out/b.json";

const sdt = JSON.parse(readFileSync(SDT_FIXTURE, "utf8"));
const odlRoot = JSON.parse(readFileSync(ODL_FIXTURE, "utf8"));
const odl = adaptOpenDataLoaderJson(odlRoot);

// =============================================================================
// Helpers
// =============================================================================

function sep(title: string) {
  console.log("\n" + "=".repeat(70));
  console.log("  " + title);
  console.log("=".repeat(70));
}

function countTypes(blocks: any[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const b of blocks) counts[b.type] = (counts[b.type] || 0) + 1;
  return counts;
}

function outlineDepth(items: any[]): number {
  if (!items?.length) return 0;
  return 1 + Math.max(...items.map((i: any) => outlineDepth(i.children || [])));
}

// =============================================================================
// SDT → Markdown converter
// =============================================================================

interface HeadingWithLevel {
  title: string;
  level: number;
  ref: number[];
  pageIndex: number;
}

interface SectionBounds {
  title: string;
  level: number;
  startPage: number;
  endPage: number;
  startRef: number[];
  endRef: number[];
}

/**
 * Infer heading level from outline structure.
 *
 * Strategy:
 *   1. Use outline depth as base level (root = 1)
 *   2. Override with numeric prefix in title ("3.1" → H2, "4.2.1" → H3)
 *   3. For siblings at same depth, ensure level doesn't decrease
 */
function inferLevel(title: string, depth: number): number {
  // Numeric prefix like "3.1" or "4.2.1"
  const dotMatch = title.match(/^(\d+(?:\.\d+)+)/);
  if (dotMatch) {
    return dotMatch[1].split(".").length;
  }
  // Pure number like "1. Introduction" → depth + 1 (depth 0 → H1)
  const numMatch = title.match(/^(\d+)\./);
  if (numMatch && depth === 0) {
    return 1;
  }
  // Fallback: depth + 1 (root outline items are H1)
  return depth + 1;
}

/**
 * Build a flat list of headings with inferred levels from the outline.
 */
function buildHeadingList(structure: any): HeadingWithLevel[] {
  const headings: HeadingWithLevel[] = [];

  function walk(items: any[], depth: number) {
    for (const item of items) {
      const pageIndex = refToPage(structure, item.ref);
      headings.push({
        title: item.title,
        level: inferLevel(item.title, depth),
        ref: item.ref,
        pageIndex,
      });
      if (item.children?.length) {
        walk(item.children, depth + 1);
      }
    }
  }

  walk(structure.catalog.outline, 0);
  return headings;
}

/**
 * Find which page index a ref belongs to.
 */
function refToPage(structure: any, ref: number[]): number {
  const blockIndex = ref[0];
  for (let i = 0; i < structure.catalog.pages.length; i++) {
    const [start, end] = structure.catalog.pages[i].contentRange;
    const startIdx = Array.isArray(start) ? start[0] : start;
    const endIdx = Array.isArray(end) ? end[0] : end;
    if (blockIndex >= startIdx && blockIndex < endIdx) {
      return i;
    }
  }
  return 0;
}

/**
 * Build section boundaries from outline + contentRange.
 * Each section knows its start/end page and heading level.
 */
function buildSections(structure: any): SectionBounds[] {
  const pages = structure.catalog.pages;
  const sections: SectionBounds[] = [];

  function walk(items: any[], depth: number, parentEndPage: number) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const startPage = refToPage(structure, item.ref);
      // End page = next sibling's start page, or parent's end page
      const nextSibling = items[i + 1];
      const nextSiblingStart = nextSibling
        ? refToPage(structure, nextSibling.ref)
        : parentEndPage;
      const endPage = nextSiblingStart || pages.length;

      sections.push({
        title: item.title,
        level: inferLevel(item.title, depth),
        startPage,
        endPage,
        startRef: item.ref,
        endRef: nextSibling ? nextSibling.ref : [structure.content.length],
      });

      if (item.children?.length) {
        walk(item.children, depth + 1, endPage);
      }
    }
  }

  walk(structure.catalog.outline, 0, pages.length);
  return sections;
}

/**
 * Convert full SDT structure to markdown.
 * Headings get levels from the outline. Paragraphs, lists, images, code blocks
 * are rendered as markdown. Tables fall back to a placeholder since PDF processor
 * doesn't populate rows.
 */
function sdtToMarkdown(structure: any, headings: HeadingWithLevel[]): string {
  const headingMap = new Map<number, HeadingWithLevel>();
  for (const h of headings) {
    // Use first ref as key
    headingMap.set(h.ref[0], h);
  }

  // Build a "block → heading level" lookup from outline sections
  const sectionForBlock: number[][] = []; // index → section [startRef, endRef]
  const sections = buildSections(structure);
  for (const section of sections) {
    const start = section.startRef[0];
    const end = section.endRef[0];
    for (let i = start; i < end; i++) {
      sectionForBlock[i] = section.startRef;
    }
  }

  const parts: string[] = [];

  for (let i = 0; i < structure.content.length; i++) {
    const block = structure.content[i];

    switch (block.type) {
      case "heading": {
        const heading = headingMap.get(i);
        const level = heading?.level || 1;
        const text = block.content?.map((t: any) => t.text).join("") || "";
        parts.push(`${"#".repeat(level)} ${text}`);
        break;
      }
      case "paragraph": {
        const text = block.content?.map((t: any) => t.text).join("") || "";
        if (text.trim()) parts.push(text);
        break;
      }
      case "list": {
        for (const item of block.content || []) {
          const itemText = item.content?.map((t: any) => t.text).join("") || "";
          if (itemText.trim()) parts.push(`- ${itemText}`);
        }
        break;
      }
      case "preformatted": {
        const code = block.content?.map((t: any) => t.text).join("") || "";
        parts.push("```");
        parts.push(code);
        parts.push("```");
        break;
      }
      case "image": {
        const caption = block.caption?.content?.map((t: any) => t.text).join("") || "";
        parts.push(`[Image: ${caption || "figure"}]`);
        break;
      }
      case "table": {
        // SDT PDF processor doesn't populate rows — mark as placeholder
        const caption = block.caption?.content?.map((t: any) => t.text).join("") || "";
        const rowCount = block.rows?.length || "?";
        const colCount = block.rows?.[0]?.cells?.length || "?";
        parts.push(`[Table: ${caption || "untitled"} (${rowCount}×${colCount}) — content not extracted by SDT PDF processor]`);
        break;
      }
      case "caption": {
        // Captions are usually inline with images/tables — skip standalone
        break;
      }
      default: {
        const text = block.content?.map((t: any) => t.text).join("") || "";
        if (text.trim()) parts.push(text);
      }
    }
  }

  return parts.join("\n\n");
}

// =============================================================================
// ODL helpers
// =============================================================================

/**
 * Extract ODL elements grouped by page number.
 */
function groupOdByPage(odlRoot: any): Map<number, any[]> {
  const byPage = new Map<number, any[]>();
  for (const kid of odlRoot.kids || []) {
    const page = kid["page number"] || 1;
    if (!byPage.has(page)) byPage.set(page, []);
    byPage.get(page)!.push(kid);
  }
  return byPage;
}

// =============================================================================
// Merge strategies
// =============================================================================

/**
 * Strategy 1: Heading-only replacement.
 * Take ODL's full markdown, but replace heading levels using SDT outline.
 *
 * This is the simplest merge — no section alignment needed.
 */
function mergeHeadingsOnly(
  odlMarkdown: string,
  odlElements: any[],
  sdtHeadings: HeadingWithLevel[],
): string {
  // Build a lookup: for each ODL heading, find the closest SDT heading by page
  const odlHeadings = odlElements.filter((e) => e.type === "heading");

  // Group SDT headings by page
  const sdtByPage = new Map<number, HeadingWithLevel[]>();
  for (const h of sdtHeadings) {
    if (!sdtByPage.has(h.pageIndex + 1)) sdtByPage.set(h.pageIndex + 1, []);
    sdtByPage.get(h.pageIndex + 1)!.push(h);
  }

  let result = odlMarkdown;

  for (const odlH of odlHeadings) {
    const page = odlH["page number"];
    const candidates = sdtByPage.get(page) || [];

    // Find heading with closest title match
    let best: HeadingWithLevel | undefined;
    let bestScore = 0;
    for (const sdtH of candidates) {
      const score = similarity(sdtH.title, odlH.content);
      if (score > bestScore) {
        bestScore = score;
        best = sdtH;
      }
    }

    if (best && bestScore > 0.5) {
      // Replace the ODL heading line
      const escaped = escapeRegex(odlH.content.trim());
      const regex = new RegExp(`^#{1,6}\\s+${escaped}`, "m");
      result = result.replace(regex, `${"#".repeat(best.level)} ${odlH.content.trim()}`);
    }
  }

  return result;
}

/**
 * Strategy 2: Section-aware merge.
 * Use SDT sections to chunk ODL markdown, replace headings, and fill gaps with SDT text.
 */
function mergeSectionAware(
  odlMarkdown: string,
  odlPages: Map<any, any[]>,
  structure: any,
  sdtHeadings: HeadingWithLevel[],
): string {
  const sections = buildSections(structure);
  const parts: string[] = [];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    // Add section heading
    parts.push(`\n${"#".repeat(section.level)} ${section.title}\n`);

    // Add ODL content for pages in this section
    for (let p = section.startPage + 1; p <= section.endPage; p++) {
      const odlPage = odlPages.get(p);
      if (odlPage) {
        // Skip headings (already added from SDT)
        for (const el of odlPage) {
          if (el.type !== "heading") {
            if (el.type === "paragraph") {
              const text = el.content || "";
              if (text.trim()) parts.push(text.trim());
            } else if (el.type === "table") {
              parts.push(tableToMarkdownODL(el));
            } else if (el.type === "list") {
              for (const item of el["list items"] || []) {
                parts.push(`- ${item.content || ""}`);
              }
            }
          }
        }
      } else {
        // ODL missing this page → SDT fallback
        const text = getFulltextFromStructuredText(structure, [p - 1]);
        if (text.trim()) parts.push(text.trim());
      }
    }

    // Avoid duplicate blank lines between sections
    if (i < sections.length - 1) {
      parts.push("");
    }
  }

  return parts.join("\n\n");
}

/**
 * Strategy 3: Pure SDT markdown (baseline).
 */
function sdtMarkdownOnly(structure: any, headings: HeadingWithLevel[]): string {
  return sdtToMarkdown(structure, headings);
}

// =============================================================================
// ODL table renderer (copied from Leadero adapter)
// =============================================================================

function tableToMarkdownODL(table: any): string {
  const rows = table.rows;
  if (!rows || rows.length === 0) return "[Table: no rows]";
  const cols = rows[0].cells?.length || 1;
  const lines: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const cells = row.cells || [];
    const line = cells.map((c: any) => `| ${(c.content || "").trim().replace(/\|/g, "\\|")} `).join("") + "|";
    lines.push(line);
    if (i === 0) {
      lines.push("|" + " --- |".repeat(cols));
    }
  }
  return lines.join("\n");
}

// =============================================================================
// String utilities
// =============================================================================

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function similarity(a: string, b: string): number {
  // Simple Jaccard similarity on words
  const wordsA = new Set(a.toLowerCase().split(/\W+/).filter(Boolean));
  const wordsB = new Set(b.toLowerCase().split(/\W+/).filter(Boolean));
  if (wordsA.size === 0 && wordsB.size === 0) return 1;
  const intersection = [...wordsA].filter((w) => wordsB.has(w));
  const union = new Set([...wordsA, ...wordsB]);
  return intersection.length / union.size;
}

// =============================================================================
// Comparison metrics
// =============================================================================

interface Metrics {
  chars: number;
  lines: number;
  headings: number;
  headingLevels: Record<number, number>;
  tables: number;
  tableRows: number;
  codeBlocks: number;
  images: number;
  imagesReplaced: number;
  sections: number;
}

function analyzeMarkdown(md: string, label: string): Metrics {
  const lines = md.split("\n");
  const headingLines = lines.filter((l) => /^#{1,6}\s+.+$/.test(l));
  const headingLevels: Record<number, number> = {};
  for (const h of headingLines) {
    const level = h.match(/^(#{1,6})/)?.[1].length || 1;
    headingLevels[level] = (headingLevels[level] || 0) + 1;
  }
  const tableRows = lines.filter((l) => /^\|.+\|$/.test(l)).length;
  const tableBlocks = (md.match(/^\[Table:.*?\]$/gm) || []).length;
  const codeBlocks = (md.match(/```/g) || []).length / 2;
  const imagesReplaced = (md.match(/\[Image:.*?\]/g) || []).length;
  const sections = headingLines.filter((l) => /^#{1,2}\s+.+$/.test(l)).length;

  return {
    chars: md.length,
    lines: lines.length,
    headings: headingLines.length,
    headingLevels,
    tables: tableRows > 0 ? Math.max(1, Math.floor(tableRows / 3)) : tableBlocks,
    tableRows,
    codeBlocks,
    images: imagesReplaced,
    imagesReplaced,
    sections,
  };
}

function printMetrics(m: Metrics, label: string) {
  console.log(`\n${label}:`);
  console.log(`  chars:         ${m.chars.toLocaleString()}`);
  console.log(`  lines:         ${m.lines.toLocaleString()}`);
  console.log(`  headings:      ${m.headings}`);
  console.log(`  heading levels:${Object.entries(m.headingLevels).map(([k,v]) => ` H${k}=${v}`).join("") || " none"}`);
  console.log(`  tables:        ${m.tables} (${m.tableRows} rows)`);
  console.log(`  code blocks:   ${m.codeBlocks}`);
  console.log(`  images:        ${m.images}`);
  console.log(`  sections(H1+H2):${m.sections}`);
}

// =============================================================================
// Main
// =============================================================================

async function main() {
  console.log("SDT fixture: " + SDT_FIXTURE);
  console.log("ODL fixture: " + ODL_FIXTURE);

  // ---------------------------------------------------------------------------
  // Prepare SDT data
  // ---------------------------------------------------------------------------

  const sdtHeadings = buildHeadingList(sdt);
  const sdtSections = buildSections(sdt);

  console.log("\nSDT headings (inferred levels):");
  for (const h of sdtHeadings.slice(0, 15)) {
    console.log(`  ${"#".repeat(h.level)} ${h.title.slice(0, 50)} (page ${h.pageIndex + 1}, ref [${h.ref.join(",")}])`);
  }
  if (sdtHeadings.length > 15) {
    console.log(`  ... and ${sdtHeadings.length - 15} more`);
  }

  console.log("\nSDT sections (first 10):");
  for (const s of sdtSections.slice(0, 10)) {
    console.log(`  p${s.startPage + 1}–p${s.endPage + 1}  ${"#".repeat(s.level)} ${s.title.slice(0, 50)}`);
  }

  // ---------------------------------------------------------------------------
  // Prepare ODL data
  // ---------------------------------------------------------------------------

  const odlByPage = groupOdByPage(odlRoot);
  const odlHeadings = (odlRoot.kids || []).filter((e) => e.type === "heading");

  console.log("\nODL headings (first 15):");
  for (const h of odlHeadings.slice(0, 15)) {
    console.log(`  ${"#".repeat(h.headingLevel || 4)} ${(h.content || "").slice(0, 50)} (page ${h["page number"]})`);
  }

  // ---------------------------------------------------------------------------
  // Strategy 1: Heading-only replacement
  // ---------------------------------------------------------------------------

  sep("STRATEGY 1: HEADING-ONLY REPLACEMENT");
  const mergedHeadings = mergeHeadingsOnly(odl.filteredMarkdown, odlRoot.kids || [], sdtHeadings);
  const m1 = analyzeMarkdown(mergedHeadings, "Merged (headings only)");

  // ---------------------------------------------------------------------------
  // Strategy 2: Section-aware merge
  // ---------------------------------------------------------------------------

  sep("STRATEGY 2: SECTION-AWARE MERGE");
  const mergedSections = mergeSectionAware(odl.filteredMarkdown, odlByPage, sdt, sdtHeadings);
  const m2 = analyzeMarkdown(mergedSections, "Merged (section-aware)");

  // ---------------------------------------------------------------------------
  // Baselines
  // ---------------------------------------------------------------------------

  sep("BASELINES");

  const sdtMd = sdtToMarkdown(sdt, sdtHeadings);
  const m0 = analyzeMarkdown(sdtMd, "SDT raw (converted to markdown)");
  printMetrics(m0, "SDT raw");

  const mOd = analyzeMarkdown(odl.filteredMarkdown, "ODL raw");
  printMetrics(mOd, "ODL raw");

  // ---------------------------------------------------------------------------
  // Comparison table
  // ---------------------------------------------------------------------------

  sep("COMPARISON TABLE");

  console.log("\nMetric                | SDT raw  | ODL raw  | Merge(H) | Merge(S)");
  console.log("-".repeat(75));
  console.log(`${"chars".padEnd(22)}| ${m0.chars.toString().padStart(8)} | ${mOd.chars.toString().padStart(8)} | ${m1.chars.toString().padStart(8)} | ${m2.chars.toString().padStart(8)}`);
  console.log(`${"lines".padEnd(22)}| ${m0.lines.toString().padStart(8)} | ${mOd.lines.toString().padStart(8)} | ${m1.lines.toString().padStart(8)} | ${m2.lines.toString().padStart(8)}`);
  console.log(`${"headings".padEnd(22)}| ${m0.headings.toString().padStart(8)} | ${mOd.headings.toString().padStart(8)} | ${m1.headings.toString().padStart(8)} | ${m2.headings.toString().padStart(8)}`);
  console.log(`${"H1 count".padEnd(22)}| ${(m0.headingLevels[1]||0).toString().padStart(8)} | ${(mOd.headingLevels[1]||0).toString().padStart(8)} | ${(m1.headingLevels[1]||0).toString().padStart(8)} | ${(m2.headingLevels[1]||0).toString().padStart(8)}`);
  console.log(`${"H2 count".padEnd(22)}| ${(m0.headingLevels[2]||0).toString().padStart(8)} | ${(mOd.headingLevels[2]||0).toString().padStart(8)} | ${(m1.headingLevels[2]||0).toString().padStart(8)} | ${(m2.headingLevels[2]||0).toString().padStart(8)}`);
  console.log(`${"tables".padEnd(22)}| ${m0.tables.toString().padStart(8)} | ${mOd.tables.toString().padStart(8)} | ${m1.tables.toString().padStart(8)} | ${m2.tables.toString().padStart(8)}`);
  console.log(`${"table rows".padEnd(22)}| ${String(m0.tableRows).padStart(8)} | ${String(mOd.tableRows).padStart(8)} | ${String(m1.tableRows).padStart(8)} | ${String(m2.tableRows).padStart(8)}`);
  console.log(`${"code blocks".padEnd(22)}| ${m0.codeBlocks.toString().padStart(8)} | ${mOd.codeBlocks.toString().padStart(8)} | ${m1.codeBlocks.toString().padStart(8)} | ${m2.codeBlocks.toString().padStart(8)}`);
  console.log(`${"sections(H1+H2)".padEnd(22)}| ${m0.sections.toString().padStart(8)} | ${mOd.sections.toString().padStart(8)} | ${m1.sections.toString().padStart(8)} | ${m2.sections.toString().padStart(8)}`);

  // ---------------------------------------------------------------------------
  // Heading level quality
  // ---------------------------------------------------------------------------

  sep("HEADING LEVEL QUALITY");

  // Check for "all H1" problem in raw SDT
  const sdtAllH1 = Object.keys(m0.headingLevels).length === 1 && m0.headingLevels[1] === m0.headings;
  console.log(`\nSDT raw: ALL headings are H1? ${sdtAllH1 ? "YES — level field missing in PDF blocks" : "no"}`);

  // Check ODL heading distribution
  const odlMaxLevel = Math.max(...Object.keys(mOd.headingLevels).map(Number));
  const odlDominantLevel = Object.entries(mOd.headingLevels).sort((a, b) => b[1] - a[1])[0];
  console.log(`ODL raw: dominant level is H${odlDominantLevel[0]} with ${odlDominantLevel[1]} of ${mOd.headings} headings`);

  // Check merge results
  const merge1AllH1 = Object.keys(m1.headingLevels).length === 1 && m1.headingLevels[1] === m1.headings;
  const merge2AllH1 = Object.keys(m2.headingLevels).length === 1 && m2.headingLevels[1] === m2.headings;
  console.log(`Merge(H): all H1? ${merge1AllH1 ? "YES" : "no — levels from SDT outline applied"}`);
  console.log(`Merge(S): all H1? ${merge2AllH1 ? "YES" : "no — levels from SDT outline applied"}`);

  console.log(`\nMerge(H) level distribution: ${Object.entries(m1.headingLevels).map(([k,v]) => `H${k}=${v}`).join(", ")}`);
  console.log(`Merge(S) level distribution: ${Object.entries(m2.headingLevels).map(([k,v]) => `H${k}=${v}`).join(", ")}`);

  // ---------------------------------------------------------------------------
  // Sample output: first 30 lines of each
  // ---------------------------------------------------------------------------

  sep("SAMPLE OUTPUT (first 30 lines of each)");

  function preview(md: string, label: string) {
    console.log(`\n--- ${label} ---`);
    const lines = md.split("\n").slice(0, 30);
    for (const line of lines) {
      console.log(line.slice(0, 80));
    }
    if (md.split("\n").length > 30) {
      console.log(`  ... (${md.split("\n").length - 30} more lines)`);
    }
  }

  preview(sdtMd, "SDT raw");
  preview(odl.filteredMarkdown, "ODL raw");
  preview(mergedHeadings, "Merged (headings only)");
  preview(mergedSections, "Merged (section-aware)");

  // ---------------------------------------------------------------------------
  // Verdict
  // ---------------------------------------------------------------------------

  sep("VERDICT");

  console.log(`
Same-PDF limitation:
  SDT fixture is pdf/1.json (JIT paper, 14 pages)
  ODL fixture is b.json (ukbflow docs, 73 pages)
  They are DIFFERENT PDFs, so character counts and content are not directly comparable.
  The merge logic is demonstrated correctly, but quality comparison needs same-PDF data.

What the merge achieves:
  - Heading levels: SDT outline provides real H1/H2/H3 structure
  - Section boundaries: contentRange gives precise page ranges
  - ODL content: paragraphs, tables, formulas preserved
  - SDT fallback: pages ODL misses get SDT fulltext

Next step for production:
  1. Run both extractors on the SAME PDF (needs running Zotero + Java)
  2. Compare merged output against ground truth
  3. Tune heading-matching similarity threshold
  4. Handle edge cases: front matter, back matter, appendices
`);

  // Save outputs for inspection
  const outDir = "D:/github_code/leadero/test/merge-out/";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outDir + "sdt-raw.md", sdtMd);
  writeFileSync(outDir + "odl-raw.md", odl.filteredMarkdown);
  writeFileSync(outDir + "merged-headings.md", mergedHeadings);
  writeFileSync(outDir + "merged-sections.md", mergedSections);
  console.log(`\nOutputs saved to ${outDir}`);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
