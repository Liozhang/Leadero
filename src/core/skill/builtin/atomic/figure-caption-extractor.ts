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
 * Covers: "Figure 1:", "Fig. 2.", "FIGURE 3 —", Chinese "图 1：", "图1."
 */
const FIGURE_PATTERNS = [
  // English: Figure 1, Fig. 2, FIG. 3 — supports multi-line captions
  /(?:^|\n)(?:Fig(?:ure)?\.?\s*\d+[a-zA-Z]?)[\.\s\—\–\-]\s*([\s\S]+?)(?=\n\n|\n(?:Fig|Figure|Table)|$)/gi,
  // Chinese figure captions (e.g. 图 1, 图二) — supports multi-line captions
  /(?:^|\n)图\s*\d+[a-zA-Z]?[\.\：\:\]\s]\s*([\s\S]+?)(?=\n\n|\n图|$)/gi,
  // Alternative: [Figure 1] caption — supports multi-line captions
  /(?:^|\n)\[?(?:Fig(?:ure)?\.?\s*\d+[a-zA-Z]?)\]?[\.\s\—\–\-]?\s*([\s\S]+?)(?=\n\n|\n(?:Fig|Figure)|$)/gi,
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
  const seenPositions = new Set<number>();

  for (const pattern of FIGURE_PATTERNS) {
    pattern.lastIndex = 0; // Reset regex state
    let match;
    while ((match = pattern.exec(pageText)) !== null) {
      // Deduplicate by start position — overlapping patterns may match same caption
      if (seenPositions.has(match.index)) continue;
      seenPositions.add(match.index);

      const fullMatch = match[0];
      const rawCaption = match[1].trim();

      // Truncate multi-line captions at ~500 chars to avoid runaway matches
      const captionText = rawCaption.length > 500
        ? rawCaption.slice(0, 500).trim()
        : rawCaption;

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

  // Consume captions in order — each image gets the next caption on its page
  return imagePageNumbers.map((pageNum) => {
    const caps = pageCaptions.get(pageNum);
    return caps && caps.length > 0 ? caps.shift()! : null;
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
