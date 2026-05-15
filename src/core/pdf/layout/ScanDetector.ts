/**
 * ScanDetector — Identify scanned/image-based PDF pages.
 *
 * Detects pages that are primarily raster images rather than
 * vector text, using two signals:
 * 1. Text density: very few characters relative to page area
 * 2. Image operator density: large paintImageXObject operations
 *    covering a significant portion of the page
 *
 * Detected scan pages are flagged in the analysis IR, enabling
 * the AI agent to route them to vision-based OCR when needed.
 *
 * Note: Full OCR (Tesseract.js) is NOT viable in Zotero's
 * SpiderMonkey environment due to lack of Canvas API. Instead,
 * scan pages are detected and marked for vision AI fallback.
 */

import type { PdfTextBlock } from "../PdfIR";

// ─── Configuration ───────────────────────────────────────────────────

const MIN_TEXT_DENSITY = 0.001; // Characters per PDF point² (very low = scanned)
const MIN_TEXT_BLOCKS = 5; // Fewer than this suggests no real text
const MIN_TEXT_CHARS = 100; // Fewer than 100 chars on a page is suspicious
const LARGE_IMAGE_AREA_RATIO = 0.5; // Image covers >50% of page → likely scan

// ─── Public API ──────────────────────────────────────────────────────

export interface ScanDetectionResult {
  isScanned: boolean;
  confidence: number; // 0–1
  signals: {
    lowTextDensity: boolean;
    fewTextBlocks: boolean;
    lowCharCount: boolean;
    hasLargeImage: boolean;
  };
}

/**
 * Detect if a page is likely a scanned image.
 *
 * @param textBlocks - Text blocks extracted from the page
 * @param pageWidth - Page width in PDF points
 * @param pageHeight - Page height in PDF points
 * @param imageAreas - Areas of large images detected via operator list (optional)
 */
export function detectScanPage(
  textBlocks: PdfTextBlock[],
  pageWidth: number,
  pageHeight: number,
  imageAreas?: Array<{ width: number; height: number }>,
): ScanDetectionResult {
  const pageArea = pageWidth * pageHeight;
  const totalChars = textBlocks.reduce((sum, b) => sum + b.text.length, 0);
  const textDensity = pageArea > 0 ? totalChars / pageArea : 0;

  // Signal 1: Text density
  const lowTextDensity = textDensity < MIN_TEXT_DENSITY;

  // Signal 2: Few text blocks
  const fewTextBlocks = textBlocks.length < MIN_TEXT_BLOCKS;

  // Signal 3: Low character count
  const lowCharCount = totalChars < MIN_TEXT_CHARS;

  // Signal 4: Large image present
  const hasLargeImage = imageAreas
    ? imageAreas.some((img) => {
        const imgArea = img.width * img.height;
        return imgArea / pageArea > LARGE_IMAGE_AREA_RATIO;
      })
    : false;

  // Fusion: 2+ signals → scanned
  const signalCount = [lowTextDensity, fewTextBlocks, lowCharCount, hasLargeImage]
    .filter(Boolean).length;

  const isScanned = signalCount >= 2;

  // Confidence: more signals = higher confidence
  let confidence = 0;
  if (signalCount >= 3) confidence = 0.9;
  else if (signalCount === 2) confidence = 0.7;
  else if (signalCount === 1) confidence = 0.3;

  return {
    isScanned,
    confidence,
    signals: {
      lowTextDensity,
      fewTextBlocks,
      lowCharCount,
      hasLargeImage,
    },
  };
}
