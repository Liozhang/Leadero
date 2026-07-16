/**
 * ZoteroPdfRasterizer — Production PageRasterizer for Zotero.
 *
 * Rasterizes a PDF page to RGB pixels so DocLayout-YOLO can run layout detection.
 * This is the missing production piece referenced by translatePdfLayout.ts's
 * PageRasterizer (Phase 1-2 tests used a PyMuPDF stub; this is the real Zotero impl).
 *
 * ── Why an off-screen iframe? ──
 * Zotero's plugin script runs in a XUL window whose `document` is a XUL document.
 * pdf.js `page.render()` needs a real `CanvasRenderingContext2D`, and HTML canvas
 * is unreliable on a XUL document. The fix is the same pattern DiagramRenderer.ts
 * uses for mermaid: create an XHTML off-screen iframe (a live HTML environment),
 * and create the canvas inside *its* contentDocument. Because this iframe is
 * created by privileged JS with the XHTML namespace, it lives in the privileged
 * realm — no XPCNativeWrapper / wrappedJSObject complications (unlike the reader
 * content iframe, which is a different realm).
 *
 * ── Document reuse ──
 * The PDF is loaded via PdfJsEngine (fake-worker mode, LRU-cached), so repeated
 * rasterization of the same attachment reuses the loaded doc. The canvas/iframe
 * is reused across calls too — created lazily on first rasterize and disposed
 * with dispose().
 *
 * ── Verification status ──
 * pdf.js `page.render()` working under Zotero SpiderMonkey is the one untested
 * integration point flagged in research doc §13.4. This file compiles and the
 * logic mirrors DiagramRenderer's proven iframe pattern, but end-to-end
 * "render → getImageData → detect" must be confirmed via `zotero-plugin test`
 * (see test/rasterize-zotero-integration.spec.js). Node/vitest cannot validate
 * this path because it needs Zotero's document + pdf.js DOM.
 *
 * @module core/pdf/translation/ZoteroPdfRasterizer
 */

import { loadDocument, getPage } from "../PdfJsEngine";
import type { PageRasterizer } from "./translatePdfLayout";

// ─── Off-screen canvas host (shared across rasterize calls) ──────────

interface IframeHost {
  iframe: HTMLIFrameElement;
  doc: Document;
  win: Window;
}

let hostPromise: Promise<IframeHost | null> | null = null;

/**
 * Lazily create (and cache) the off-screen XHTML iframe that hosts our canvas.
 * Mirrors DiagramRenderer._initialize (DiagramRenderer.ts:63-122): off-screen
 * positioning (NOT display:none, to keep layout live), about:blank src.
 */
async function getIframeHost(): Promise<IframeHost | null> {
  if (hostPromise) return hostPromise;

  hostPromise = (async () => {
    // Zotero's main window document (XUL). Fall back to any document we can find.
    const parentDoc =
      (typeof Zotero !== "undefined" && (Zotero as any).getMainWindow?.()?.document) ||
      (typeof document !== "undefined" ? document : null);
    if (!parentDoc) return null;

    const root = parentDoc.documentElement || parentDoc.body;
    if (!root) return null;

    const iframe = parentDoc.createElementNS(
      "http://www.w3.org/1999/xhtml",
      "iframe",
    ) as HTMLIFrameElement;
    iframe.setAttribute("src", "about:blank");
    iframe.setAttribute("id", "leadero-pdf-rasterizer");
    // Off-screen but laid out (display:none would break canvas measurement).
    iframe.style.cssText =
      "position:absolute;top:-9999px;left:-9999px;width:1200px;height:1600px;border:none;";
    root.appendChild(iframe);

    // Wait for the about:blank iframe to be ready.
    await new Promise<void>((resolve) => {
      if (iframe.contentDocument && iframe.contentDocument.readyState) {
        resolve();
        return;
      }
      iframe.addEventListener("load", () => resolve(), { once: true });
    });

    const doc = iframe.contentDocument;
    const win = iframe.contentWindow;
    if (!doc || !win) return null;

    return { iframe, doc, win };
  })();

  return hostPromise;
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Production rasterizer: loads the attachment's PDF via PdfJsEngine, renders the
 * requested page into an off-screen canvas, returns RGB pixels for DocLayout-YOLO.
 *
 * Conforms to PageRasterizer (translatePdfLayout.ts:43). Inject into
 * translatePdfPage({ rasterizePage: zoteroPdfRasterizer, ... }).
 */
export const zoteroPdfRasterizer: PageRasterizer = async ({
  attachmentId,
  pageNum,
  targetWidth,
}) => {
  const host = await getIframeHost();
  if (!host) {
    throw new Error(
      "ZoteroPdfRasterizer: no document available to host a canvas (not running in Zotero?)",
    );
  }

  // Load + get page (PdfJsEngine caches the doc across calls).
  const doc = await loadDocument(attachmentId);
  const page = await getPage(doc, pageNum);

  // Compute viewport at the target pixel width. scale = targetWidth / naturalWidth.
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = targetWidth / baseViewport.width;
  const viewport = page.getViewport({ scale });

  const width = Math.floor(viewport.width);
  const height = Math.floor(viewport.height);

  // Create (or reuse) a canvas sized to the page.
  let canvas = host.doc.getElementById(
    "leadero-raster-canvas",
  ) as HTMLCanvasElement | null;
  if (!canvas) {
    canvas = host.doc.createElement("canvas");
    canvas.id = "leadero-raster-canvas";
    host.doc.body?.appendChild(canvas);
  }
  canvas.width = width;
  canvas.height = height;

  // zotero-types declares getContext as returning nsISupports (XUL document quirk).
  // Inside an XHTML iframe the real value is a standard CanvasRenderingContext2D —
  // assert through any to use the standard canvas API.
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as any;
  if (!ctx) {
    throw new Error("ZoteroPdfRasterizer: failed to get 2d canvas context");
  }

  // White background (PDFs default to transparent → white paper).
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Render. pdf.js returns a RenderTask; await its .promise.
  const renderTask = page.render({ canvasContext: ctx, viewport });
  await renderTask.promise;

  // Extract RGB (drop alpha). getImageData returns RGBA Uint8ClampedArray.
  const imageData = ctx.getImageData(0, 0, width, height) as ImageData;
  const rgba = imageData.data;
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }

  return { rgb, width, height };
};

/**
 * Tear down the off-screen iframe. Call when translation work is done (e.g. on
 * plugin shutdown) to release the hidden canvas/iframe. Safe to call multiple
 * times; subsequent rasterize calls will recreate the host lazily.
 */
export function disposeRasterizer(): void {
  if (hostPromise) {
    hostPromise.then((host) => {
      if (host) {
        try {
          host.iframe.remove();
        } catch {
          /* best-effort */
        }
      }
    });
    hostPromise = null;
  }
}
