/**
 * Session Summarizer — AI-based structured summary generation for chat transcripts.
 *
 * Uses Vercel AI SDK's generateObject with a Zod schema for
 * 10-section session memory summarization in academic context.
 *
 * Falls back to heuristic extraction when AI is unavailable or fails.
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import { z } from "zod";
import { truncate } from "../../utils/truncate";

export interface SessionSummary {
  summary: string;
  topics: string[];
  structured?: StructuredSessionSummary;
}

export interface StructuredSessionSummary {
  title: string;
  summary: string;
  topics: string[];
  researchQuestions: string[];
  papersReferenced: number[];
  keyFindings: string[];
  toolsUsed: string[];
  pendingTasks: string[];
  userPreferences: string[];
  errors: string[];
}

const SummarySchema = z.object({
  title: z.string().max(80).describe("One-line session title"),
  summary: z.string().max(500).describe("2-3 sentence overview of the conversation"),
  topics: z.array(z.string().max(30)).max(5).describe("Key topics discussed"),
  researchQuestions: z.array(z.string().max(200)).max(3).describe("Research questions addressed"),
  papersReferenced: z.array(z.number()).max(10).describe("Zotero item IDs referenced (extract from [[itemId:123]] patterns)"),
  keyFindings: z.array(z.string().max(200)).max(5).describe("Key insights or conclusions from the session"),
  toolsUsed: z.array(z.string().max(50)).max(10).describe("Tool names that were called during the session"),
  pendingTasks: z.array(z.string().max(200)).max(3).describe("Incomplete tasks or follow-ups"),
  userPreferences: z.array(z.string().max(200)).max(3).describe("Observed user preferences worth remembering"),
  errors: z.array(z.string().max(200)).max(3).describe("Notable errors encountered and how they were resolved"),
});

const SYSTEM_PROMPT = `You are a research session summarizer. Analyze the conversation transcript and produce a structured summary.

Rules:
- Be factual and concise — only extract what is explicitly stated in the conversation
- For papersReferenced: extract Zotero item IDs from patterns like [[itemId:123]]
- For researchQuestions: only include questions the user explicitly asked about
- For toolsUsed: use exact tool names as they appear in tool calls
- For pendingTasks: only include tasks the user explicitly asked for but were not completed
- For userPreferences: only include preferences the user explicitly stated (e.g., "I prefer...", "always use...", "don't...")
- For errors: only include errors that were notable and their resolution
- If no evidence exists for a field, return empty array
- Keep total output under 1500 tokens`;

/**
 * Summarize a chat transcript into a concise summary and topic list.
 *
 * Tries AI-based structured extraction first; falls back to heuristic extraction
 * when AI is unavailable or fails.
 *
 * @param transcript - The full text of the chat session
 * @returns Summary with topics, and optionally structured data
 */
export async function summarize(transcript: string): Promise<SessionSummary> {
  if (!transcript || transcript.trim().length === 0) {
    return { summary: "", topics: [] };
  }

  const structured = await extractStructured(transcript);
  if (structured) {
    return {
      summary: structured.summary,
      topics: structured.topics,
      structured,
    };
  }

  return heuristicSummarize(transcript);
}

/** Extract the first top-level JSON object from text by brace matching. */
function extractJsonFromText(text: string): string {
  let depth = 0, start = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{') { if (depth === 0) start = i; depth++; }
    else if (text[i] === '}') { depth--; if (depth === 0 && start >= 0) return text.slice(start, i + 1); }
  }
  return text;
}

async function extractStructured(transcript: string): Promise<StructuredSessionSummary | null> {
  const provider = AIProviderRegistry.getProviderForFeature("chat");
  if (!provider) return null;

  try {
    const messages = [
      { role: "system" as const, content: SYSTEM_PROMPT },
      {
        role: "user" as const,
        content: `Analyze this research conversation:\n\n${transcript}`,
      },
    ];

    let obj: any;
    if (provider.generateObject) {
      const result = await provider.generateObject(
        { messages, temperature: 0.1, maxTokens: 1500 },
        SummarySchema,
      );
      obj = result.object;
    } else {
      const jsonHint = "\n\nIMPORTANT: Respond ONLY with valid JSON. No markdown, no code fences.";
      const response = await provider.execute({
        messages: [
          ...messages.slice(0, -1),
          { ...messages[messages.length - 1], content: messages[messages.length - 1].content + jsonHint },
        ],
        temperature: 0.1,
        maxTokens: 1500,
        feature: "summary",
      });
      const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
      const cleaned = extractJsonFromText(text).trim();
      obj = JSON.parse(cleaned);
    }

    return {
      title: obj.title || "",
      summary: obj.summary || "",
      topics: Array.isArray(obj.topics) ? obj.topics : [],
      researchQuestions: Array.isArray(obj.researchQuestions) ? obj.researchQuestions : [],
      papersReferenced: Array.isArray(obj.papersReferenced) ? obj.papersReferenced : [],
      keyFindings: Array.isArray(obj.keyFindings) ? obj.keyFindings : [],
      toolsUsed: Array.isArray(obj.toolsUsed) ? obj.toolsUsed : [],
      pendingTasks: Array.isArray(obj.pendingTasks) ? obj.pendingTasks : [],
      userPreferences: Array.isArray(obj.userPreferences) ? obj.userPreferences : [],
      errors: Array.isArray(obj.errors) ? obj.errors : [],
    };
  } catch (e) {
    Zotero.debug("[Leadero] src\core\memory\SessionSummarizer: " + e);
    return null;
  }
}

/**
 * Heuristic fallback: extract first paragraph + word frequency topics.
 * Used when AI extraction is unavailable or fails.
 */
function heuristicSummarize(transcript: string): SessionSummary {
  const firstParagraph = transcript.split("\n\n")[0] || "";
  const summary = truncate(firstParagraph, 300);

  const words = transcript
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 4);

  const freq: Map<string, number> = new Map();
  for (const word of words) {
    freq.set(word, (freq.get(word) ?? 0) + 1);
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
