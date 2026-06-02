/**
 * Academic Document Converter — Enhanced DOCX export with academic formatting.
 *
 * Extends MarkdownToDocConverter capabilities with format-spec-driven options:
 * font family, font size, line spacing, margins, first-line indent, alignment,
 * headers/footers, and page numbering.
 *
 * Format presets are keyed by template ID (ieee, apa, springer, elsevier, gb-t7714).
 * Custom options can be passed directly for PDF-guide or custom specs.
 *
 * Environment: Zotero SpiderMonkey sandbox (no Blob, no canvas, no FileReader).
 * Output: Uint8Array via docx.Packer.toUint8Array().
 */

import { marked } from "marked";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ExternalHyperlink,
  ShadingType,
  Header,
  Footer,
  PageNumber,
  convertInchesToTwip,
  convertMillimetersToTwip,
} from "docx";

// Re-export for handler dynamic import
export { AcademicDocConverter };

// ── Format Options Interface ──────────────────────────────────────

export interface AcademicFormatOptions {
  /** Body font family (e.g., "Times New Roman") */
  fontFamily?: string;
  /** CJK font family for East Asian text (e.g., "SimSun") */
  fontFamilyCJK?: string;
  /** Body font size in half-points (e.g., 24 = 12pt) */
  bodyFontSize?: number;
  /** Line spacing multiplier: 240 = single, 360 = 1.5x, 480 = double */
  lineSpacing?: number;
  /** Paragraph first-line indent in twips (e.g., 720 = 0.5in) */
  firstLineIndent?: number;
  /** Spacing before paragraph in twips */
  spacingBefore?: number;
  /** Spacing after paragraph in twips */
  spacingAfter?: number;
  /** Page margins in twips (top, right, bottom, left) */
  margins?: { top?: number; right?: number; bottom?: number; left?: number };
  /** Show page number in footer */
  showPageNumber?: boolean;
  /** Header text (appears on each page) */
  headerText?: string;
  /** Heading alignment: "center" for centered headings */
  headingAlignment?: "left" | "center";
  /** Hanging indent for bibliography entries in twips (e.g., 720 = 0.5in) */
  hangingIndent?: number;
}

// ── Preset Format Options per Template ────────────────────────────

const FORMAT_PRESETS: Record<string, AcademicFormatOptions> = {
  ieee: {
    fontFamily: "Times New Roman",
    bodyFontSize: 20, // 10pt
    lineSpacing: 240, // single
    firstLineIndent: 360, // 0.25in
    spacingBefore: 40,
    spacingAfter: 40,
    margins: {
      top: convertInchesToTwip(0.75),
      right: convertInchesToTwip(0.625),
      bottom: convertInchesToTwip(1),
      left: convertInchesToTwip(0.625),
    },
    showPageNumber: true,
    headingAlignment: "center",
  },
  apa: {
    fontFamily: "Times New Roman",
    bodyFontSize: 24, // 12pt
    lineSpacing: 480, // double
    firstLineIndent: 480, // 0.5in
    spacingBefore: 0,
    spacingAfter: 0,
    margins: {
      top: convertInchesToTwip(1),
      right: convertInchesToTwip(1),
      bottom: convertInchesToTwip(1),
      left: convertInchesToTwip(1),
    },
    showPageNumber: true,
    headerText: "RUNNING HEAD",
    headingAlignment: "center",
    hangingIndent: 480, // 0.5in for references
  },
  springer: {
    fontFamily: "Times New Roman",
    bodyFontSize: 20, // 10pt
    lineSpacing: 240, // single
    firstLineIndent: 360,
    spacingBefore: 40,
    spacingAfter: 40,
    margins: {
      top: convertMillimetersToTwip(25),
      right: convertMillimetersToTwip(25),
      bottom: convertMillimetersToTwip(25),
      left: convertMillimetersToTwip(25),
    },
    showPageNumber: true,
    headingAlignment: "left",
  },
  elsevier: {
    fontFamily: "Times New Roman",
    bodyFontSize: 24, // 12pt
    lineSpacing: 360, // 1.5
    firstLineIndent: 480,
    spacingBefore: 60,
    spacingAfter: 60,
    margins: {
      top: convertMillimetersToTwip(25),
      right: convertMillimetersToTwip(25),
      bottom: convertMillimetersToTwip(25),
      left: convertMillimetersToTwip(25),
    },
    showPageNumber: true,
    headingAlignment: "left",
  },
  "gb-t7714": {
    fontFamily: "Times New Roman",
    fontFamilyCJK: "SimSun", // SimSun (Song typeface)
    bodyFontSize: 24, // Xiao-4 size (12pt)
    lineSpacing: 360, // 1.5x line spacing
    firstLineIndent: 480, // 2 characters ≈ 0.5in
    spacingBefore: 0,
    spacingAfter: 0,
    margins: {
      top: convertMillimetersToTwip(25),
      right: convertMillimetersToTwip(28),
      bottom: convertMillimetersToTwip(25),
      left: convertMillimetersToTwip(28),
    },
    showPageNumber: true,
    headingAlignment: "center",
    hangingIndent: 480,
  },
};

/**
 * Get preset format options for a template ID.
 */
export function getFormatPreset(templateId: string): AcademicFormatOptions {
  return FORMAT_PRESETS[templateId] || {};
}

// ── Token interface (matches MarkdownToDocConverter) ──────────────

interface TokenWithDepth {
  type: string;
  raw?: string;
  text?: string;
  depth?: number;
  lang?: string;
  tokens?: TokenWithDepth[];
  ordered?: boolean;
  items?: TokenWithDepth[];
  rows?: Array<Array<{ text: string }>>;
  header?: Array<{ text: string }>;
  [key: string]: any;
}

// ── Converter Class ───────────────────────────────────────────────

class AcademicDocConverter {
  /**
   * Convert markdown to DOCX with academic formatting.
   * @param markdown - Source markdown text
   * @param formatId - Format preset ID (ieee, apa, springer, elsevier, gb-t7714) or empty for default
   * @param overrides - Override specific format options
   */
  static async convert(
    markdown: string,
    formatId?: string,
    overrides?: AcademicFormatOptions,
  ): Promise<Uint8Array> {
    const preset = formatId ? FORMAT_PRESETS[formatId] || {} : {};
    const opts: AcademicFormatOptions = { ...preset, ...overrides };

    const tokens = marked.lexer(markdown) as TokenWithDepth[];
    const children: (Paragraph | Table)[] = [];

    for (const token of tokens) {
      switch (token.type) {
        case "code": {
          if ("lang" in token && token.text !== undefined) {
            const lines = (token.text as string).split("\n");
            for (const line of lines) {
              children.push(
                new Paragraph({
                  spacing: { before: 0, after: 0, line: 240 },
                  shading: { type: ShadingType.CLEAR, fill: "F2F2F2" },
                  children: [
                    new TextRun({
                      text: line || " ",
                      font: "Courier New",
                      size: 18,
                    }),
                  ],
                }),
              );
            }
          }
          break;
        }

        case "heading": {
          const depth = token.depth || 1;
          const headingMap: Record<number, typeof HeadingLevel[keyof typeof HeadingLevel]> = {
            1: HeadingLevel.HEADING_1,
            2: HeadingLevel.HEADING_2,
            3: HeadingLevel.HEADING_3,
            4: HeadingLevel.HEADING_4,
            5: HeadingLevel.HEADING_5,
            6: HeadingLevel.HEADING_6,
          };
          const headingAlign =
            opts.headingAlignment === "center" && depth <= 2
              ? { alignment: AlignmentType.CENTER }
              : {};
          children.push(
            new Paragraph({
              text: token.text as string,
              heading: headingMap[depth] || HeadingLevel.HEADING_1,
              spacing: { before: 240, after: 120 },
              ...headingAlign,
            }),
          );
          break;
        }

        case "paragraph": {
          if (token.raw === "---\n" || token.raw === "***\n" || token.raw === "___\n") {
            children.push(
              new Paragraph({
                border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999" } },
                spacing: { before: 120, after: 120 },
              }),
            );
            break;
          }

          // Detect reference/bibliography paragraphs for hanging indent
          const isReference = isReferenceParagraph(token);
          const indent: Record<string, any> = {};
          if (isReference && opts.hangingIndent) {
            indent.indent = { left: opts.hangingIndent, hanging: opts.hangingIndent };
          } else if (opts.firstLineIndent) {
            indent.indent = { firstLine: opts.firstLineIndent };
          }

          children.push(
            new Paragraph({
              children: buildInlineRuns(
                token.tokens || [],
                token.text as string,
                opts,
              ),
              spacing: {
                before: opts.spacingBefore ?? 80,
                after: opts.spacingAfter ?? 80,
                ...(opts.lineSpacing ? { line: opts.lineSpacing } : {}),
              },
              ...indent,
            }),
          );
          break;
        }

        case "list": {
          const ordered = token.ordered || false;
          const items = token.items || [];
          for (const item of items) {
            const depth = item.tokens?.[0]?.raw?.match(/^(\s*)/)?.[1]?.length || 0;
            const indentLevel = Math.floor(depth / 2);
            children.push(
              new Paragraph({
                children: buildInlineRuns(
                  item.tokens || [],
                  item.text as string,
                  opts,
                ),
                ...(ordered
                  ? { numbering: { reference: "ordered-list", level: indentLevel } }
                  : { bullet: { level: indentLevel } }),
                spacing: { before: 40, after: 40 },
              }),
            );
          }
          break;
        }

        case "table": {
          const rows = token.rows || [];
          const tableRows: TableRow[] = [];
          for (let r = 0; r < rows.length; r++) {
            const cells: TableCell[] = [];
            for (const cell of rows[r]) {
              const cellText = cell.text || "";
              const isHeader = r === 0;
              cells.push(
                new TableCell({
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cellText,
                          bold: isHeader,
                          size: isHeader ? 22 : opts.bodyFontSize ?? 20,
                          font: opts.fontFamily,
                        }),
                      ],
                      spacing: { before: 40, after: 40 },
                    }),
                  ],
                  shading: isHeader ? { type: ShadingType.CLEAR, fill: "E8E8E8" } : undefined,
                  width: { size: 100 / (rows[r]?.length || 1), type: WidthType.PERCENTAGE },
                }),
              );
            }
            tableRows.push(new TableRow({ children: cells }));
          }
          if (tableRows.length > 0) {
            children.push(new Table({ rows: tableRows, width: { size: 100, type: WidthType.PERCENTAGE } }));
          }
          break;
        }

        case "blockquote": {
          for (const qi of token.tokens || []) {
            if (qi.type === "paragraph") {
              children.push(
                new Paragraph({
                  children: buildInlineRuns(qi.tokens || [], qi.text as string, opts).map(
                    (run) => new TextRun({ ...getRunProps(run), italics: true, color: "555555" }),
                  ),
                  indent: { left: 720 },
                  border: { left: { style: BorderStyle.SINGLE, size: 6, color: "999999", space: 10 } },
                  spacing: { before: 60, after: 60 },
                }),
              );
            }
          }
          break;
        }

        case "space":
          break;

        default:
          if (token.text) {
            children.push(
              new Paragraph({
                children: [
                  new TextRun({
                    text: token.text as string,
                    font: opts.fontFamily,
                    size: opts.bodyFontSize,
                  }),
                ],
                spacing: { before: 80, after: 80 },
              }),
            );
          }
      }
    }

    // ── Build document with formatting ────────────────────────────

    const sectionProperties: Record<string, any> = {};
    if (opts.margins) {
      sectionProperties.page = {
        margin: {
          top: opts.margins.top,
          right: opts.margins.right,
          bottom: opts.margins.bottom,
          left: opts.margins.left,
        },
      };
    }

    const sectionOptions: Record<string, any> & { children: any[] } = {
      properties: sectionProperties,
      children,
    };

    // Footer with page number
    if (opts.showPageNumber) {
      sectionOptions.footers = {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [
                new TextRun({
                  children: [PageNumber.CURRENT],
                  font: opts.fontFamily,
                  size: 18,
                }),
              ],
            }),
          ],
        }),
      };
    }

    // Header
    if (opts.headerText) {
      sectionOptions.headers = {
        default: new Header({
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [
                new TextRun({
                  text: opts.headerText,
                  font: opts.fontFamily,
                  size: 18,
                }),
              ],
            }),
          ],
        }),
      };
    }

    const doc = new Document({
      numbering: {
        config: [
          {
            reference: "ordered-list",
            levels: [
              { level: 0, format: "decimal", text: "%1.", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } },
              { level: 1, format: "lowerLetter", text: "%2)", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 1440, hanging: 360 } } } },
              { level: 2, format: "lowerRoman", text: "%3.", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 2160, hanging: 360 } } } },
            ],
          },
        ],
      },
      sections: [sectionOptions],
    });

    return (Packer as any).toUint8Array(doc);
  }
}

// ── Helper Functions ──────────────────────────────────────────────

/**
 * Check if a paragraph looks like a bibliography/reference entry.
 * Detects patterns like "[1]", "1.", "(1)", numbered entries at paragraph start.
 */
function isReferenceParagraph(token: TokenWithDepth): boolean {
  const text = (token.text || "").trim();
  // Match common reference entry patterns
  return /^\[\d+\]/.test(text) || /^\d+\.\s/.test(text) || /^\[\d+[-,]\d+\]/.test(text);
}

/**
 * Build inline TextRun array with format options applied.
 */
function buildInlineRuns(
  tokens: TokenWithDepth[],
  fallbackText: string,
  opts: AcademicFormatOptions,
): (TextRun | ExternalHyperlink)[] {
  if (!tokens || tokens.length === 0) {
    return [
      new TextRun({
        text: fallbackText,
        font: opts.fontFamily,
        size: opts.bodyFontSize,
      }),
    ];
  }

  const runs: (TextRun | ExternalHyperlink)[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        const text = (token.text as string).replace(/\n/g, "");
        if (text) {
          runs.push(
            new TextRun({
              text,
              font: opts.fontFamily,
              size: opts.bodyFontSize,
            }),
          );
        }
        const breakCount = ((token.text as string).match(/\n/g) || []).length;
        for (let i = 0; i < breakCount; i++) {
          runs.push(new TextRun({ break: 1 }));
        }
        break;
      }

      case "strong": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(
            new TextRun({
              text: inner[0].text as string,
              bold: true,
              font: opts.fontFamily,
              size: opts.bodyFontSize,
            }),
          );
        } else {
          const innerRuns = buildInlineRuns(inner, "", opts);
          for (const r of innerRuns) {
            runs.push(new TextRun({ ...getRunProps(r), bold: true }));
          }
        }
        break;
      }

      case "em": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(
            new TextRun({
              text: inner[0].text as string,
              italics: true,
              font: opts.fontFamily,
              size: opts.bodyFontSize,
            }),
          );
        } else {
          const innerRuns = buildInlineRuns(inner, "", opts);
          for (const r of innerRuns) {
            runs.push(new TextRun({ ...getRunProps(r), italics: true }));
          }
        }
        break;
      }

      case "codespan": {
        runs.push(
          new TextRun({
            text: token.text as string,
            font: "Courier New",
            shading: { type: ShadingType.CLEAR, fill: "F2F2F2" },
            size: 19,
          }),
        );
        break;
      }

      case "link": {
        const href = token.href || "";
        const inner = token.tokens || [];
        const text = inner.length > 0 ? (inner[0].text as string) : href;
        runs.push(
          new ExternalHyperlink({
            children: [
              new TextRun({
                text,
                style: "Hyperlink",
                color: "0563C1",
                underline: {},
                font: opts.fontFamily,
                size: opts.bodyFontSize,
              }),
            ],
            link: href,
          }),
        );
        break;
      }

      case "del":
      case "strikethrough": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(
            new TextRun({
              text: inner[0].text as string,
              strike: true,
              font: opts.fontFamily,
              size: opts.bodyFontSize,
            }),
          );
        } else {
          const innerRuns = buildInlineRuns(inner, "", opts);
          for (const r of innerRuns) {
            runs.push(new TextRun({ ...getRunProps(r), strike: true }));
          }
        }
        break;
      }

      case "br": {
        runs.push(new TextRun({ break: 1 }));
        break;
      }

      default: {
        if ((token as any).raw) {
          runs.push(
            new TextRun({
              text: (token as any).raw,
              font: opts.fontFamily,
              size: opts.bodyFontSize,
            }),
          );
        }
      }
    }
  }

  return runs;
}

/**
 * Extract serializable props from a TextRun for cloning.
 */
function getRunProps(run: TextRun | ExternalHyperlink): Record<string, any> {
  const props: Record<string, any> = {};
  if ((run as any).text) props.text = (run as any).text;
  if ((run as any).font) props.font = (run as any).font;
  if ((run as any).size) props.size = (run as any).size;
  if ((run as any).color) props.color = (run as any).color;
  if ((run as any).bold) props.bold = (run as any).bold;
  if ((run as any).italics) props.italics = (run as any).italics;
  if ((run as any).strike) props.strike = (run as any).strike;
  if ((run as any).underline) props.underline = (run as any).underline;
  if ((run as any).shading) props.shading = (run as any).shading;
  if ((run as any).break) props.break = (run as any).break;
  return props;
}
