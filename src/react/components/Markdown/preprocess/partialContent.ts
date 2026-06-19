/**
 * Partial content preprocessing — heuristically fix incomplete markdown during
 * streaming so react-markdown doesn't choke on unclosed delimiters.
 *
 * Extracted from MarkdownRenderer.tsx.
 */

/**
 * Heuristically fix incomplete markdown during streaming.
 * - Close unclosed bold (**), italic (*), inline code (`)
 * - Strip trailing incomplete fenced code blocks
 * - Close unclosed $$ math delimiters
 */
export function processPartialContent(text: string): string {
  if (!text) return text;
  let result = text;

  // Strip trailing incomplete fenced code block (opened ``` but not closed)
  const lastFence = result.lastIndexOf('```');
  if (lastFence !== -1) {
    const afterFence = result.slice(lastFence + 3);
    if (!afterFence.includes('```')) {
      result = result.slice(0, lastFence);
    }
  }

  // Close unclosed inline code (`)
  const backtickCount = (result.match(/(?<!`)`(?!`)/g) || []).length;
  if (backtickCount % 2 !== 0) {
    result += '`';
  }

  // Close unclosed $$ math
  const doubleDollarCount = (result.match(/\$\$/g) || []).length;
  if (doubleDollarCount % 2 !== 0) {
    result += '$$';
  }

  // Close unclosed ** (bold)
  const boldCount = (result.match(/\*\*/g) || []).length;
  if (boldCount % 2 !== 0) {
    result += '**';
  }

  // Close unclosed single * (italic) — but only odd count after excluding **
  // Simple heuristic: count standalone * not part of **
  const singleStarCount = (result.match(/(?<!\*)\*(?!\*)/g) || []).length;
  if (singleStarCount % 2 !== 0) {
    result += '*';
  }

  return result;
}
