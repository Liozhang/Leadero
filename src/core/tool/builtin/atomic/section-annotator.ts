/**
 * Section Annotator — Key sentence extraction and coordinate estimation.
 *
 * Pure computation module (no Zotero API dependencies).
 * Used by auto-annotate-sections and batch-annotate-comments handlers.
 */

// Heuristic signals for important sentences
const CLAIM_SIGNALS = [
  "we find", "we found", "we show", "we demonstrate", "we propose",
  "results show", "results indicate", "results suggest", "our results",
  "significantly", "notably", "importantly", "surprisingly",
  "we conclude", "we argue", "we claim", "we hypothesize",
  "evidence suggests", "findings reveal", "data indicates",
  "in contrast", "however", "nevertheless", "on the other hand",
  "we define", "defined as", "refers to", "is characterized by",
];

const DEFINITION_SIGNALS = [
  "is defined as", "we define", "refers to", "denotes",
  "is characterized by", "can be described as", "is known as",
];

/**
 * Split text into sentences using punctuation-based heuristics.
 */
function splitSentences(text: string): string[] {
  const raw = text
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const sentences: string[] = [];
  let current = "";

  for (let i = 0; i < raw.length; i++) {
    current += raw[i];
    const char = raw[i];

    if (char === "." || char === "!" || char === "?") {
      // Check if this is likely a sentence end (not an abbreviation)
      const nextChar = raw[i + 1];
      if (!nextChar || nextChar === " " || nextChar === "\n") {
        const trimmed = current.trim();
        if (trimmed.length > 15 && trimmed.split(/\s+/).length >= 4) {
          sentences.push(trimmed);
        }
        current = "";
      }
    }
  }

  // Handle remaining text
  const remaining = current.trim();
  if (remaining.length > 15 && remaining.split(/\s+/).length >= 4) {
    sentences.push(remaining);
  }

  return sentences;
}

/**
 * Score a sentence for importance using multiple heuristics.
 */
function scoreSentence(sentence: string, index: number, total: number): number {
  let score = 0;
  const lower = sentence.toLowerCase();

  // 1. Claim/methodology signals (+2 each)
  for (const signal of CLAIM_SIGNALS) {
    if (lower.includes(signal)) score += 2;
  }

  // 2. Position bonus: first and last sentences of a section are often important
  if (index === 0) score += 1.5;
  if (index === total - 1) score += 1.0;
  if (index <= 2) score += 0.5;

  // 3. Length preference: medium-length sentences (15-50 words)
  const wordCount = sentence.split(/\s+/).length;
  if (wordCount >= 15 && wordCount <= 50) score += 1.0;
  else if (wordCount >= 8 && wordCount <= 80) score += 0.3;

  // 4. Citation context: sentences near citations are often key claims
  if (/\(\d{4}\)/.test(sentence) || /\[[\d,]+\]/.test(sentence)) score += 0.5;

  // 5. Numerical evidence: sentences with specific numbers/stats
  if (/\d+\.?\d*%/.test(sentence) || /p\s*[<>=]\s*0\.0\d/.test(sentence)) score += 1.0;

  // 6. Negation/contrast signals
  if (/^(however|but|in contrast|nevertheless|conversely)/i.test(sentence)) score += 0.5;

  return score;
}

/**
 * Extract key sentences from text using heuristic scoring.
 *
 * Strategies:
 * - "key-sentences": General important sentences (default)
 * - "key-claims": Research claims and findings
 * - "definitions": Term definitions and conceptual statements
 * - "all-important": All sentences scoring above threshold
 */
export function findKeySentences(
  text: string,
  maxSentences: number = 5,
  strategy: "key-sentences" | "key-claims" | "definitions" | "all-important" = "key-sentences",
): Array<{ text: string; score: number }> {
  const sentences = splitSentences(text);
  if (sentences.length === 0) return [];

  const scored = sentences.map((s, i) => ({
    text: s,
    score: scoreSentence(s, i, sentences.length),
  }));

  if (strategy === "definitions") {
    const defScored = scored.map(s => {
      const lower = s.text.toLowerCase();
      for (const signal of DEFINITION_SIGNALS) {
        if (lower.includes(signal)) s.score += 5;
      }
      return s;
    });
    defScored.sort((a, b) => b.score - a.score);
    return defScored.slice(0, maxSentences).filter(s => s.score > 1);
  }

  if (strategy === "key-claims") {
    const claimScored = scored.map(s => {
      const lower = s.text.toLowerCase();
      for (const signal of CLAIM_SIGNALS.slice(0, 14)) {
        if (lower.includes(signal)) s.score += 3;
      }
      return s;
    });
    claimScored.sort((a, b) => b.score - a.score);
    return claimScored.slice(0, maxSentences).filter(s => s.score > 1);
  }

  if (strategy === "all-important") {
    scored.sort((a, b) => b.score - a.score);
    return scored.filter(s => s.score > 2);
  }

  // Default: key-sentences
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxSentences);
}
