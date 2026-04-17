/**
 * Text similarity utility for memory deduplication and search.
 *
 * Uses Jaccard similarity on word-level n-gram sets for robust
 * comparison of short-to-medium text fragments (facts, observations).
 */

/**
 * Tokenize text into a set of lowercase word bigrams.
 * Falls back to unigrams for very short texts.
 */
function tokenize(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1);

  if (words.length < 3) {
    return new Set(words);
  }

  const bigrams = new Set<string>();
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
