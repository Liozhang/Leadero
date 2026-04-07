/**
 * Keyword Extractor Atomic Capability
 *
 * Extract keywords/keyphrases from text using statistical methods.
 * Zero-cost - no AI required. Uses TF-IDF-like scoring.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

export interface ExtractedKeyword {
  keyword: string;
  score: number; // 0-1 normalized score
  frequency: number;
}

/**
 * Common English stopwords to filter out.
 */
const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for",
  "of", "with", "by", "from", "as", "is", "was", "are", "were", "be",
  "been", "being", "have", "has", "had", "do", "does", "did", "will",
  "would", "should", "could", "may", "might", "must", "this", "that",
  "these", "those", "i", "you", "he", "she", "it", "we", "they",
  "what", "which", "who", "whom", "whose", "where", "when", "why", "how",
  "all", "each", "every", "both", "few", "more", "most", "other", "some",
  "such", "no", "nor", "not", "only", "own", "same", "so", "than", "too",
  "very", "just", "can", "will", "should", "now", "also", "thus", "however",
  // Academic paper common words
  "paper", "study", "research", "method", "result", "conclusion", "introduction",
  "background", "related", "work", "discussion", "analysis", "experiment",
  "data", "model", "approach", "propose", "present", "show", "demonstrate",
  // Chinese stopwords
  "的", "了", "在", "是", "和", "与", "等", "这", "那", "其", "其中",
  "我们", "本文", "本文中", "这篇", "研究", "方法", "结果", "讨论",
]);

/**
 * Extract candidate phrases (n-grams) from text.
 *
 * Simple n-gram extraction: sequences of 1-3 words.
 * Filters out short phrases and stopwords.
 *
 * @param text - Input text
 * @param maxN - Maximum n-gram size (default: 3)
 * @returns Map of phrase → frequency count
 */
function extractNgrams(text: string, maxN: number = 3): Map<string, number> {
  const frequencies = new Map<string, number>();

  // Normalize: lowercase, replace non-word with space
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  const words = normalized.split(" ").filter(w => w.length > 1 && !STOPWORDS.has(w));

  // Extract n-grams
  for (let n = 1; n <= maxN; n++) {
    for (let i = 0; i <= words.length - n; i++) {
      const phrase = words.slice(i, i + n).join(" ");
      // Skip if any word is a stopword
      const phraseWords = phrase.split(" ");
      if (phraseWords.some(w => STOPWORDS.has(w))) continue;
      // Skip very short phrases
      if (phrase.length < 4) continue;

      frequencies.set(phrase, (frequencies.get(phrase) || 0) + 1);
    }
  }

  return frequencies;
}

/**
 * Calculate phrase score using a simplified TF-IDF-like formula.
 *
 * Score = frequency * (1 + log(phraseLength))
 * Longer phrases get slight boost (they're more specific).
 *
 * @param frequencies - Phrase → frequency map
 * @returns Array of keywords with scores, sorted by score descending
 */
function scorePhrases(frequencies: Map<string, number>): ExtractedKeyword[] {
  const maxFreq = Math.max(...Array.from(frequencies.values()), 1);

  const scored: ExtractedKeyword[] = [];
  for (const [phrase, freq] of frequencies) {
    // Normalize frequency 0-1
    const normalizedFreq = freq / maxFreq;

    // Length bonus: longer phrases are more specific
    const lengthBonus = 1 + Math.log10(phrase.split(" ").length);

    const score = Math.min(normalizedFreq * lengthBonus, 1);

    scored.push({
      keyword: phrase,
      score,
      frequency: freq,
    });
  }

  return scored.sort((a, b) => b.score - a.score);
}

/**
 * Extract keywords from text using statistical n-gram analysis.
 *
 * This is a zero-cost alternative to AI-based keyword extraction.
 * Works well for academic papers with distinct terminology.
 *
 * @param text - Input text (paper abstract, full text, etc.)
 * @param maxKeywords - Maximum keywords to return (default: 10)
 * @param minScore - Minimum score threshold (default: 0.1)
 * @returns Ranked list of extracted keywords
 *
 * @example
 * ```ts
 * const keywords = extractKeywords("Deep learning has revolutionized NLP...", 5);
 * // → [{ keyword: "deep learning", score: 0.95, frequency: 3 }, ...]
 * ```
 */
export function extractKeywords(
  text: string,
  maxKeywords: number = 10,
  minScore: number = 0.1
): ExtractedKeyword[] {
  if (!text || text.trim().length < 50) {
    return [];
  }

  // Limit text length for performance (first 10K chars is enough for keywords)
  const limitedText = text.slice(0, 10000);

  const frequencies = extractNgrams(limitedText);
  const scored = scorePhrases(frequencies);

  return scored
    .filter(k => k.score >= minScore)
    .slice(0, maxKeywords);
}

/**
 * Extract domain-specific keywords from a paper.
 *
 * Enhanced version that uses the abstract + title with higher weight.
 *
 * @param title - Paper title
 * @param abstract - Paper abstract
 * @param fullText - Optional full text (for additional context)
 * @param maxKeywords - Max keywords to return
 * @returns Ranked keywords with title+abstract emphasis
 */
export function extractPaperKeywords(
  title: string,
  abstract: string,
  fullText?: string,
  maxKeywords: number = 8
): ExtractedKeyword[] {
  // Weight title 3x, abstract 2x, full text 1x
  const combined = `${title} `.repeat(3) + `${abstract} `.repeat(2) + (fullText || "");

  return extractKeywords(combined, maxKeywords, 0.15);
}

/**
 * Calculate keyword relevance score between text and keywords.
 *
 * @param text - Text to score
 * @param keywords - Keyword list
 * @returns Relevance score 0-1
 */
export function scoreKeywordRelevance(
  text: string,
  keywords: string[]
): number {
  if (!text || keywords.length === 0) return 0;

  const lowerText = text.toLowerCase();
  let matches = 0;

  for (const kw of keywords) {
    if (lowerText.includes(kw.toLowerCase())) {
      matches++;
    }
  }

  return matches / keywords.length;
}
