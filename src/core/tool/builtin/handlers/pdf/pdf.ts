/** pdf skill handlers. */

import pdfFinder from "../../../../metadata/PDFFinder";
import fileManager from "../../../../files/FileManager";
import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../utils/error";
import { getString } from "../../../../../utils/locale";

const handlers = {
  async findAndAttachPDF(args: {
    itemId?: number;
    collectionId?: number;
    itemIds?: number[];
    force?: boolean;
    includeSciHub?: boolean;
    batchMode?: "sequential" | "smart" | "parallel";
    concurrency?: number;
  }): Promise<any> {
    // Single-item shortcut (backward compatible)
    if (args.itemId != null && !args.collectionId && !args.itemIds) {
      return await this.downloadForItem(args.itemId, args);
    }

    // Batch mode: resolve target items
    let itemIds: number[] = [];
    if (args.itemIds?.length) {
      itemIds = args.itemIds;
    } else if (args.collectionId) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (collection) {
        itemIds = collection.getChildItems().map((i: any) => i.id);
      }
    }

    if (itemIds.length === 0) {
      return { total: 0, success: 0, failed: 0, details: [] };
    }

    const mode = args.batchMode || "smart";
    const concurrency = args.concurrency || 2;

    if (mode === "sequential") {
      const details = [];
      for (const id of itemIds) {
        const result = await this.downloadForItem(id, args);
        details.push({ itemId: id, success: result.success, reason: result.reason });
      }
      const success = details.filter(d => d.success).length;
      return { total: itemIds.length, success, failed: itemIds.length - success, details };
    }

    // smart or parallel: use semaphore
    const { Semaphore } = await import("../../../../../utils/Semaphore");
    const sem = new Semaphore(mode === "parallel" ? itemIds.length : concurrency);

    const promises = itemIds.map(async (id) => {
      const release = await sem.acquire();
      try {
        const result = await this.downloadForItem(id, args);
        return { itemId: id, success: result.success, reason: result.reason };
      } finally {
        release();
      }
    });

    const details = await Promise.all(promises);
    const success = details.filter(d => d.success).length;
    return { total: itemIds.length, success, failed: itemIds.length - success, details };
  },

  async downloadForItem(
    itemId: number,
    opts: { force?: boolean; includeSciHub?: boolean },
  ): Promise<any> {
    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return { success: false, reason: `Item ${itemId} not found`, itemId };

      if (!opts.force && pdfFinder.itemHasPDF(itemId)) {
        return { success: false, reason: "Item already has a PDF attachment", itemId };
      }

      const doi = (item.getField("DOI") || "").replace(/^https?:\/\/doi\.org\//, "");
      const url = item.getField("url") || "";
      const arxivId = pdfFinder.extractArxivIdFromDoi(doi) || pdfFinder.extractArxivIdFromUrl(url);

      if (!doi && !arxivId) {
        return { success: false, reason: "No DOI or arXiv ID", itemId };
      }

      // Per-call diagnostics: race-free under concurrent batch workers
      // (the legacy lastDiagnostics field interleaves — do not read it).
      const { result, diagnostics: diag } = await pdfFinder.findPDFWithDiagnostics({
        doi: doi || undefined,
        arxivId: arxivId || undefined,
        includeSciHub: opts.includeSciHub ?? true,
      });

      if (!result) {
        // findPDF returned null — surface why each source failed (localized).
        let reason = "No free PDF found";
        if (diag.length > 0) {
          const lines = diag.map((d) =>
            getString("pdf-find-diag-line", {
              args: { source: d.source, reason: d.reason },
            }),
          );
          reason = getString("pdf-find-diag-header") + "\n" + lines.join("\n");
        }
        return { success: false, reason, itemId, doi };
      }

      // Validate URL protocol
      if (!result.url.startsWith("http://") && !result.url.startsWith("https://")) {
        return { success: false, reason: "Invalid PDF URL protocol", itemId };
      }

      let attachment;
      if (result.headers && Object.keys(result.headers).length > 0) {
        attachment = await downloadWithHeaders(result.url, result.headers, itemId);
      } else {
        // Prefer Zotero native addFileFromURLs for OA downloads
        // (handles captcha, MIME check, file naming automatically)
        const Attachments = (Zotero as any).Attachments;
        if (Attachments.addFileFromURLs) {
          try {
            attachment = await Attachments.addFileFromURLs(
              item,
              [{ url: result.url }],
              { shouldDisplayCaptcha: false },
            );
          } catch (e) {
            Zotero.debug("[Leadero] pdf: " + e);
            // addFileFromURLs throws on network error / unsupported MIME —
            // fall through to importFromURL as fallback
          }
        }
        // Fallback to importFromURL if addFileFromURLs not available or failed
        if (!attachment) {
          attachment = await Attachments.importFromURL({
            url: result.url,
            parentItemID: itemId,
            contentType: "application/pdf",
          });
        }
      }

      return {
        success: true,
        itemId,
        attachmentId: attachment?.id,
        source: result.source,
        pdfUrl: result.url,
      };
    } catch (e: any) {
      return { success: false, reason: translateCaptchaError(e), itemId };
    }
  },

  async downloadPdfFromUrl(args: {
    itemId: number;
    url: string;
    title?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const attachment = await (Zotero as any).Attachments.importFromURL({
      url: args.url,
      parentItemID: args.itemId,
      contentType: "application/pdf",
      title: args.title,
    });

    return {
      success: true,
      itemId: args.itemId,
      attachmentId: attachment?.id,
      url: args.url,
    };
  },

  async attachWebSnapshot(args: {
    itemId: number;
    url: string;
    title?: string;
    fullHtml?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    if (args.fullHtml) {
      // Fetch raw HTML directly and save as attachment (preserves full content)
      // request() rejects on non-2xx — read status from the exception
      let resp: any;
      try {
        resp = await Zotero.HTTP.request("GET", args.url, {
          headers: {
            ...LEADERO_HTTP_HEADERS,
          },
          responseType: "text",
          timeout: 30000,
          errorDelayMax: 0,
        } as any);
      } catch (e: any) {
        const status = (e as any)?.status ?? 0;
        throw new Error(`HTTP ${status || e.message}: Failed to fetch ${args.url}`);
      }

      if (!resp.responseText) {
        throw new Error(`HTTP ${resp.status}: Failed to fetch ${args.url}`);
      }

      // Derive filename from URL
      let filename = "snapshot.html";
      try {
        const urlObj = new URL(args.url);
        const base = urlObj.pathname.split("/").pop() || "snapshot";
        filename = base.replace(/[^a-zA-Z0-9._-]/g, "_") || "snapshot";
        if (!filename.endsWith(".html") && !filename.endsWith(".htm")) {
          filename += ".html";
        }
      } catch (e) {         Zotero.debug("[Leadero] pdf: " + e);  /* use default */ }

      const attachmentId = await fileManager.saveToAttachments(
        args.itemId,
        args.title ? `${args.title}.html` : filename,
        resp.responseText,
      );

      return {
        success: true,
        itemId: args.itemId,
        attachmentId,
        url: args.url,
        mode: "fullHtml",
        size: resp.responseText.length,
      };
    }

    // Default: Zotero's built-in snapshot (may strip content)
    const attachment = await (Zotero as any).Attachments.importFromURL({
      url: args.url,
      parentItemID: args.itemId,
      contentType: "text/html",
      title: args.title,
    });

    return {
      success: true,
      itemId: args.itemId,
      attachmentId: attachment?.id,
      url: args.url,
      mode: "zotero-snapshot",
    };
  },
};

export default handlers;

/**
 * Download a PDF with custom HTTP headers (e.g., TDM API auth) and attach to item.
 * Uses Zotero.HTTP.download() for streaming + Zotero.Attachments.importFromFile().
 */
async function downloadWithHeaders(
  url: string,
  headers: Record<string, string>,
  parentItemID: number,
): Promise<any> {
  const tmpDir = (Zotero as any).getTempDirectory();
  const tmpFile = tmpDir.clone();
  tmpFile.append(`tdm-${Date.now()}.pdf`);

  try {
    await Zotero.HTTP.download(url, tmpFile.path, {
      headers: { ...headers, ...LEADERO_HTTP_HEADERS },
      timeout: 60000,
    } as any);

    // Validate PDF signature (Zotero.HTTP.download does not check Content-Type)
    const sample = await Zotero.File.getContentsAsync(tmpFile.path, null, 5);
    if (!sample || !sample.startsWith("%PDF-")) {
      throw new Error("TDM response is not a valid PDF");
    }

    const attachment = await Zotero.Attachments.importFromFile({
      file: tmpFile,
      parentItemID,
    });

    return attachment;
  } finally {
    try {
      if (tmpFile.exists()) tmpFile.remove(false);
    } catch (e) {       Zotero.debug("[Leadero] pdf: " + e);  /* cleanup failure non-critical */ }
  }
}

/**
 * Translate Zotero BrowserRequest captcha-related errors into user-friendly messages.
 */
function translateCaptchaError(e: any): string {
  const msg = toErrorMessage(e, "");
  if (msg.includes("User closed the viewer")) {
    return "Download cancelled: verification was not completed";
  }
  if (msg.includes("timed out")) {
    return "Download failed: verification timed out";
  }
  if (msg.includes("not a supported type")) {
    return "Downloaded content is not a valid PDF (possible bot protection)";
  }
  return msg || "Download failed";
}
