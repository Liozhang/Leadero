/**
 * ProfileBuilder — Chunked user model extraction from all conversation history.
 *
 * Splits qualifying sessions into chunks (50% of model context each),
 * extracts per-chunk observations with incremental summaries,
 * then aggregates into a final unified user model with 8 scored dimensions.
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import MemoryStore from "./MemoryStore";
import chatHistoryStore from "./ChatHistoryStore";
import { z } from "zod";

const MAX_SESSIONS = 50;
const MAX_CHUNKS = 10;
const MIN_DIALOG_ROUNDS = 5;
const MIN_USER_CHARS = 200;
const CHUNK_CONTEXT_RATIO = 0.5;
const CHARS_PER_TOKEN = 2.5;

const DIMENSIONS = [
  "research_depth",
  "domain_breadth",
  "methodology",
  "tool_proficiency",
  "query_precision",
  "exploration_tendency",
  "reading_depth",
  "output_quality",
] as const;

export const DIMENSION_LABELS: Record<string, string> = {
  research_depth: "研究深度",
  domain_breadth: "领域广度",
  methodology: "方法论",
  tool_proficiency: "工具熟练度",
  query_precision: "提问精确度",
  exploration_tendency: "探索倾向",
  reading_depth: "阅读深度",
  output_quality: "输出质量",
};

const GLOBAL_SOUL_ID = "__global__";

const DimensionResult = z.object({
  observations: z.array(z.string()).max(5),
  score: z.number().min(1).max(10),
  summary: z.string(),
});

const ChunkResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    DIMENSIONS.map(d => [d, DimensionResult]),
  )),
  facts: z.array(z.object({ key: z.string(), value: z.string() })).max(10),
});

const FinalResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    DIMENSIONS.map(d => [d, DimensionResult]),
  )),
  facts: z.array(z.object({ key: z.string(), value: z.string() })),
  overall_summary: z.string(),
});

export interface DimensionData {
  score: number;
  summary: string;
  observations: string[];
}

export interface UserModelResult {
  dimensions: Record<string, DimensionData>;
  facts: Array<{ key: string; value: string }>;
  overall_summary: string;
  extractedAt: number;
  sessionCount: number;
  chunkCount: number;
}

const CHUNK_SYSTEM_PROMPT = `You are building a user model from conversation history between a User and an AI assistant about academic research in Zotero.

Extract/update observations for 8 dimensions. For each dimension provide:
- observations: new or updated findings (max 5, concise sentences)
- score: integer 1-10 rating
- summary: one sentence summary

Dimensions:
1. research_depth — Depth of research engagement (1=shallow browsing, 10=deep expertise)
2. domain_breadth — Breadth of academic domains (1=single field, 10=multidisciplinary)
3. methodology — Rigor in research methods (1=informal, 10=rigorous standards)
4. tool_proficiency — Research tool familiarity (1=basic user, 10=power user)
5. query_precision — Question specificity (1=vague, 10=precise and targeted)
6. exploration_tendency — Tendency to explore (1=conservative, 10=highly exploratory)
7. reading_depth — Literature reading depth (1=skimming, 10=deep critical analysis)
8=output_quality — Writing/output quality (1=rough notes, 10=publication-ready)

Also extract facts as key-value pairs (max 10). Only stable facts: institution, research field, preferred tools, citation style, degree/role.

IMPORTANT: Only record positive or neutral observations. Never record negative evaluations.`;

const AGGREGATE_PROMPT = `Given these segment analyses, produce the FINAL unified user model.

Rules:
- Average scores across segments for each dimension (round to integer)
- Merge observations, keep top 5 most representative per dimension
- Deduplicate facts by key (keep most detailed value)
- Write a 2-3 sentence overall summary
- Be factual and specific, grounded in the evidence`;

/**
 * Build user model from all conversation history.
 * Returns cached model if available and fresh.
 */
export async function buildFromAllSessions(): Promise<UserModelResult> {
  const provider = AIProviderRegistry.getProviderForFeature("chat");
  if (!provider) {
    throw new Error("No AI provider configured for chat feature. Please configure an AI provider in Leadero Preferences.");
  }

  const contextWindow = provider.getContextWindow() ? provider.getContextWindow() : 128000;
  const chunkCharLimit = Math.floor(contextWindow * CHUNK_CONTEXT_RATIO * CHARS_PER_TOKEN);

  // 1. Get and filter sessions
  const allSessions = await chatHistoryStore.listSessions();
  const qualifyingSessions: Array<{ id: string; messages: Array<{ role: string; content: string }> }> = [];

  const sessions = allSessions.slice(0, MAX_SESSIONS);
  for (const session of sessions) {
    try {
      const messages = await chatHistoryStore.getMessages(session.id, 999);
      const dialogMessages = messages.filter(m => m.role === "user" || m.role === "assistant");
      if (dialogMessages.length < MIN_DIALOG_ROUNDS) continue;

      const userChars = dialogMessages
        .filter(m => m.role === "user")
        .reduce((sum, m) => sum + (m.content || "").length, 0);
      if (userChars < MIN_USER_CHARS) continue;

      qualifyingSessions.push({ id: session.id, messages: dialogMessages });
    } catch {
      // Skip sessions that fail to load
    }
  }

  if (qualifyingSessions.length === 0) {
    throw new Error("No qualifying conversations found. Need at least 5 message exchanges and 200 characters of user input per conversation.");
  }

  // 2. Build transcript
  const transcriptParts: string[] = [];
  for (const s of qualifyingSessions) {
    transcriptParts.push(`--- Session ${s.id} ---`);
    for (const m of s.messages) {
      const content = (m.content || "").trim();
      if (content.length < 5) continue;
      transcriptParts.push(`${m.role === "user" ? "User" : "Assistant"}: ${content}`);
    }
  }
  const fullTranscript = transcriptParts.join("\n");

  // 3. Split into chunks
  let chunks: string[];
  if (fullTranscript.length <= chunkCharLimit) {
    chunks = [fullTranscript];
  } else {
    chunks = [];
    let remaining = fullTranscript;
    while (remaining.length > 0 && chunks.length < MAX_CHUNKS) {
      // Try to split at paragraph boundaries
      let splitAt = chunkCharLimit;
      const searchRange = remaining.substring(
        Math.max(0, splitAt - 500),
        Math.min(remaining.length, splitAt + 100),
      );
      const newlineIdx = searchRange.lastIndexOf("\n");
      if (newlineIdx >= 0) {
        splitAt = Math.max(0, splitAt - 500) + newlineIdx + 1;
      }
      chunks.push(remaining.substring(0, splitAt));
      remaining = remaining.substring(splitAt).trim();
    }
    // If remaining content exists, append to last chunk
    if (remaining.length > 0) {
      chunks[chunks.length - 1] += "\n" + remaining;
    }
  }

  // 4. Per-chunk extraction
  const chunkResults: string[] = [];
  let previousSummary = "";

  for (let i = 0; i < chunks.length; i++) {
    try {
      const prompt = previousSummary
        ? `## Previous Analysis\n${previousSummary}\n\n## Conversation Segment\n${chunks[i]}`
        : `## Conversation Segment\n${chunks[i]}`;

      const result = await extractWithProvider(
        provider,
        CHUNK_SYSTEM_PROMPT,
        prompt,
        ChunkResultSchema,
      );

      // Extract compact summary for next chunk (fixed size, no accumulation)
      const dimSummaries = DIMENSIONS.map(d => {
        const dim = result.dimensions[d];
        return `${d}: ${dim.summary} (${dim.score}/10)`;
      }).join("; ");

      previousSummary = dimSummaries + "\nFacts: " + result.facts.map((f: { key: string; value: string }) => `${f.key}=${f.value}`).join(", ");
      chunkResults.push(JSON.stringify(result));
    } catch {
      // Skip failed chunks
    }
  }

  if (chunkResults.length === 0) {
    throw new Error("All extraction attempts failed. Check your AI provider configuration.");
  }

  // 5. Final aggregation
  let finalResult: UserModelResult;

  if (chunkResults.length === 1) {
    const parsed = JSON.parse(chunkResults[0]);
    finalResult = {
      dimensions: Object.fromEntries(
        DIMENSIONS.map(d => [d, parsed.dimensions[d]]),
      ),
      facts: parsed.facts,
      overall_summary: "",
      extractedAt: Date.now(),
      sessionCount: qualifyingSessions.length,
      chunkCount: 1,
    };
  } else {
    const aggPrompt = `## Segment Analyses\n${chunkResults.map((r, i) => `### Segment ${i + 1}\n${r}`).join("\n\n")}\n\n${AGGREGATE_PROMPT}`;

    const aggregated = await extractWithProvider(
      provider,
      "You are aggregating user model segments into a final profile.",
      aggPrompt,
      FinalResultSchema,
    );

    finalResult = {
      dimensions: Object.fromEntries(
        DIMENSIONS.map(d => [d, aggregated.dimensions[d]]),
      ),
      facts: aggregated.facts,
      overall_summary: aggregated.overall_summary,
      extractedAt: Date.now(),
      sessionCount: qualifyingSessions.length,
      chunkCount: chunkResults.length,
    };
  }

  // 6. Persist
  await MemoryStore.create({
    id: "user_model",
    soulId: GLOBAL_SOUL_ID,
    tier: "profile",
    key: "user_model",
    content: JSON.stringify(finalResult),
    timestamp: Date.now(),
  });

  return finalResult;
}

/**
 * Load cached user model from storage.
 */
export async function loadCachedModel(): Promise<UserModelResult | null> {
  try {
    await MemoryStore.initialize();
    const entries = await MemoryStore.query({
      soulId: GLOBAL_SOUL_ID,
      tier: "profile",
      key: "user_model",
    });
    if (entries.length === 0) return null;
    return JSON.parse(entries[0].content) as UserModelResult;
  } catch {
    return null;
  }
}

async function extractWithProvider(
  provider: any,
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodTypeAny,
): Promise<any> {
  if (provider.generateObject) {
    const result = await provider.generateObject(
      {
        messages: [
          { role: "system" as const, content: systemPrompt },
          { role: "user" as const, content: userPrompt },
        ],
        temperature: 0.1,
        maxTokens: 1500,
      },
      schema,
    );
    return result.object;
  }

  // JSON fallback
  const jsonHint = "\n\nIMPORTANT: Respond ONLY with valid JSON. No markdown, no code fences.";
  const response = await provider.execute({
    messages: [
      { role: "system" as const, content: systemPrompt },
      { role: "user" as const, content: userPrompt + jsonHint },
    ],
    temperature: 0.1,
    maxTokens: 1500,
  });
  const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
  const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
  return JSON.parse(cleaned);
}
