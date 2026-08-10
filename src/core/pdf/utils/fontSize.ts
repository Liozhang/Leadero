import type { PdfPageAnalysis } from "../PdfIR";

/**
 * Estimate body font size across all pages for heading classification.
 *
 * Two-pass approach to avoid heading bias:
 * 1. First pass: collect all font sizes (length-weighted) and compute median
 * 2. Second pass: only include blocks within 1.5x of median for weighted mode
 *    (excludes headings which are typically >1.5x body size)
 *
 * Shared by PdfAnalyzerPipeline and SectionTreeBuilder.
 *
 * Note: ReferenceExtractor intentionally uses a different non-weighted variant
 * and does NOT use this function.
 */
export function computeGlobalBodyFontSize(pages: PdfPageAnalysis[]): number {
  // Collect all font sizes for median computation
  const allSizes: number[] = [];
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      for (let i = 0; i < weight; i++) {
        allSizes.push(rounded);
      }
    }
  }

  if (allSizes.length === 0) return 10;

  // Compute median
  allSizes.sort((a, b) => a - b);
  const mid = Math.floor(allSizes.length / 2);
  const median = allSizes.length % 2 !== 0
    ? allSizes[mid]
    : (allSizes[mid - 1] + allSizes[mid]) / 2;

  // Second pass: weighted mode, excluding sizes > 1.5x median (likely headings)
  const upperBound = median * 1.5;
  const sizeCounts = new Map<number, number>();
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      if (rounded > upperBound) continue; // Skip likely headings
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      sizeCounts.set(rounded, (sizeCounts.get(rounded) ?? 0) + weight);
    }
  }

  if (sizeCounts.size === 0) return median; // Fallback to median if all filtered

  let bestSize = 10;
  let bestCount = 0;
  for (const [size, count] of sizeCounts) {
    if (count > bestCount) {
      bestCount = count;
      bestSize = size;
    }
  }
  return bestSize;
}
