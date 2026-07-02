/**
 * Markdown to DOCX converter.
 *
 * Converts markdown text to a Word document using the `docx` library.
 * Uses `marked.lexer()` for tokenization, then maps tokens to docx objects.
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
  TabStopPosition,
  TabStopType,
  ShadingType,
} from "docx";

// Re-export for handler dynamic import
export { MarkdownToDocConverter };

// marked library version differences make Token types unstable;
// use a plain interface with the properties we actually access.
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

class MarkdownToDocConverter {
  /**
   * Convert markdown string to DOCX Uint8Array.
   */
  static async convert(markdown: string): Promise<Uint8Array> {
    const tokens = marked.lexer(markdown) as TokenWithDepth[];
    const children: (Paragraph | Table)[] = [];

    const inCodeBlock = false;
    const codeBlockLines: string[] = [];
    const codeBlockLang = "";

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];

      // Code block: collect all tokens between ``` fences
      if (token.type === "code") {
        // Inline code is handled below
        if ("lang" in token && token.text !== undefined) {
          // This is a fenced code block
          const text = token.text as string;
          const lines = text.split("\n");
          for (const line of lines) {
            children.push(
              new Paragraph({
                spacing: { before: 0, after: 0, line: 240 },
                shading: {
                  type: ShadingType.CLEAR,
                  fill: "F2F2F2",
                },
                children: [
                  new TextRun({
                    text: line || " ",
                    font: "Courier New",
                    size: 18, // 9pt
                  }),
                ],
              }),
            );
          }
        }
        continue;
      }

      switch (token.type) {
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
          children.push(
            new Paragraph({
              text: token.text as string,
              heading: headingMap[depth] || HeadingLevel.HEADING_1,
              spacing: { before: 240, after: 120 },
            }),
          );
          break;
        }

        case "paragraph": {
          // Check if this paragraph is actually a thematic break
          if (token.raw === "---\n" || token.raw === "***\n" || token.raw === "___\n") {
            children.push(
              new Paragraph({
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999" },
                },
                spacing: { before: 120, after: 120 },
              }),
            );
            break;
          }

          children.push(
            new Paragraph({
              children: parseInlineTokens(token.tokens || [], token.text as string),
              spacing: { before: 80, after: 80 },
            }),
          );
          break;
        }

        case "list": {
          const ordered = token.ordered || false;
          const items = token.items || [];
          for (const item of items) {
            const depth = item.tokens?.[0]?.raw?.match(/^(\s*)/)?.[1]?.length ?? 0;
            const indentLevel = Math.floor(depth / 2);
            children.push(
              new Paragraph({
                children: parseInlineTokens(item.tokens || [], item.text as string),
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
                          size: isHeader ? 22 : 20,
                        }),
                      ],
                      spacing: { before: 40, after: 40 },
                    }),
                  ],
                  shading: isHeader
                    ? { type: ShadingType.CLEAR, fill: "E8E8E8" }
                    : undefined,
                  width: { size: 100 / (rows[r]?.length || 1), type: WidthType.PERCENTAGE },
                }),
              );
            }
            tableRows.push(new TableRow({ children: cells }));
          }

          if (tableRows.length > 0) {
            children.push(
              new Table({
                rows: tableRows,
                width: { size: 100, type: WidthType.PERCENTAGE },
              }),
            );
          }
          break;
        }

        case "blockquote": {
          const quoteItems = token.tokens || [];
          for (const qi of quoteItems) {
            if (qi.type === "paragraph") {
              children.push(
                new Paragraph({
                  children: parseInlineTokens(qi.tokens || [], qi.text as string).map(
                    (run) => new TextRun({ ...run, italics: true, color: "555555" }),
                  ),
                  indent: { left: 720 },
                  border: {
                    left: { style: BorderStyle.SINGLE, size: 6, color: "999999", space: 10 },
                  },
                  spacing: { before: 60, after: 60 },
                }),
              );
            }
          }
          break;
        }

        case "space": {
          // Empty line, skip
          break;
        }

        default:
          // Fallback: treat as plain text paragraph
          if (token.text) {
            children.push(
              new Paragraph({
                children: [new TextRun(token.text as string)],
                spacing: { before: 80, after: 80 },
              }),
            );
          }
      }
    }

    // Add ordered list numbering definition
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
      sections: [
        {
          properties: {},
          children,
        },
      ],
    });

    return (Packer as any).toUint8Array(doc);
  }
}

/**
 * Parse inline tokens (bold, italic, code, links, etc.) into TextRun array.
 */
function parseInlineTokens(tokens: TokenWithDepth[], fallbackText: string): (TextRun | ExternalHyperlink)[] {
  if (!tokens || tokens.length === 0) {
    return [new TextRun(fallbackText)];
  }

  const runs: (TextRun | ExternalHyperlink)[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text": {
        // Handle soft line breaks
        const text = (token.text as string).replace(/\n/g, "");
        if (text) {
          runs.push(new TextRun({ text }));
        }
        // If there were line breaks, add explicit break
        const breakCount = ((token.text as string).match(/\n/g) || []).length;
        for (let i = 0; i < breakCount; i++) {
          runs.push(new TextRun({ break: 1 }));
        }
        break;
      }

      case "strong": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(new TextRun({ text: inner[0].text as string, bold: true }));
        } else {
          // Nested formatting: flatten inner tokens
          const innerRuns = parseInlineTokens(inner, "");
          for (const r of innerRuns) {
            runs.push(new TextRun({ ...getRunProps(r), bold: true }));
          }
        }
        break;
      }

      case "em": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(new TextRun({ text: inner[0].text as string, italics: true }));
        } else {
          const innerRuns = parseInlineTokens(inner, "");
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
            children: [new TextRun({ text, style: "Hyperlink", color: "0563C1", underline: {} })],
            link: href,
          }),
        );
        break;
      }

      case "del":
      case "strikethrough": {
        const inner = token.tokens || [];
        if (inner.length === 1 && inner[0].type === "text") {
          runs.push(new TextRun({ text: inner[0].text as string, strike: true }));
        } else {
          const innerRuns = parseInlineTokens(inner, "");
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
        // Fallback: output raw text if available
        if ((token as any).raw) {
          runs.push(new TextRun({ text: (token as any).raw }));
        }
      }
    }
  }

  return runs;
}

/**
 * Extract serializable props from a TextRun for cloning with overrides.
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
