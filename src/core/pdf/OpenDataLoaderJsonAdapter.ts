/**
 * OpenDataLoaderJsonAdapter — Map OpenDataLoader JSON output to Leadero PdfIR.
 *
 * OpenDataLoader's `--format json` emits a schema described by `schema.json`:
 *   - top-level: file name, number of pages, author, title, creation date,
 *     modification date, kids[]
 *   - kids[] elements: heading, paragraph, table, image, list, caption,
 *     headerFooter, textBlock
 *   - each element carries: type, id, page number, bounding box [left,bottom,right,top],
 *     plus type-specific fields (font/fontSize/textColor/content for text,
 *     rows/cells for tables, etc.)
 *
 * This adapter converts that shape into Leadero's PdfIR types so the existing
 * PdfAnalyzerPipeline / tool handlers can consume OpenDataLoader as a drop-in
 * replacement for the pdf.js-based analysis path.
 */

import type {
  PdfDocumentAnalysis,
  PdfPageAnalysis,
  PdfTextBlock,
  PdfTable,
  PdfTableRow,
  PdfTableCell,
  PdfFormula,
  PdfChartArea,
  ChartType,
  RepeatedElement,
  RepeatedRegionType,
  BBox,
  LayoutRegion,
  LayoutRole,
  PdfCitation,
} from "./PdfIR";

import { parseItemPdfToJson } from "../tool/builtin/atomic/opendataloader-pdf-parser";

// ---------------------------------------------------------------------------
// OpenDataLoader JSON shapes (minimal view of schema.json we care about)
// ---------------------------------------------------------------------------

interface ODLBaseElement {
  type: string;
  id: number;
  pageNumber: number;
  boundingBox: [number, number, number, number]; // [left, bottom, right, top]
}

interface ODLTextProperties {
  font: string;
  fontSize: number;
  textColor: string;
  content: string;
  hiddenText?: boolean;
}

interface ODLHeading extends ODLBaseElement, ODLTextProperties {
  type: "heading";
  headingLevel: number;
  level?: string; // Doctitle / H1 / H2 ...
}

interface ODLParagraph extends ODLBaseElement, ODLTextProperties {
  type: "paragraph";
}

interface ODLTableCell extends ODLBaseElement {
  type: "table cell";
  rowNumber: number;
  columnNumber: number;
  rowSpan: number;
  columnSpan: number;
  kids: ODLContentElement[];
}

interface ODLTableRow {
  type: "table row";
  rowNumber: number;
  cells: ODLTableCell[];
}

interface ODLTable extends ODLBaseElement {
  type: "table";
  numberOfRows: number;
  numberOfColumns: number;
  previousTableId?: number;
  nextTableId?: number;
  rows: ODLTableRow[];
}

interface ODLImage extends ODLBaseElement {
  type: "image";
  source?: string;
  data?: string; // base64 data URI when image-output=embedded
  format?: "png" | "jpeg";
}

interface ODLFormula extends ODLBaseElement {
  type: "formula";
  latex?: string;
  text?: string;
  isDisplay?: boolean;
}

interface ODLCitation extends ODLBaseElement, ODLTextProperties {
  type: "citation";
  doi?: string;
  url?: string;
}

interface ODLChart extends ODLBaseElement {
  type: "chart";
  source?: string;
  data?: string;
  format?: "png" | "jpeg";
  chartType?: "bar" | "line" | "pie" | "scatter" | "unknown";
}

interface ODLHeaderFooter extends ODLBaseElement {
  type: "header" | "footer";
  kids: ODLContentElement[];
}

interface ODLCaption extends ODLBaseElement, ODLTextProperties {
  type: "caption";
  linkedContentId?: number;
}

interface ODLTextBlock extends ODLBaseElement {
  type: "textBlock";
  kids: ODLContentElement[];
}

interface ODLList extends ODLBaseElement {
  type: "list";
  numberingStyle: string;
  numberOfListItems: number;
  listItems: ODLListItem[];
}

interface ODLListItem extends ODLBaseElement, ODLTextProperties {
  type: "list item";
  kids: ODLContentElement[];
}

type ODLContentElement =
  | ODLHeading
  | ODLParagraph
  | ODLTable
  | ODLImage
  | ODLFormula
  | ODLCitation
  | ODLChart
  | ODLHeaderFooter
  | ODLCaption
  | ODLTextBlock
  | ODLList
  | ODLListItem
  | ODLTableCell;

interface ODLDocumentRoot {
  "file name": string;
  "number of pages": number;
  author: string | null;
  title: string | null;
  "creation date": string | null;
  "modification date": string | null;
  kids: ODLContentElement[];
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

/**
 * OpenDataLoader JSON uses snake_case keys with spaces (e.g. "page number",
 * "bounding box", "font size"). Normalize them to the camelCase names used
 * by the TypeScript interfaces so the rest of the adapter can rely on typed
 * property access.
 */
const KEY_NORMALIZATION_MAP: Record<string, string> = {
  "page number": "pageNumber",
  "bounding box": "boundingBox",
  "font size": "fontSize",
  "text color": "textColor",
  "heading level": "headingLevel",
  "row number": "rowNumber",
  "column number": "columnNumber",
  "row span": "rowSpan",
  "column span": "columnSpan",
};

function normalizeOdlElement(el: any): void {
  if (!el || typeof el !== "object") return;
  for (const [from, to] of Object.entries(KEY_NORMALIZATION_MAP)) {
    if (from in el) {
      el[to] = el[from];
    }
  }
  if (Array.isArray(el.kids)) {
    for (const kid of el.kids) {
      normalizeOdlElement(kid);
    }
  }
  if (Array.isArray(el.rows)) {
    for (const row of el.rows) {
      if (Array.isArray(row.cells)) {
        for (const cell of row.cells) {
          normalizeOdlElement(cell);
        }
      }
    }
  }
}

function toBBox(box: [number, number, number, number]): BBox {
  const [left, bottom, right, top] = box;
  return {
    x: left,
    y: bottom,
    width: right - left,
    height: top - bottom,
  };
}

function textPropsToBlock(
  el: ODLHeading | ODLParagraph | ODLListItem,
  _role: LayoutRole,
): PdfTextBlock {
  return {
    text: el.content,
    bbox: toBBox(el.boundingBox),
    fontSize: el.fontSize,
    fontName: el.font,
    hasEOL: false,
  };
}

function isHeading(el: ODLContentElement): el is ODLHeading {
  return el.type === "heading";
}

function isParagraph(el: ODLContentElement): el is ODLParagraph {
  return el.type === "paragraph";
}

function isTable(el: ODLContentElement): el is ODLTable {
  return el.type === "table";
}

function isImage(el: ODLContentElement): el is ODLImage {
  return el.type === "image";
}

function isHeaderFooter(el: ODLContentElement): el is ODLHeaderFooter {
  return el.type === "header" || el.type === "footer";
}

function isCaption(el: ODLContentElement): el is ODLCaption {
  return el.type === "caption";
}

function isTextBlock(el: ODLContentElement): el is ODLTextBlock {
  return el.type === "textBlock";
}

function isListItem(el: ODLContentElement): el is ODLListItem {
  return el.type === "list item";
}

function isFormula(el: ODLContentElement): el is ODLFormula {
  return el.type === "formula";
}

function isCitation(el: ODLContentElement): el is ODLCitation {
  return el.type === "citation";
}

function isChart(el: ODLContentElement): el is ODLChart {
  return el.type === "chart";
}

// ---------------------------------------------------------------------------
// Public adapter
// ---------------------------------------------------------------------------

/**
 * Convert an OpenDataLoader JSON document root into Leadero's PdfDocumentAnalysis.
 *
 * The conversion is intentionally lossy where OpenDataLoader does not provide
 * the same signal as the pdf.js pipeline:
 *   - formulas: only kept if the JSON explicitly contains `type === "formula"`
 *     (via hybrid/backend enrichment); otherwise formula arrays are empty
 *   - chartAreas: images are mapped to generic `unknown` chart areas; OpenDataLoader
 *     does not classify bar/line/pie/scatter
 *   - columns: not explicitly emitted by OpenDataLoader; left null
 *   - citations: not emitted; left empty
 */
export function adaptOpenDataLoaderJson(
  root: ODLDocumentRoot,
): PdfDocumentAnalysis {
  const totalPages = root["number of pages"];
  const pages: PdfPageAnalysis[] = [];

  // Normalize snake_case / spaced keys from raw JSON into the camelCase names
  // expected by the TypeScript interfaces and the code below.
  for (const kid of root.kids) {
    normalizeOdlElement(kid);
  }

  // Group kids by page number, preserving original order within each page.
  // OpenDataLoader already sorts by reading order when --reading-order=xycut.
  const byPage = new Map<number, ODLContentElement[]>();
  for (const kid of root.kids) {
    const arr = byPage.get(kid.pageNumber) || [];
    arr.push(kid);
    byPage.set(kid.pageNumber, arr);
  }

  const allTables: PdfTable[] = [];
  const allFormulas: PdfFormula[] = [];
  const allChartAreas: PdfChartArea[] = [];
  const allCitations: PdfCitation[] = [];

  // We'll collect filtered markdown and text across all pages.
  const filteredTextParts: string[] = [];
  const filteredMarkdownParts: string[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    const kids = byPage.get(pageNum) || [];
    const textBlocks: PdfTextBlock[] = [];
    const tables: PdfTable[] = [];
    const formulas: PdfFormula[] = [];
    const chartAreas: PdfChartArea[] = [];
    const repeatedElements: RepeatedElement[] = [];
    const regions: LayoutRegion[] = [];

    let pageWidth = 0;
    let pageHeight = 0;

    for (const kid of kids) {
      // Track page dimensions from any bbox.
      const [, , right, top] = kid.boundingBox;
      pageWidth = Math.max(pageWidth, right);
      pageHeight = Math.max(pageHeight, top);

      if (isHeading(kid)) {
        const block = textPropsToBlock(kid, "heading");
        textBlocks.push(block);
        filteredTextParts.push(kid.content);
        filteredMarkdownParts.push(
          `${"#".repeat(kid.headingLevel)} ${kid.content}`,
        );
        regions.push({
          role: "heading",
          bbox: block.bbox,
          pageNumber: kid.pageNumber,
          confidence: 1,
          content: [block],
        });
      } else if (isParagraph(kid)) {
        const block = textPropsToBlock(kid, "body");
        textBlocks.push(block);
        filteredTextParts.push(kid.content);
        filteredMarkdownParts.push(kid.content);
        regions.push({
          role: "body",
          bbox: block.bbox,
          pageNumber: kid.pageNumber,
          confidence: 1,
          content: [block],
        });
      } else if (isTable(kid)) {
        const table = adaptTable(kid);
        tables.push(table);
        allTables.push(table);
        filteredMarkdownParts.push(tableToMarkdown(table));
      } else if (isChart(kid)) {
        // ODL explicitly emits chart type with optional chartType field.
        const bbox = toBBox(kid.boundingBox);
        const detectedType: ChartType =
          kid.chartType === "bar"
            ? "bar-chart"
            : kid.chartType === "line"
              ? "line-chart"
              : kid.chartType === "pie"
                ? "pie-chart"
                : kid.chartType === "scatter"
                  ? "scatter"
                  : "unknown";
        chartAreas.push({
          pageNumber: kid.pageNumber,
          bbox,
          detectedType,
          hasAxes: ["bar-chart", "line-chart", "scatter"].includes(detectedType),
          hasLegend: ["pie-chart", "bar-chart", "line-chart"].includes(detectedType),
          confidence: 0.8,
        });
        allChartAreas.push(chartAreas[chartAreas.length - 1]);
      } else if (isImage(kid)) {
        const bbox = toBBox(kid.boundingBox);
        const chartArea: PdfChartArea = {
          pageNumber: kid.pageNumber,
          bbox,
          detectedType: "unknown",
          hasAxes: false,
          hasLegend: false,
          confidence: 0.6,
        };
        if (kid.data) {
          chartArea.imageDataUri = kid.data;
        }
        chartAreas.push(chartArea);
        allChartAreas.push(chartArea);
      } else if (isFormula(kid)) {
        const bbox = toBBox(kid.boundingBox);
        const formula: PdfFormula = {
          pageNumber: kid.pageNumber,
          bbox,
          textRepresentation: kid.latex || kid.text || "",
          isDisplay: kid.isDisplay ?? true,
          confidence: 0.9,
        };
        formulas.push(formula);
        allFormulas.push(formula);
      } else if (isCitation(kid)) {
        const bbox = toBBox(kid.boundingBox);
        const citation: PdfCitation = {
          text: kid.content,
          pageNumber: kid.pageNumber,
          bbox,
          style: "unknown",
          ...(kid.doi ? { doi: kid.doi } : {}),
          ...(kid.url ? { url: kid.url } : {}),
        };
        allCitations.push(citation);
        // Also emit as text block so downstream text consumers see it.
        textBlocks.push({
          text: kid.content,
          bbox,
          fontSize: kid.fontSize || 10,
          fontName: kid.font || "",
          hasEOL: false,
        });
      } else if (isHeaderFooter(kid)) {
        const regionType: RepeatedRegionType =
          kid.type === "header" ? "header" : "footer";
        const text = kid.kids
          .map((c) => ("content" in c ? c.content : ""))
          .join(" ")
          .trim();
        repeatedElements.push({
          text,
          region: regionType,
          pageNumber: kid.pageNumber,
          bbox: toBBox(kid.boundingBox),
          occurrences: 1,
        });
        // Also emit as text block for completeness.
        if (text) {
          textBlocks.push({
            text,
            bbox: toBBox(kid.boundingBox),
            fontSize: 0,
            fontName: "",
            hasEOL: false,
          });
        }
      } else if (isCaption(kid)) {
        const block: PdfTextBlock = {
          text: kid.content,
          bbox: toBBox(kid.boundingBox),
          fontSize: kid.fontSize,
          fontName: kid.font,
          hasEOL: false,
        };
        textBlocks.push(block);
        regions.push({
          role: "caption",
          bbox: block.bbox,
          pageNumber: kid.pageNumber,
          confidence: 1,
          content: [block],
        });
      } else if (isTextBlock(kid)) {
        // Recursively flatten textBlock kids into this page's structures.
        // textBlock is a grouping node; its children are the real content.
        flattenTextBlock(kid, pageNum, textBlocks, regions, tables, formulas);
      } else if (isListItem(kid)) {
        const block = textPropsToBlock(kid, "body");
        textBlocks.push(block);
        filteredTextParts.push(kid.content);
        filteredMarkdownParts.push(`- ${kid.content}`);
        regions.push({
          role: "body",
          bbox: block.bbox,
          pageNumber: kid.pageNumber,
          confidence: 1,
          content: [block],
        });
      }
    }

    pages.push({
      pageNumber: pageNum,
      width: pageWidth || 612,
      height: pageHeight || 792,
      textBlocks,
      regions,
      tables,
      columns: null, // OpenDataLoader does not emit explicit column layout
      chartAreas,
      formulas,
      repeatedElements,
      citations: [],
      isScanned: false,
    });
  }

  return {
    source: "tier2-opendataloader-pdf",
    totalPages,
    pages,
    allTables,
    allFormulas,
    allChartAreas,
    allCitations,
    filteredText: filteredTextParts.join("\n\n"),
    filteredMarkdown: filteredMarkdownParts.join("\n\n"),
    confidence: 0.9,
    hasRawItems: false,
    processingMs: 0,
  };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function adaptTable(odl: ODLTable): PdfTable {
  const rows: PdfTableRow[] = [];
  for (const row of odl.rows) {
    const cells: PdfTableCell[] = row.cells.map((cell) => ({
      text: cell.kids
        .map((k) => ("content" in k ? k.content : ""))
        .join(" ")
        .trim(),
      colspan: cell.columnSpan,
      rowspan: cell.rowSpan,
      bbox: toBBox(cell.boundingBox),
    }));
    rows.push({ cells });
  }
  return {
    pageNumber: odl.pageNumber,
    bbox: toBBox(odl.boundingBox),
    rows,
    caption: undefined,
    confidence: 1,
  };
}

function tableToMarkdown(table: PdfTable): string {
  if (table.rows.length === 0) return "";
  const cols = table.rows[0].cells.length;
  const lines: string[] = [];
  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const line = row.cells
      .map((c) => `| ${c.text.trim()} `)
      .join("") + "|";
    lines.push(line);
    if (i === 0) {
      lines.push("|" + " --- |".repeat(cols));
    }
  }
  return lines.join("\n");
}

function flattenTextBlock(
  block: ODLTextBlock,
  pageNumber: number,
  textBlocks: PdfTextBlock[],
  regions: LayoutRegion[],
  tables: PdfTable[],
  formulas: PdfFormula[],
): void {
  for (const kid of block.kids) {
    if (isHeading(kid)) {
      textBlocks.push(textPropsToBlock(kid, "heading"));
      regions.push({
        role: "heading",
        bbox: toBBox(kid.boundingBox),
        pageNumber: kid.pageNumber,
        confidence: 1,
        content: [textBlocks[textBlocks.length - 1]],
      });
    } else if (isParagraph(kid)) {
      textBlocks.push(textPropsToBlock(kid, "body"));
      regions.push({
        role: "body",
        bbox: toBBox(kid.boundingBox),
        pageNumber: kid.pageNumber,
        confidence: 1,
        content: [textBlocks[textBlocks.length - 1]],
      });
    } else if (isTable(kid)) {
      tables.push(adaptTable(kid));
    } else if (isCaption(kid)) {
      textBlocks.push({
        text: kid.content,
        bbox: toBBox(kid.boundingBox),
        fontSize: kid.fontSize,
        fontName: kid.font,
        hasEOL: false,
      });
    } else if (isImage(kid)) {
      // images inside textBlock are treated as chart areas.
      // handled at caller level if needed; skip here to avoid duplicates.
    } else if (isTextBlock(kid)) {
      flattenTextBlock(kid, pageNumber, textBlocks, regions, tables, formulas);
    }
    // Other nested types are ignored in Phase 1.
  }
}

// ---------------------------------------------------------------------------
// Zotero-item-level wrapper
// ---------------------------------------------------------------------------

/**
 * Analyze a Zotero item's PDF via OpenDataLoader JSON output.
 *
 * This is the drop-in replacement path for `analyzePdf()` when OpenDataLoader
 * is enabled. It resolves the PDF attachment, invokes `parseItemPdfToJson`,
 * and adapts the resulting JSON into PdfDocumentAnalysis.
 */
export async function analyzePdfFromOpenDataLoader(
  itemId: number,
  options?: { startPage?: number; endPage?: number; signal?: AbortSignal },
): Promise<PdfDocumentAnalysis> {
  const startTime = Date.now();

  if (options?.signal?.aborted) {
    return {
      source: "tier2-opendataloader-pdf",
      totalPages: 0,
      pages: [],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: "OpenDataLoader analysis aborted",
      confidence: 0,
      hasRawItems: false,
      processingMs: Date.now() - startTime,
    };
  }

  const result = await parseItemPdfToJson(itemId, options);

  if (!result.success || !result.data) {
    return {
      source: "tier2-opendataloader-pdf",
      totalPages: 0,
      pages: [],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: result.error || "OpenDataLoader JSON parsing failed",
      confidence: 0,
      hasRawItems: false,
      processingMs: Date.now() - startTime,
    };
  }

  try {
    const analysis = adaptOpenDataLoaderJson(result.data);
    return {
      ...analysis,
      processingMs: Date.now() - startTime,
    };
  } catch (e: any) {
    return {
      source: "tier2-opendataloader-pdf",
      totalPages: 0,
      pages: [],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: `Failed to adapt OpenDataLoader JSON: ${e.message}`,
      confidence: 0,
      hasRawItems: false,
      processingMs: Date.now() - startTime,
    };
  }
}
