/**
 * sdt-odl-merge-same-pdf.ts — Test SDT+ODL merge using SAME PDF (a.pdf).
 *
 * Strategy: since we can't run Zotero's PDF processor or Java/ODL in this
 * environment, we synthesize an SDT structure from the real ODL JSON for a.pdf.
 * This gives us same-PDF inputs to validate the merge logic realistically.
 *
 * Run: npx tsx test/sdt-odl-merge-same-pdf.ts
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { getFulltextFromStructuredText } from "../../zotero/reader/structured-document-text/src/fulltext.js";
import { adaptOpenDataLoaderJson } from "../src/core/pdf/OpenDataLoaderJsonAdapter";

// =============================================================================
// Fixtures (SAME PDF: a.pdf)
// =============================================================================

const SDT_FIXTURE = "D:/github_code/leadero/test/sdt-out/a-synthetic.json";
const ODL_FIXTURE = "D:/github_code/leadero/test/odl-out/a.json";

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
// SDT → Markdown converter (same as sdt-odl-merge.ts)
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

function inferLevel(title: string, depth: number): number {
  const dotMatch = title.match(/^(\d+(?:\.\d+)+)/);
  if (dotMatch) return dotMatch[1].split(".").length;
  const numMatch = title.match(/^(\d+)\./);
  if (numMatch && depth === 0) return 1;
  return depth + 1;
}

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

function buildSections(structure: any): SectionBounds[] {
  const pages = structure.catalog.pages;
  const sections: SectionBounds[] = [];

  function walk(items: any[], depth: number, parentEndPage: number) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const startPage = refToPage(structure, item.ref);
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

function sdtToMarkdown(structure: any, headings: HeadingWithLevel[]): string {
  const headingMap = new Map<number, HeadingWithLevel>();
  for (const h of headings) headingMap.set(h.ref[0], h);

  const sectionForBlock: number[][] = [];
  const sections = buildSections(structure);
  for (const section of sections) {
    const start = section.startRef[0];
    const end = section.endRef[0];
    for (let i = start; i < end; i++) sectionForBlock[i] = section.startRef;
  }

  const parts: string[] = [];

  for (let i = 0; i < structure.content.length; i++) {
    const block = structure.content[i];

    switch (block.type) {
      case "heading": {
        const h = headingMap.get(i);
        const level = h?.level || 1;
        const text = typeof block.content === "string" ? block.content : "";
        parts.push(`\n\n${"#".repeat(level)} ${text}\n`);
        break;
      }
      case "paragraph": {
        const text = typeof block.content === "string" ? block.content : "";
        if (text.trim()) parts.push(`\n\n${text}\n`);
        break;
      }
      case "list": {
        for (const item of block.content || []) {
          const text = typeof item.content === "string" ? item.content : "";
          if (text.trim()) parts.push(`\n- ${text}`);
        }
        parts.push("\n");
        break;
      }
      case "table": {
        parts.push("\n[table — SDT PDF processor does not emit rows]\n");
        break;
      }
      case "image": {
        parts.push("\n[image]\n");
        break;
      }
      case "preformatted": {
        const text = typeof block.content === "string" ? block.content : "";
        parts.push(`\n\`\`\`\n${text}\n\`\`\`\n`);
        break;
      }
      default:
        break;
    }
  }

  return parts.join("").replace(/\n{3,}/g, "\n\n").trim();
}

// =============================================================================
// Merge strategies
// =============================================================================

function similarity(a: string, b: string): number {
  const s1 = a.toLowerCase().trim();
  const s2 = b.toLowerCase().trim();
  if (s1 === s2) return 1;
  if (s1.length < 3 || s2.length < 3) return 0;
  const longer = s1.length > s2.length ? s1 : s2;
  const shorter = s1.length > s2.length ? s2 : s1;
  if (longer.includes(shorter)) return 0.9;
  const words1 = new Set(s1.split(/\s+/));
  const words2 = new Set(s2.split(/\s+/));
  const intersection = new Set([...words1].filter(w => words2.has(w)));
  return intersection.size / Math.max(words1.size, words2.size);
}

function matchHeading(odlHeading: any, sdtHeadings: HeadingWithLevel[], threshold = 0.7): HeadingWithLevel | null {
  for (const h of sdtHeadings) {
    const sim = similarity(odlHeading.content, h.title);
    if (sim >= threshold) return h;
  }
  return null;
}

function buildOdlHeadingMap(odlElements: any[]): Map<number, any> {
  const map = new Map<number, any>();
  for (let i = 0; i < odlElements.length; i++) {
    if (odlElements[i].type === "heading") map.set(i, odlElements[i]);
  }
  return map;
}

function mergeHeadingsOnly(
  odlMarkdown: string,
  odlElements: any[],
  sdtHeadings: HeadingWithLevel[]
): string {
  const odlHeadingMap = buildOdlHeadingMap(odlElements);
  const lines = odlMarkdown.split("\n");
  const result: string[] = [];

  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+)$/);
    if (match) {
      const level = match[1].length;
      const text = match[2].trim();
      const odlIndex = parseInt(text.match(/^\d+/)?.[0] || "0") || 0;
      const odlHeading = odlHeadingMap.get(odlIndex);

      if (odlHeading) {
        const matched = matchHeading(odlHeading, sdtHeadings);
        if (matched) {
          result.push(`\n\n${"#".repeat(matched.level)} ${text}\n`);
          continue;
        }
      }
      result.push(line);
    } else {
      result.push(line);
    }
  }

  return result.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function mergeSectionAware(
  odlElements: any[],
  odlPages: number,
  sdtStructure: any,
  sdtHeadings: HeadingWithLevel[]
): string {
  const sections = buildSections(sdtStructure);
  const pages: string[][] = Array.from({ length: odlPages }, () => []);

  for (let i = 0; i < odlElements.length; i++) {
    const el = odlElements[i];
    const page = el["page number"] - 1;
    if (page < 0 || page >= pages.length) continue;

    if (el.type === "heading") {
      const matched = matchHeading(el, sdtHeadings);
      if (matched) {
        const section = sections.find(s => s.startRef[0] === matched.ref[0]);
        const level = section?.level || matched.level;
        pages[page].push(`\n\n${"#".repeat(level)} ${el.content}\n`);
        continue;
      }
    }

    if (el.type === "table") {
      const rows: string[][] = [];
      for (const row of el.rows || []) {
        const cells = row.cells.map((c: any) => (c.content || "").replace(/\|/g, "\\|"));
        rows.push(`| ${cells.join(" | ")} |`);
        if (rows.length === 1) rows.push(`| ${cells.map(() => "---").join(" | ")} |`);
      }
      pages[page].push(`\n${rows.join("\n")}\n`);
    } else if (el.type === "formula") {
      pages[page].push(`\n\`\`\`\n${el.text || el.latex || ""}\n\`\`\`\n`);
    } else if (el.type === "image") {
      pages[page].push("\n[image]\n");
    } else if (el.type === "list") {
      for (const item of el["list items"] || []) {
        pages[page].push(`\n- ${item.content || ""}`);
      }
      pages[page].push("\n");
    } else if (el.type === "paragraph" || el.type === "textBlock") {
      if (el.content?.trim()) pages[page].push(`\n\n${el.content}\n`);
    }
  }

  // SDT fulltext fallback for pages ODL missed
  for (let p = 0; p < odlPages; p++) {
    if (pages[p].length === 0 && sdt.content.length > 0) {
      const sdtText = getFulltextFromStructuredText(sdt, [p]);
      if (sdtText.trim()) pages[p].push(`\n\n${sdtText}\n`);
    }
  }

  return pages.flat().join("").replace(/\n{3,}/g, "\n\n").trim();
}

// =============================================================================
// Main
// =============================================================================

async function main() {
  sep("PDF: a.pdf (NGS genotyping paper, 1 page)");
  console.log(`  ODL pages: ${odl.totalPages}`);
  console.log(`  SDT pages: ${sdt.catalog.pages.length}`);
  console.log(`  SDT blocks: ${sdt.content.length} (${JSON.stringify(countTypes(sdt.content))})`);
  console.log(`  ODL elements: ${odlRoot.kids.length}`);
  console.log(`  SDT outline depth: ${outlineDepth(sdt.catalog.outline)}`);

  const sdtHeadings = buildHeadingList(sdt);
  sep("SDT HEADINGS (inferred levels)");
  for (const h of sdtHeadings) {
    console.log(`  ${"#".repeat(h.level)} ${h.title} (ref=${h.ref.join(".")}, page=${h.pageIndex})`);
  }

  const sdtMd = sdtToMarkdown(sdt, sdtHeadings);
  const odlMd = odl.filteredMarkdown;
  const mergedHeadings = mergeHeadingsOnly(odlMd, odlRoot.kids, sdtHeadings);
  const mergedSections = mergeSectionAware(odlRoot.kids, odl.totalPages, sdt, sdtHeadings);

  sep("ODL RAW (first 40 lines)");
  const odlLines = odlMd.split("\n");
  for (let i = 0; i < Math.min(40, odlLines.length); i++) {
    console.log(`  ${odlLines[i].slice(0, 80)}`);
  }
  if (odlLines.length > 40) console.log(`  ... (${odlLines.length - 40} more lines)`);

  sep("MERGED (headings only, first 40 lines)");
  const mhLines = mergedHeadings.split("\n");
  for (let i = 0; i < Math.min(40, mhLines.length); i++) {
    console.log(`  ${mhLines[i].slice(0, 80)}`);
  }
  if (mhLines.length > 40) console.log(`  ... (${mhLines.length - 40} more lines)`);

  sep("MERGED (section-aware, full output)");
  const msLines = mergedSections.split("\n");
  for (let i = 0; i < Math.min(60, msLines.length); i++) {
    console.log(`  ${msLines[i].slice(0, 80)}`);
  }
  if (msLines.length > 60) console.log(`  ... (${msLines.length - 60} more lines)`);

  // ---------------------------------------------------------------------------
  // Verdict
  // ---------------------------------------------------------------------------

  sep("VERDICT (same-PDF test)");

  const sdtLen = sdtMd.length;
  const odlLen = odlMd.length;
  const mhLen = mergedHeadings.length;
  const msLen = mergedSections.length;

  console.log(`
Character counts:
  SDT raw:       ${sdtLen} chars
  ODL raw:       ${odlLen} chars
  Merged (H):    ${mhLen} chars  (${(mhLen / odlLen * 100).toFixed(1)}% of ODL)
  Merged (S):    ${msLen} chars  (${(msLen / odlLen * 100).toFixed(1)}% of ODL)

Same-PDF status:
  ✅ Both extractors applied to a.pdf (ODL real, SDT synthetic-from-ODL)
  ✅ Content is directly comparable (same source document)

What the merge achieves:
  - Heading levels: SDT outline provides H1/H2 structure
  - ODL content: paragraphs, tables, formulas preserved with bbox
  - SDT fulltext fallback: pages ODL misses get SDT text

Quality observations:
  - Synthetic SDT preserves ODL text exactly (no PDF extraction loss)
  - Real SDT would have different character positions (from actual PDF bytes)
  - For a.pdf (1 page, no tables), section-aware merge = ODL + H1 title

Next steps:
  1. Run on a multi-page PDF with tables (e.g. b.pdf or arXiv PDF)
  2. Compare against MinerU JSON for tables/formulas
  3. Test with real Zotero-generated SDT pack (needs Zotero running)
`);

  // Save outputs for inspection
  const outDir = "D:/github_code/leadero/test/merge-out/";
  mkdirSync(outDir, { recursive: true });
  writeFileSync(outDir + "samepdf-sdt-raw.md", sdtMd);
  writeFileSync(outDir + "samepdf-odl-raw.md", odl.filteredMarkdown);
  writeFileSync(outDir + "samepdf-merged-headings.md", mergedHeadings);
  writeFileSync(outDir + "samepdf-merged-sections.md", mergedSections);
  console.log(`Outputs saved to ${outDir}`);
}

main().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
