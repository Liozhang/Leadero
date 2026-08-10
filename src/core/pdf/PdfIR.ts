/**
 * PdfIR — Intermediate Representation for advanced PDF analysis.
 *
 * Defines all types produced by the pdf.js-based analysis pipeline.
 * Each detector (Column, Table, Formula, etc.) outputs into this IR,
 * which is then rendered to structured Markdown for AI consumption.
 */

// ─── Core coordinate type ────────────────────────────────────────────

export interface BBox {
  x: number; // PDF points from left
  y: number; // PDF points from bottom
  width: number;
  height: number;
}

// ─── Text element from getTextContent() ──────────────────────────────

export interface PdfTextBlock {
  text: string;
  bbox: BBox;
  fontSize: number; // derived from transform[0]
  fontName: string;
  /** True if this item has no visible content (spacing marker) */
  hasEOL: boolean;
  /**
   * Source text color as emitted by OpenDataLoader (e.g. `"[0.0, 0.0, 1.0]"`
   * for blue, `"[0.7]"` for gray). Optional — when absent the renderer falls
   * back to black. Parsed downstream by `parseTextColor`. Added so body
   * paragraphs (not just table cells) can recover their original color.
   */
  textColor?: string;
}

/**
 * Raw text item from pdf.js getTextContent(), preserving full position info.
 * Only populated when analyzePdf({ preserveRawItems: true }).
 */
export interface RawTextItem {
  str: string;
  dir: string;
  transform: number[]; // [scaleX, skewY, skewX, scaleY, x, y]
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

// ─── Layout role classification ──────────────────────────────────────

export type LayoutRole =
  | "body"
  | "title"
  | "abstract"
  | "heading"
  | "caption"
  | "footnote"
  | "table"
  | "figure"
  | "formula"
  | "header"
  | "footer"
  | "page-number"
  | "sidebar"
  | "margin-note"
  | "reference-entry"
  | "citation";

export interface LayoutRegion {
  role: LayoutRole;
  bbox: BBox;
  pageNumber: number;
  confidence: number;
  children?: LayoutRegion[];
  content?: PdfTextBlock[];
}

// ─── Table IR ────────────────────────────────────────────────────────

export interface PdfTable {
  pageNumber: number;
  bbox: BBox;
  rows: PdfTableRow[];
  caption?: string;
  confidence: number;
}

export interface PdfTableRow {
  cells: PdfTableCell[];
}

export interface PdfTableCell {
  text: string;
  colspan: number;
  rowspan: number;
  bbox: BBox;
  /**
   * Font size recovered from the cell's first child paragraph, when available.
   * Optional — the translate renderer falls back to a 9pt default when absent.
   * Added so translated table cells don't all render at a fixed 9pt.
   */
  fontSize?: number;
  /** Source font name, for bold/italic recovery. Optional. */
  fontName?: string;
  /** Source text color string (parsed downstream). Optional. */
  textColor?: string;
}

// ─── Column layout ───────────────────────────────────────────────────

export interface ColumnLayout {
  pageNumber: number;
  columns: BBox[];
  /** Indices into columns[], ordered by reading sequence */
  readingOrder: number[];
  confidence: number;
}

// ─── Chart / vector graphic area ─────────────────────────────────────

export type ChartType =
  | "bar-chart"
  | "line-chart"
  | "pie-chart"
  | "scatter"
  | "diagram"
  | "unknown";

export interface PdfChartArea {
  pageNumber: number;
  bbox: BBox;
  detectedType: ChartType;
  hasAxes: boolean;
  hasLegend: boolean;
  confidence: number;
  /** Embedded base64 image data URI (from OpenDataLoader JSON `image.data`) */
  imageDataUri?: string;
}

// ─── Formula ─────────────────────────────────────────────────────────

export interface PdfFormula {
  pageNumber: number;
  bbox: BBox;
  /** Extracted text (from StructTree or raw characters) */
  textRepresentation?: string;
  /** Display (centered block) vs inline formula */
  isDisplay: boolean;
  confidence: number;
}

// ─── Header / footer / page-number ───────────────────────────────────

export type RepeatedRegionType =
  | "header"
  | "footer"
  | "page-number"
  | "running-head";

export interface RepeatedElement {
  text: string;
  region: RepeatedRegionType;
  pageNumber: number;
  bbox: BBox;
  /** How many pages contain this same text in the same position */
  occurrences: number;
}

// ─── Citation ────────────────────────────────────────────────────────

export interface PdfCitation {
  /** Raw citation string (e.g., "[1]", "(Smith, 2020)") */
  text: string;
  pageNumber: number;
  bbox: BBox;
  /** Citation style detected */
  style: "numeric" | "author-year" | "superscript" | "unknown";
}

// ─── Page-level analysis result ──────────────────────────────────────

export interface PdfPageAnalysis {
  pageNumber: number;
  width: number;
  height: number;
  textBlocks: PdfTextBlock[];
  regions: LayoutRegion[];
  tables: PdfTable[];
  columns: ColumnLayout | null;
  chartAreas: PdfChartArea[];
  formulas: PdfFormula[];
  repeatedElements: RepeatedElement[];
  citations: PdfCitation[];
  /** True if this page appears to be a scanned image */
  isScanned: boolean;
  /** Raw text items with full position info (only when preserveRawItems: true) */
  rawItems?: RawTextItem[];
}

// ─── Document-level analysis result ──────────────────────────────────

export interface PdfDocumentAnalysis {
  source: "tier1-pdfjs" | "tier2-opendataloader-pdf";
  totalPages: number;
  pages: PdfPageAnalysis[];

  // Cross-page aggregates
  allTables: PdfTable[];
  allFormulas: PdfFormula[];
  allChartAreas: PdfChartArea[];
  allCitations: PdfCitation[];

  /** Body text only, reading-order sorted, with headers/footers removed */
  filteredText: string;
  /** Rich markdown rendering of the full IR */
  filteredMarkdown: string;
  /** Overall pipeline confidence (0–1) */
  confidence: number;

  /** Whether rawItems are available on pages */
  hasRawItems: boolean;

  processingMs: number;
}

// ─── Pipeline options ────────────────────────────────────────────────

export interface AnalyzeOptions {
  maxPages?: number;
  /** Enable column detection (default: true) */
  columnDetection?: boolean;
  /** Enable table detection (default: true) */
  tableDetection?: boolean;
  /** Enable formula detection (default: true) */
  formulaDetection?: boolean;
  /** Enable chart detection (default: true) */
  chartDetection?: boolean;
  /** Enable header/footer filtering (default: true) */
  headerFooterFilter?: boolean;
  /** Enable citation detection (default: true) */
  citationDetection?: boolean;
  /** Preserve raw TextItem[] per page for positional analysis (default: false) */
  preserveRawItems?: boolean;
  /** Abort signal for cancellation */
  signal?: AbortSignal;
  /** Choose the PDF analysis backend. Defaults to pdf.js. */
  source?: "pdfjs" | "opendataloader";
}
