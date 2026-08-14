/**
 * Text similarity utility for memory deduplication and search.
 *
 * Uses Jaccard similarity on word-level n-gram sets for robust
 * comparison of short-to-medium text fragments (facts, observations).
 */

/**
 * Tokenize text into a set of lowercase word bigrams.
 * Falls back to unigrams for very short texts.
 * CJK characters are extracted as overlapping 2-char bigrams.
 *
 * Exported so citation-verification and other similarity scorers can reuse
 * the same CJK-aware tokenizer instead of each rolling their own (broken)
 * whitespace-only splitter.
 */
export function tokenize(text: string): Set<string> {
  const tokens = new Set<string>();

  // Latin words: split by whitespace/punctuation
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);
  for (const w of words) tokens.add(w);

  // CJK: extract overlapping 2-char bigrams
  const cjk = text.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g, "");
  for (let i = 0; i < cjk.length - 1; i++) {
    tokens.add(cjk.slice(i, i + 2));
  }
  // Single trailing CJK char
  if (cjk.length === 1) tokens.add(cjk);

  if (tokens.size < 3) {
    return tokens;
  }

  // For longer texts, use bigrams for Latin words
  const bigrams = new Set(tokens);
  for (let i = 0; i < words.length - 1; i++) {
    bigrams.add(`${words[i]} ${words[i + 1]}`);
  }
  return bigrams;
}

/**
 * Compute similarity between two texts, returning a value in [0, 1].
 *
 * Uses Jaccard index on bigram sets: |A ∩ B| / |A ∪ B|.
 * Returns 0 if either text is empty.
 */
export function textSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;

  const setA = tokenize(a);
  const setB = tokenize(b);

  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }

  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}
