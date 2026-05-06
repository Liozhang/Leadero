/**
 * ProfileManager — Unified user model management.
 *
 * Single entry point for user profile operations:
 * - buildFromAllSessions(): Full extraction from conversation history (chunked)
 * - getModel(): Load cached user model
 * - addObservation(): Incremental observation addition
 * - buildProfileSummary(): Generate system prompt injection text
 * - clearProfile(): Remove all profile data
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import MemoryStore from "./MemoryStore";
import chatHistoryStore from "./ChatHistoryStore";
import { PROFILE_DIMENSIONS, DIMENSION_LABELS } from "../../types/memory";
import type { ProfileDimension, DimensionData, UserModelResult } from "../../types/memory";
import { z } from "zod";

const MAX_SESSIONS = 50;
const MAX_CHUNKS = 10;
const MIN_DIALOG_ROUNDS = 5;
const MIN_USER_CHARS = 200;
const CHUNK_CONTEXT_RATIO = 0.5;
const CHARS_PER_TOKEN = 2.5;
const GLOBAL_SOUL_ID = "__global__";

// ── Zod schemas for LLM extraction ────────────────────────────

const DimensionResult = z.object({
  observations: z.array(z.string()).max(5),
  score: z.number().min(1).max(10),
  summary: z.string(),
});

const ChunkResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    PROFILE_DIMENSIONS.map(d => [d, DimensionResult]),
  )),
  facts: z.array(z.object({ key: z.string(), value: z.string() })).max(10),
});

const FinalResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    PROFILE_DIMENSIONS.map(d => [d, DimensionResult]),
  )),
  facts: z.array(z.object({ key: z.string(), value: z.string() })),
  overall_summary: z.string(),
});

// ── LLM prompts ───────────────────────────────────────────────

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

// ── ProfileManager ────────────────────────────────────────────

class ProfileManager {

  /**
   * Build user model from all conversation history (chunked extraction).
   * Persists result to MemoryStore and returns it.
   */
  async buildFromAllSessions(): Promise<UserModelResult> {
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

        const dimSummaries = PROFILE_DIMENSIONS.map(d => {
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
          PROFILE_DIMENSIONS.map(d => [d, parsed.dimensions[d]]),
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
          PROFILE_DIMENSIONS.map(d => [d, aggregated.dimensions[d]]),
        ),
        facts: aggregated.facts,
        overall_summary: aggregated.overall_summary,
        extractedAt: Date.now(),
        sessionCount: qualifyingSessions.length,
        chunkCount: chunkResults.length,
      };
    }

    // 6. Persist (upsert)
    await this.saveModel(finalResult);

    return finalResult;
  }

  /**
   * Load cached user model from storage.
   */
  async getModel(): Promise<UserModelResult | null> {
    try {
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

  /** Backward-compatible alias */
  async getProfile(): Promise<UserModelResult | null> {
    return this.getModel();
  }

  /**
   * Add a single observation to a dimension (incremental update).
   * Does not change the score — only appends to observations array.
   */
  async addObservation(
    dimension: ProfileDimension,
    observation: string,
  ): Promise<void> {
    if (!observation || observation.trim().length === 0) return;

    const model = await this.getModel();
    const dimensions = model?.dimensions || this.emptyDimensions();
    const dim = dimensions[dimension] || { score: 5, summary: "", observations: [] };

    // Deduplicate by similarity (simple prefix check)
    if (dim.observations.some(o => o === observation)) return;

    dim.observations.push(observation);
    if (dim.observations.length > 10) {
      dim.observations = dim.observations.slice(-10);
    }

    dimensions[dimension] = dim;
    await this.saveModel({
      dimensions,
      facts: model?.facts || [],
      overall_summary: model?.overall_summary || "",
      extractedAt: model?.extractedAt || Date.now(),
      sessionCount: model?.sessionCount || 0,
      chunkCount: model?.chunkCount || 0,
    });
  }

  /**
   * Build a profile summary string for injection into AI system prompts.
   */
  async buildProfileSummary(): Promise<string> {
    const model = await this.getModel();
    if (!model) return "";

    const parts: string[] = [];
    for (const dim of PROFILE_DIMENSIONS) {
      const data = model.dimensions[dim];
      if (!data || (!data.summary && data.observations.length === 0)) continue;
      const label = DIMENSION_LABELS[dim];
      const summary = data.summary || data.observations[0] || "";
      if (summary) {
        parts.push(`- ${label} (${data.score}/10): ${summary}`);
      }
    }

    if (parts.length === 0) return "";

    return `\n\n<user-profile-summary>\nKey observations about the user (use memory tools for details):\n${parts.join("\n")}\n</user-profile-summary>`;
  }

  /**
   * Clear all profile data, including legacy 5-dimension entries.
   */
  async clearProfile(): Promise<void> {
    const entries = await MemoryStore.query({ soulId: GLOBAL_SOUL_ID, tier: "profile" });
    for (const entry of entries) {
      await MemoryStore.delete(entry.id);
    }
  }

  // ── Private helpers ─────────────────────────────────────────

  private async saveModel(model: UserModelResult): Promise<void> {
    const existing = await MemoryStore.get("user_model");
    if (existing) {
      await MemoryStore.update("user_model", {
        content: JSON.stringify(model),
      });
    } else {
      await MemoryStore.create({
        id: "user_model",
        soulId: GLOBAL_SOUL_ID,
        tier: "profile",
        key: "user_model",
        content: JSON.stringify(model),
        timestamp: Date.now(),
      });
    }
  }

  private emptyDimensions(): Record<string, DimensionData> {
    const dims: Record<string, DimensionData> = {};
    for (const d of PROFILE_DIMENSIONS) {
      dims[d] = { score: 5, summary: "", observations: [] };
    }
    return dims;
  }
}

// ── LLM extraction helper ─────────────────────────────────────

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

export default new ProfileManager();
