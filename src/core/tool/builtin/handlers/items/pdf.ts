/** PDF-related item handlers: annotations, full text, markdown conversion. */

import modelRouter from "../../../../ai/ModelRouter";
import { getPdfFullText } from "../../../../pdf/PdfTextProvider";
import { getPdfAttachmentIds } from "../annotations/annotationsShared";
import { toErrorMessage } from "../../../../../utils/error";

const pdf = {
  async getAnnotations(args: { itemId: number }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Determine PDF attachment IDs to search for annotations.
    // Reader context passes the PDF attachment ID directly;
    // Library context passes the parent item ID.
    let attachmentIds: number[];
    if (item.isPDFAttachment?.()) {
      // Item is already a PDF attachment — use it directly
      attachmentIds = [item.id];
    } else {
      // Item is a parent library item — find its PDF attachments
      attachmentIds = getPdfAttachmentIds(item);
    }

    const annotations: any[] = [];
    for (const attId of attachmentIds) {
      const att = Zotero.Items.get(attId);
      if (!att) continue;
      // Use direct API instead of Zotero.Search for efficiency
      const annotItems = att.getAnnotations();
      for (const annotation of annotItems) {
        if (!annotation) continue;
        annotations.push({
          id: annotation.id,
          type: annotation.annotationType,
          text: annotation.annotationText || "",
          comment: annotation.annotationComment || "",
          color: annotation.annotationColor,
          pageLabel: annotation.annotationPageLabel,
          tags: annotation.getTags().map((t) => t.tag),
        });
      }
    }
    return { total: annotations.length, annotations };
  },

  async getPdfText(args: {
    itemId: number;
    maxPages?: number;
    goal?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const doi = (item.getField("DOI") || "").replace(
      /^https?:\/\/doi\.org\//,
      "",
    );
    const sourceId = doi || `Zotero-${args.itemId}`;

    const attachmentIds = getPdfAttachmentIds(item);

    if (attachmentIds.length === 0) {
      return { error: "No PDF attachment found for this item" };
    }

    const att = Zotero.Items.get(attachmentIds[0]);
    if (!att || !att.getFilePath()) {
      return { error: "PDF file not accessible" };
    }

    try {
      const maxPages = Math.max(1, Math.min(50, args.maxPages ?? 20));
      const result = await getPdfFullText(att.id, maxPages);

      const rawText = result.text;
      const MAX_CHARS = 30000;

      // Truncate if needed, with clear indication to the consumer
      let text = rawText;
      let truncationNote = "";
      if (rawText.length > MAX_CHARS) {
        text = rawText.slice(0, MAX_CHARS);
        truncationNote = `[text truncated: showing ${MAX_CHARS.toLocaleString()} of ${rawText.length.toLocaleString()} characters]\n\n`;
      }

      const provider = modelRouter.resolve("extract.pdf-evidence");
      if (provider && rawText.length > 3000) {
        try {
          const { z } = await import("zod");
          const extracted = await provider.generateObject!(
            {
              messages: [
                {
                  role: "user" as const,
                  content: `Extract key evidence and a concise summary from the following document for research goal: "${args.goal || "general research"}".\n\n## Document Content\n${text}\n\n## Instructions\nExtract the most relevant evidence (facts, findings, data points, claims) and provide a concise summary. Focus on information directly related to the research goal. Ignore boilerplate, acknowledgments, and irrelevant sections.`,
                },
              ],
            },
            z.object({
              evidence: z
                .string()
                .describe("Key evidence extracted from the document"),
              summary: z
                .string()
                .describe("Concise summary of the document's relevant content"),
            }),
          );

          return {
            text: `${truncationNote}Source: ${sourceId}\n\nEvidence in document:\n${extracted.object.evidence}\n\nSummary:\n${extracted.object.summary}`,
            source: "extracted",
            totalChars: rawText.length,
            truncated: rawText.length > MAX_CHARS,
          };
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\handlers\items\pdf: " + e);
          // Fall through to plain text return
        }
      }

      return {
        text: `${truncationNote}Source: ${sourceId}\n\n${text}`,
        source: result.source,
        totalChars: rawText.length,
        truncated: rawText.length > MAX_CHARS,
      };
    } catch (e: any) {
      return { error: `Failed to extract text: ${e.message}` };
    }
  },

  async parsePdfToMarkdown(args: {
    itemId: number;
    startPage?: number;
    endPage?: number;
  }): Promise<any> {
    // OpenDataLoader is the single conversion backend
    const { parseItemPdfToMarkdown } =
      await import("../../atomic/opendataloader-pdf-parser");
    const odlResult = await parseItemPdfToMarkdown(args.itemId, {
      startPage: args.startPage,
      endPage: args.endPage,
    });

    if (odlResult.success) {
      return {
        markdown: odlResult.markdown,
        imageCount: Object.keys(odlResult.images).length,
        source: "opendataloader-pdf",
        taskId: odlResult.taskId,
      };
    }

    // Surface a structured, actionable error (no fallback converter)
    const { PdfParseError, classifyOdlError } =
      await import("../../../../pdf/PdfParseError");
    const err = new PdfParseError(
      classifyOdlError(odlResult.error || "OpenDataLoader conversion failed"),
      odlResult.error,
    );
    return { error: err.message };
  },
};

export default pdf;
