/**
 * MinerU PDF-to-Markdown Atomic Capability
 *
 * Wraps MinerUClient to provide a Zotero-item-centric interface.
 * Checks preferences, resolves PDF attachment path, then delegates to MinerU.
 */

import { getPref } from "../../../../utils/prefs";
import { parsePdfToMarkdown, checkHealth, type MinerUParseResult } from "../../../pdf/MinerUClient";

/**
 * Parse a Zotero item's PDF attachment to structured Markdown via MinerU.
 *
 * @param itemId - Zotero item ID (parent item, not attachment)
 * @param options - Optional page range (1-indexed, as defined in tool schema).
 *                  Converted to 0-based for MinerU's start_page_id/end_page_id.
 * @returns Parsed markdown result or error
 */
export async function parseItemPdfToMarkdown(
  itemId: number,
  options?: { startPage?: number; endPage?: number }
): Promise<MinerUParseResult> {
  // Check if MinerU is enabled
  const enabled = getPref("pdfParser.mineru.enabled") as boolean;
  if (!enabled) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: "MinerU is not enabled. Enable it in Leadero preferences.",
    };
  }

  // Get Zotero item
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: `Item ${itemId} not found`,
    };
  }

  // Find PDF attachment
  const attachmentIds = item.getAttachments().filter((id: number) => {
    const att = Zotero.Items.get(id);
    return att && att.isPDFAttachment();
  });

  if (attachmentIds.length === 0) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: "No PDF attachment found for this item",
    };
  }

  const attachment = Zotero.Items.get(attachmentIds[0]);
  if (!attachment) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: "PDF attachment inaccessible",
    };
  }

  const filePath = attachment.getFilePath();
  if (!filePath) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: "PDF file path not available",
    };
  }

  try {
    // Convert 1-indexed page range (tool schema) to 0-based for MinerU API.
    // MinerU's start_page_id=0 means page 1, end_page_id is inclusive and 0-based.
    const mineruOptions = options ? {
      ...(options.startPage != null ? { startPage: options.startPage - 1 } : {}),
      ...(options.endPage != null ? { endPage: options.endPage - 1 } : {}),
    } : undefined;
    return await parsePdfToMarkdown(filePath, mineruOptions);
  } catch (e: any) {
    return {
      success: false,
      markdown: "",
      images: {},
      source: "mineru",
      error: e.message || "Unknown error during MinerU parsing",
    };
  }
}

/**
 * Test MinerU connection (for preferences UI).
 */
export { checkHealth };
