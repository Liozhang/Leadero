/**
 * ZoteroPdfRasterizer — Production PageRasterizer for Zotero.
 *
 * Rasterizes a PDF page to RGB pixels so DocLayout-YOLO can run layout detection.
 *
 * ── Why reuse the reader's pdf.js (not import our own)? ──
 * Phase 2 first tried path C (off-screen XHTML iframe + our own PdfJsEngine import).
 * Real-Zotero testing (2026-07-17) disproved it: pdf.js's main AND legacy bundles
 * reference `DOMMatrix` at module init (`new DOMMatrix(...)`, `multiplyByDOMMatrix`),
 * and Zotero's SpiderMonkey main thread (XUL/privileged realm) does NOT provide
 * DOMMatrix. So `import("pdfjs-dist")` throws `ReferenceError: DOMMatrix is not
 * defined` before any rendering happens. The off-screen iframe shares the same
 * privileged realm, so it lacks DOMMatrix too — canvas works there, but pdf.js init
 * does not. (See research doc §12.12 + .scaffold/rasterize-diag.txt.)
 *
 * The reader's content iframe, however, IS a standard HTML realm with the full Web
 * API (including DOMMatrix), and Zotero has already successfully loaded pdf.js
 * there as `PDFViewerApplication`. So we reuse that live pdf.js instance: reach into
 * the reader's wrappedJSObject, get its pdfDocument, render the page into a canvas
 * created IN the reader realm, and read back pixels.
 *
 * ── Cross-realm mechanics ──
 * The render function must execute inside the reader content realm (where pdf.js +
 * DOMMatrix live). We inject it via ChromeUtils.exportFunction onto the reader's
 * window, call it, and let the structured-clone of the returned Uint8Array cross
 * back to the privileged realm automatically. This mirrors how zotero-hjfy-split-
 * reader reaches PDFViewerApplication (splitView.ts:2557-2571) and how Leadero's
 * useReaderTextSelection accesses _iframeWindow.
 *
 * ── Constraint ──
 * Requires the PDF to be open in a reader tab. Caller must ensure the reader is
 * open (Zotero.Reader.open + wait) before invoking. Background/batch translation of
 * a non-open PDF would need to open it first.
 *
 * @module core/pdf/translation/ZoteroPdfRasterizer
 */

import type { PageRasterizer } from "./translatePdfLayout";

// ─── Reader access (mirrors useReaderTextSelection.ts:81 + splitView.ts:2557) ──

/**
 * Find the reader instance for a given attachment. Searches Zotero.Reader._readers
 * for one whose underlying item matches attachmentId.
 */
function findReaderForAttachment(attachmentId: number): any {
  const readers = (Zotero as any).Reader?.getReaders?.() ||
    (Zotero as any).Reader?._readers ||
    [];
  for (const r of readers) {
    try {
      // Reader instances expose the attachment item id via _itemID / itemID / _attachmentId
      const id = r._itemID ?? r.itemID ?? r._attachmentId ?? r.attachmentID;
      if (id === attachmentId) return r;
    } catch {
      /* skip */
    }
  }
  return null;
}

/**
 * Get the reader iframe's contentWindow (content realm), unwrapped so we can use
 * its real properties (PDFViewerApplication etc.).
 */
function getReaderIframeWin(reader: any): any {
  const internal = reader?._internalReader ?? reader;
  const primaryView = internal?._primaryView;
  const iframe = primaryView?._iframe ?? primaryView?._iframeWindow;
  const iframeWin = iframe?.contentWindow ?? iframe;
  if (!iframeWin) return null;
  // Unwrap XPCNativeWrapper to access content-realm globals directly.
  return iframeWin.wrappedJSObject || iframeWin;
}

// ─── The render function injected into the reader realm ──
//
// Defined as a string so it can be evaluated inside the reader's contentWindow,
// where pdf.js + DOMMatrix + canvas all exist. It uses the live PDFViewerApplication
// to fetch the page, renders into a fresh canvas, and returns {rgb, width, height}
// as plain structured-cloneable data.
const RENDER_FN_SOURCE = `
(function(pageNum, targetWidth) {
  const app = window.PDFViewerApplication;
  if (!app || !app.pdfViewer) {
    throw new Error("PDFViewerApplication not ready in reader iframe");
  }
  const pdfDocument = app.pdfViewer.pdfDocument || (app.pdfDocument);
  if (!pdfDocument) {
    throw new Error("reader has no pdfDocument loaded");
  }
  return pdfDocument.getPage(pageNum).then(function(page) {
    const baseVp = page.getViewport({ scale: 1 });
    const scale = targetWidth / baseVp.width;
    const viewport = page.getViewport({ scale: scale });
    const w = Math.floor(viewport.width);
    const h = Math.floor(viewport.height);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {
      const imageData = ctx.getImageData(0, 0, w, h).data;
      // Drop alpha: RGBA → RGB
      const rgb = new Uint8Array(w * h * 3);
      for (let i = 0, j = 0; i < imageData.length; i += 4, j += 3) {
        rgb[j] = imageData[i];
        rgb[j + 1] = imageData[i + 1];
        rgb[j + 2] = imageData[i + 2];
      }
      return { rgb: rgb, width: w, height: h };
    });
  });
})
`;

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Production rasterizer: reuse the reader's live pdf.js to render a page.
 *
 * Conforms to PageRasterizer (translatePdfLayout.ts:43). Requires the PDF to be
 * open in a reader tab (caller ensures via Zotero.Reader.open + wait).
 */
export const zoteroPdfRasterizer: PageRasterizer = async ({
  attachmentId,
  pageNum,
  targetWidth,
}) => {
  const reader = findReaderForAttachment(attachmentId);
  if (!reader) {
    throw new Error(
      `ZoteroPdfRasterizer: no open reader for attachment ${attachmentId}. ` +
        `Open it in the reader first (Zotero.Reader.open).`,
    );
  }

  const iframeWin = getReaderIframeWin(reader);
  if (!iframeWin) {
    throw new Error("ZoteroPdfRasterizer: reader has no iframe contentWindow");
  }

  // Evaluate the render fn inside the reader content realm so it picks up that
  // realm's DOMMatrix, canvas, and the live PDFViewerApplication. Using the
  // unwrapped window's Function constructor keeps execution in the content realm.
  const factory = iframeWin.eval(RENDER_FN_SOURCE);
  if (typeof factory !== "function") {
    throw new Error("ZoteroPdfRasterizer: failed to define render fn in reader realm");
  }

  // Call it — the returned promise resolves in the content realm; awaiting it from
  // privileged JS works because Promise is cross-realm compatible. The Uint8Array
  // in the result structurally-clones back automatically.
  const result: any = await factory.call(iframeWin, pageNum, targetWidth);
  if (!result || !result.rgb) {
    throw new Error("ZoteroPdfRasterizer: reader render returned no pixels");
  }

  // Copy into a privileged-realm Uint8Array to be safe (avoid lingering content-
  // realm typed-array wrappers in downstream code).
  const rgb = new Uint8Array(result.rgb);
  return { rgb, width: result.width, height: result.height };
};

/**
 * No-op kept for API compatibility (the previous iframe-based impl needed teardown;
 * this impl borrows the reader's iframe and doesn't own one to dispose).
 */
export function disposeRasterizer(): void {
  /* nothing to dispose — reader iframe is owned by Zotero */
}

// ─── Region rasterization (formula-figure OCR path) ──────────────────

/**
 * Render fn for region cropping. Renders the full page to one canvas, then blits
 * the bbox sub-rectangle (PDF user space, y-up) onto a second canvas and returns
 * a PNG data URL. Coordinates are converted from PDF y-up to canvas y-down here.
 *
 * bbox is { x, y, width, height } in PDF points (x=left, y=bottom, y-up), matching
 * the PdfIR BBox + the ODL/odlToAssembly output. The `scale` multiplies PDF points
 * to pixels (e.g. 2 for retina-quality crops fed to a vision model).
 */
const REGION_RENDER_FN_SOURCE = `
(function(pageNum, bx, by, bw, bh, scale) {
  var app = window.PDFViewerApplication;
  if (!app || !app.pdfViewer) {
    throw new Error("PDFViewerApplication not ready in reader iframe");
  }
  var pdfDocument = app.pdfViewer.pdfDocument || app.pdfDocument;
  if (!pdfDocument) throw new Error("reader has no pdfDocument loaded");
  return pdfDocument.getPage(pageNum).then(function(page) {
    var viewport = page.getViewport({ scale: scale });
    var fullW = Math.floor(viewport.width);
    var fullH = Math.floor(viewport.height);
    var full = document.createElement("canvas");
    full.width = fullW; full.height = fullH;
    var fctx = full.getContext("2d");
    fctx.fillStyle = "#ffffff";
    fctx.fillRect(0, 0, fullW, fullH);
    return page.render({ canvasContext: fctx, viewport: viewport }).promise.then(function() {
      // bbox y-up → canvas y-down: top of the box in pixels.
      var sx = Math.max(0, Math.floor(bx * scale));
      var sy = Math.max(0, Math.floor((viewport.height - (by + bh) ) * scale));
      var sw = Math.min(fullW - sx, Math.ceil(bw * scale));
      var sh = Math.min(fullH - sy, Math.ceil(bh * scale));
      if (sw <= 0 || sh <= 0) throw new Error("region crop is empty");
      var crop = document.createElement("canvas");
      crop.width = sw; crop.height = sh;
      var cctx = crop.getContext("2d");
      cctx.fillStyle = "#ffffff";
      cctx.fillRect(0, 0, sw, sh);
      cctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
      return crop.toDataURL("image/png");
    });
  });
})
`;

/** bbox rectangle in PDF user space (points, y-up). */
export interface RegionBBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Rasterize a sub-region of a PDF page to a PNG data URL, for vision-model OCR
 * (e.g. extracting LaTeX from a formula crop). Reuses the reader's live pdf.js,
 * same as the full-page rasterizer. Requires the PDF open in a reader tab.
 *
 * @param scale pixels-per-point (2 = good balance for vision models; higher = sharper
 *   but larger payload). The base viewport scales PDF points → pixels.
 */
export async function rasterizeRegionToDataURL(args: {
  attachmentId: number;
  pageNum: number; // 1-indexed, like the full-page rasterizer
  bbox: RegionBBox;
  scale?: number;
}): Promise<string> {
  const { attachmentId, pageNum, bbox } = args;
  const scale = args.scale ?? 2;

  const reader = findReaderForAttachment(attachmentId);
  if (!reader) {
    throw new Error(
      `rasterizeRegionToDataURL: no open reader for attachment ${attachmentId}.`,
    );
  }
  const iframeWin = getReaderIframeWin(reader);
  if (!iframeWin) {
    throw new Error("rasterizeRegionToDataURL: reader has no iframe contentWindow");
  }

  const factory = iframeWin.eval(REGION_RENDER_FN_SOURCE);
  if (typeof factory !== "function") {
    throw new Error("rasterizeRegionToDataURL: failed to define render fn");
  }

  const dataUrl: string = await factory.call(
    iframeWin,
    pageNum,
    bbox.x,
    bbox.y,
    bbox.width,
    bbox.height,
    scale,
  );
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    throw new Error("rasterizeRegionToDataURL: reader returned no image data URL");
  }
  return dataUrl;
}
