/**
 * PDF Region Screenshot
 *
 * Allows users to select a rectangular region of the current PDF page
 * and capture it as an image for AI analysis.
 */

export interface ScreenshotResult {
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_DIMENSION = 2048;
const MIN_SELECTION = 20;

/**
 * Initiate a screenshot selection on the active PDF reader.
 * Returns a data URL of the selected region, or null if cancelled.
 */
export async function capturePdfRegion(): Promise<ScreenshotResult | null> {
  try {
    const win = Zotero.getMainWindow();
    if (!win) return null;

    const tabID = (win as any).Zotero_Tabs?.selectedID;
    if (!tabID) return null;

    const readerInstance = (Zotero as any).Reader.getByTabID(tabID);
    if (!readerInstance) return null;

    // Get the reader's iframe window for overlay
    const iframeWindow = readerInstance._iframeWindow;
    if (!iframeWindow) return null;

    return new Promise<ScreenshotResult | null>((resolve) => {
      const doc = iframeWindow.document;
      const overlay = doc.createElement("div");
      overlay.style.cssText = "position:fixed;inset:0;z-index:99999;cursor:crosshair;background:transparent;";

      const selectionBox = doc.createElement("div");
      selectionBox.style.cssText = "position:fixed;border:2px solid #0066cc;background:rgba(0,102,204,0.1);display:none;pointer-events:none;z-index:100000;";
      doc.body.appendChild(overlay);
      doc.body.appendChild(selectionBox);

      let startX = 0, startY = 0;
      let isDrawing = false;

      const onMouseDown = (e: MouseEvent) => {
        startX = e.clientX;
        startY = e.clientY;
        isDrawing = true;
        selectionBox.style.display = "block";
        selectionBox.style.left = `${startX}px`;
        selectionBox.style.top = `${startY}px`;
        selectionBox.style.width = "0";
        selectionBox.style.height = "0";
      };

      const onMouseMove = (e: MouseEvent) => {
        if (!isDrawing) return;
        const x = Math.min(startX, e.clientX);
        const y = Math.min(startY, e.clientY);
        const w = Math.abs(e.clientX - startX);
        const h = Math.abs(e.clientY - startY);
        selectionBox.style.left = `${x}px`;
        selectionBox.style.top = `${y}px`;
        selectionBox.style.width = `${w}px`;
        selectionBox.style.height = `${h}px`;
      };

      const onMouseUp = (e: MouseEvent) => {
        isDrawing = false;
        cleanup();

        const x = Math.min(startX, e.clientX);
        const y = Math.min(startY, e.clientY);
        const w = Math.abs(e.clientX - startX);
        const h = Math.abs(e.clientY - startY);

        if (w < MIN_SELECTION || h < MIN_SELECTION) {
          overlay.remove();
          selectionBox.remove();
          resolve(null);
          return;
        }

        // Try to capture the region from the PDF canvas
        try {
          const internalReader = readerInstance._internalReader;
          const pdfViewer = internalReader?._lastView?._iframeWindow?.PDFViewerApplication?.pdfViewer;
          if (pdfViewer) {
            const currentPageView = pdfViewer.getPageView(
              (internalReader._lastView.currentPageNumber || 1) - 1
            );
            if (currentPageView?.canvas) {
              const canvas = currentPageView.canvas;
              const dpr = iframeWindow.devicePixelRatio || 1;
              const cssWidth = canvas.clientWidth;
              const scaleFactor = cssWidth > 0 ? canvas.width / cssWidth : dpr;

              const sx = Math.round((x - canvas.getBoundingClientRect().left) * scaleFactor);
              const sy = Math.round((y - canvas.getBoundingClientRect().top) * scaleFactor);
              const sw = Math.round(w * scaleFactor);
              const sh = Math.round(h * scaleFactor);

              if (sw > 0 && sh > 0) {
                const tempCanvas = doc.createElement("canvas");
                let finalW = sw;
                let finalH = sh;

                if (finalW > MAX_DIMENSION || finalH > MAX_DIMENSION) {
                  const scale = Math.min(MAX_DIMENSION / finalW, MAX_DIMENSION / finalH);
                  finalW = Math.round(finalW * scale);
                  finalH = Math.round(finalH * scale);
                }

                tempCanvas.width = finalW;
                tempCanvas.height = finalH;
                const ctx = tempCanvas.getContext("2d");
                if (ctx) {
                  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, finalW, finalH);

                  let dataUrl: string;
                  try {
                    dataUrl = tempCanvas.toDataURL("image/png");
                  } catch {
                    // Canvas tainted, fallback to JPEG
                    dataUrl = tempCanvas.toDataURL("image/jpeg", 0.88);
                  }

                  overlay.remove();
                  selectionBox.remove();
                  resolve({ dataUrl, width: finalW, height: finalH });
                  return;
                }
              }
            }
          }
        } catch {
          // Canvas capture failed
        }

        overlay.remove();
        selectionBox.remove();
        resolve(null);
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          cleanup();
          overlay.remove();
          selectionBox.remove();
          resolve(null);
        }
      };

      const cleanup = () => {
        doc.removeEventListener("mousedown", onMouseDown);
        doc.removeEventListener("mousemove", onMouseMove);
        doc.removeEventListener("mouseup", onMouseUp);
        doc.removeEventListener("keydown", onKeyDown);
      };

      doc.addEventListener("mousedown", onMouseDown);
      doc.addEventListener("mousemove", onMouseMove);
      doc.addEventListener("mouseup", onMouseUp);
      doc.addEventListener("keydown", onKeyDown);
    });
  } catch {
    return null;
  }
}

/**
 * Check if a PDF Reader tab is currently active (same as PageExtractor).
 */
export function isPdfReaderActive(): boolean {
  try {
    const win = Zotero.getMainWindow();
    if (!win) return false;
    const tabID = (win as any).Zotero_Tabs?.selectedID;
    if (!tabID) return false;
    return !!(Zotero as any).Reader.getByTabID(tabID);
  } catch {
    return false;
  }
}
