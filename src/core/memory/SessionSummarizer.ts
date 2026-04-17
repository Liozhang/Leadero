/**
 * Session Summarizer — generates concise summaries from chat transcripts.
 *
 * Placeholder implementation that extracts key phrases heuristically.
 * Can be upgraded to AI-based summarization later.
 */

export interface SessionSummary {
  summary: string;
  topics: string[];
}

/**
 * Summarize a chat transcript into a concise summary and topic list.
 *
 * @param transcript - The full text of the chat session
 * @returns Summary with topics
 */
export async function summarize(transcript: string): Promise<SessionSummary> {
  if (!transcript || transcript.trim().length === 0) {
    return { summary: "", topics: [] };
  }

  // Heuristic summary: extract first ~200 chars and add truncation marker
  const firstParagraph = transcript.split("\n\n")[0] || "";
  const summary = firstParagraph.length > 300
    ? firstParagraph.slice(0, 300) + "..."
    : firstParagraph;

  // Extract topics from frequent meaningful words
  const words = transcript
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 4);

  const freq: Map<string, number> = new Map();
  for (const word of words) {
    freq.set(word, (freq.get(word) || 0) + 1);
  }

  const stopwords = new Set([
    "about", "after", "again", "could", "every", "first",
    "their", "there", "these", "think", "those", "through",
    "under", "would", "paper", "research", "please", "which",
    "where", "other", "being", "since", "using", "being",
  ]);

  const topics = Array.from(freq.entries())
    .filter(([w, c]) => c >= 2 && !stopwords.has(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([w]) => w);

  return { summary, topics };
}

export const SessionSummarizer = { summarize };
export default SessionSummarizer;
