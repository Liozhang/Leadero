/**
 * Figure Caption Extractor Atomic Capability
 *
 * Extract figure captions from PDF text using regex heuristics.
 * Zero-cost extraction - no AI required.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

export interface ExtractedCaption {
  /** Figure label/number (e.g., "Figure 1", "Fig. 2") */
  label: string;
  /** Full caption text */
  caption: string;
  /** Page number where found */
  pageNumber: number;
  /** Starting character position in page text */
  startPos: number;
}

/**
 * Regex patterns for figure caption detection across different formats.
 * Covers: "Figure 1:", "Fig. 2.", "FIGURE 3 —", "图 1：", "图1."
 */
const FIGURE_PATTERNS = [
  // English: Figure 1, Fig. 2, FIG. 3
  /(?:^|\n)(?:Fig(?:ure)?\.?\s*\d+[a-zA-Z]?)[\.\s\—\–\-]\s*(.+?)(?=\n\n|\n(?:Fig|Figure|Table)|$)/gi,
  // Chinese: 图 1, 图1, 图二
  /(?:^|\n)图\s*\d+[a-zA-Z]?[\.\：\:\]\s]\s*(.+?)(?=\n\n|\n图|$)/gi,
  // Alternative: [Figure 1] caption
  /(?:^|\n)\[?(?:Fig(?:ure)?\.?\s*\d+[a-zA-Z]?)\]?[\.\s\—\–\-]?\s*(.+?)(?=\n\n|\n(?:Fig|Figure)|$)/gi,
];

/**
 * Extract figure captions from PDF text content.
 *
 * Uses multiple regex patterns to catch various caption formats.
 * Captions are matched per-page for better figure-image association later.
 *
 * @param pageText - Text content of a single page
 * @param pageNumber - Page number (1-indexed)
 * @returns Array of extracted captions with positions
 */
export function extractCaptionsFromPage(
  pageText: string,
  pageNumber: number
): ExtractedCaption[] {
  const captions: ExtractedCaption[] = [];

  for (const pattern of FIGURE_PATTERNS) {
    pattern.lastIndex = 0; // Reset regex state
    let match;
    while ((match = pattern.exec(pageText)) !== null) {
      const fullMatch = match[0];
      const captionText = match[1].trim();

      // Extract label (Figure 1, Fig. 2, etc.)
      const labelMatch = fullMatch.match(/(Fig(?:ure)?\.?\s*\d+[a-zA-Z]?|图\s*\d+[a-zA-Z]?)/i);
      const label = labelMatch ? labelMatch[0] : `Figure ${captions.length + 1}`;

      captions.push({
        label,
        caption: captionText,
        pageNumber,
        startPos: match.index,
      });
    }
  }

  // Sort by position in text
  captions.sort((a, b) => a.startPos - b.startPos);

  return captions;
}

/**
 * Extract captions from full document text (split by pages).
 *
 * @param pageTexts - Array of page text contents
 * @returns All captions with page numbers
 */
export function extractAllCaptions(pageTexts: string[]): ExtractedCaption[] {
  const allCaptions: ExtractedCaption[] = [];

  for (let i = 0; i < pageTexts.length; i++) {
    const pageNumber = i + 1;
    const captions = extractCaptionsFromPage(pageTexts[i], pageNumber);
    allCaptions.push(...captions);
  }

  return allCaptions;
}

/**
 * Match extracted captions to images based on page proximity.
 *
 * Simple heuristic: if caption and image are on same page, they're matched.
 * Future enhancement: use caption label numbers to match figure numbers in image alt-text.
 *
 * @param captions - Extracted figure captions
 * @param imagePageNumbers - Page numbers where images were found (1-indexed array)
 * @returns Mapping: image index → caption (or null if no caption on that page)
 */
export function matchCaptionsToImages(
  captions: ExtractedCaption[],
  imagePageNumbers: number[]
): (ExtractedCaption | null)[] {
  const pageCaptions: Map<number, ExtractedCaption[]> = new Map();

  for (const cap of captions) {
    const list = pageCaptions.get(cap.pageNumber) || [];
    list.push(cap);
    pageCaptions.set(cap.pageNumber, list);
  }

  return imagePageNumbers.map((pageNum) => {
    const caps = pageCaptions.get(pageNum);
    return caps && caps.length > 0 ? caps[0] : null; // Return first caption on page
  });
}

/**
 * Clean caption text - remove trailing punctuation, normalize whitespace.
 */
export function cleanCaption(text: string): string {
  return text
    .replace(/[\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[\.\;\:\,]+$/, "")
    .trim();
}
