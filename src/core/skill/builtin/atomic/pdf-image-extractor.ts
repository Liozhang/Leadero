/**
 * PDF Image Extraction Atomic Capability
 *
 * Extracts JPEG images from PDF using pdf-lib's internal context API.
 * Returns images as base64 data URLs ready for vision model consumption.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 * Dependencies: pdf-lib (pure JS, browser-compatible)
 *
 * How it works:
 * 1. Load PDF with pdf-lib (already a project dependency)
 * 2. Enumerate all indirect objects via context.enumerateIndirectObjects()
 * 3. Find PDFRawStream objects with Subtype=Image, Filter=DCTDecode (JPEG)
 * 4. Map images to pages via each page's Resources/XObject dictionary
 * 5. Convert raw JPEG bytes to base64 data URLs
 *
 * Limitations:
 * - Only extracts JPEG images (DCTDecode). FlateDecode (PNG-like) images are
 *   skipped since they need zlib decompression + re-encoding to PNG.
 * - Academic papers overwhelmingly use JPEG for photographs, so this covers
 *   the vast majority of use cases.
 */

import { PDFDocument, asPDFName } from "pdf-lib";
import { uint8ArrayToBase64 } from "../../../../utils/encoding";

export interface ExtractedImage {
  /** Image as base64 data URL (e.g., data:image/jpeg;base64,...) */
  dataUrl: string;
  /** Image format: "jpeg" */
  format: string;
  /** Page number where image was found (1-indexed) */
  pageNumber: number;
  /** Width in pixels */
  width: number;
  /** Height in pixels */
  height: number;
  /** Raw size in bytes */
  size: number;
}

export interface ExtractImagesResult {
  success: boolean;
  itemId: number;
  totalImages: number;
  images: ExtractedImage[];
  error?: string;
}

/**
 * Extract all JPEG images from a PDF attachment.
 *
 * @param itemId - Zotero item ID containing the PDF attachment
 * @param maxImages - Maximum number of images to extract (default: 20)
 * @returns Extraction result with array of image data URLs
 */
export async function extractImagesFromPdf(
  itemId: number,
  maxImages: number = 20
): Promise<ExtractImagesResult> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return { success: false, itemId, totalImages: 0, images: [], error: "Item not found" };
  }

  // Find PDF attachment
  const attachmentIds = item.getAttachments().filter((id: number) => {
    const att = Zotero.Items.get(id);
    return att && att.isPDFAttachment();
  });

  if (attachmentIds.length === 0) {
    return { success: false, itemId, totalImages: 0, images: [], error: "No PDF attachment found" };
  }

  const attachment = Zotero.Items.get(attachmentIds[0]);
  if (!attachment) {
    return { success: false, itemId, totalImages: 0, images: [], error: "PDF attachment inaccessible" };
  }

  const filePath = attachment.getFilePath();
  if (!filePath) {
    return { success: false, itemId, totalImages: 0, images: [], error: "PDF file path not available" };
  }

  try {
    // Read PDF binary
    const { default: fileManager } = await import("../../../files/FileManager");
    const pdfBytes = await fileManager.getBinaryContentsAsync(filePath);

    // Load PDF with pdf-lib
    const pdfDoc = await PDFDocument.load(pdfBytes as any, { ignoreEncryption: true });
    const ctx = pdfDoc.context;

    const { getPrefDynamic } = await import("../../../../utils/prefs");
    const maxImageSizeKB = (getPrefDynamic("vision.maxImageSizeKB") as number) || 5120;

    // Step 1: Collect all image XObjects with their ref tags
    // Map: ref tag string → { width, height, size, contents }
    const imageMap = new Map<string, {
      width: number;
      height: number;
      size: number;
      contents: Buffer;
    }>();

    for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
      if (obj.constructor.name !== "PDFRawStream") continue;
      const rawStream = obj as any;
      const dict = rawStream.dict;
      if (!dict) continue;

      const subtype = dict.lookup(asPDFName("Subtype"));
      if (!subtype || subtype.decodeText() !== "Image") continue;

      const filter = dict.lookup(asPDFName("Filter"));
      const filterStr = filter ? filter.decodeText() : "none";

      // Only handle JPEG (DCTDecode) — raw JPEG bytes, no decompression needed
      if (filterStr !== "DCTDecode") continue;

      const width = dict.lookup(asPDFName("Width"))?.numberValue || 0;
      const height = dict.lookup(asPDFName("Height"))?.numberValue || 0;
      const contents = rawStream.contents as Buffer;

      // Skip oversized images
      if (contents.length / 1024 > maxImageSizeKB) continue;

      imageMap.set(ref.toString(), { width, height, size: contents.length, contents });
    }

    if (imageMap.size === 0) {
      return { success: true, itemId, totalImages: 0, images: [] };
    }

    // Step 2: Map images to pages via page Resources/XObject
    const extracted: ExtractedImage[] = [];
    const pageCount = pdfDoc.getPageCount();

    for (let pageNum = 0; pageNum < pageCount && extracted.length < maxImages; pageNum++) {
      const page = pdfDoc.getPage(pageNum);
      const pageNode = (page as any).node as any;
      const resources = pageNode.lookup(asPDFName("Resources"));
      if (!resources) continue;

      const xobjects = resources.lookup(asPDFName("XObject"));
      if (!xobjects) continue;

      for (const key of xobjects.keys()) {
        if (extracted.length >= maxImages) break;

        const xobj = xobjects.lookup(key);
        if (!xobj) continue;

        // The XObject reference — get its ref tag
        // xobj may be a PDFRawStream (direct) or PDFRef (indirect)
        let refTag: string | undefined;

        if (xobj.constructor.name === "PDFRawStream") {
          // Find the matching ref in imageMap by comparing contents
          for (const [tag, img] of imageMap) {
            if (img.contents === (xobj as any).contents) {
              refTag = tag;
              break;
            }
          }
        } else if (xobj.constructor.name === "PDFRef") {
          refTag = xobj.toString();
        }

        if (!refTag) continue;

        const imgData = imageMap.get(refTag);
        if (!imgData) continue;

        const base64 = uint8ArrayToBase64(new Uint8Array(imgData.contents));
        extracted.push({
          dataUrl: `data:image/jpeg;base64,${base64}`,
          format: "jpeg",
          pageNumber: pageNum + 1,
          width: imgData.width,
          height: imgData.height,
          size: imgData.size,
        });

        // Remove from map to avoid duplicates across pages
        imageMap.delete(refTag);
      }
    }

    return {
      success: true,
      itemId,
      totalImages: extracted.length,
      images: extracted,
    };
  } catch (e: any) {
    return {
      success: false,
      itemId,
      totalImages: 0,
      images: [],
      error: `PDF parse error: ${e.message}`,
    };
  }
}

/**
 * Check if an item has a PDF attachment accessible for image extraction.
 */
export async function canExtractImages(itemId: number): Promise<boolean> {
  try {
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) return false;

    return item.getAttachments().some((id: number) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment() && att.getFilePath();
    });
  } catch {
    return false;
  }
}
