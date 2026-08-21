/**
 * ProfileManager — Unified user model management.
 *
 * Single entry point for user profile operations:
 * - extract(): Orchestrator — code extractors first, then the agent pipeline;
 *   the code result always persists, so extraction works with zero LLM.
 * - buildFromExtractors(): Pure-code quantitative features from Zotero DB,
 *   tracking tables and chat history (no LLM involved).
 * - buildFromAllSessions(): Agent extraction from conversation history
 *   (chunked). Its output is gated by code before persisting.
 * - getModel(): Load cached user model (shape-normalized to current schema)
 * - addObservation(): Incremental observation addition (code-gated)
 * - onSessionEnd(): Lightweight session summary on session close
 * - clearProfile(): Remove all profile data
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import MemoryStore from "./MemoryStore";
import MemoryManager from "./MemoryManager";
import chatHistoryStore from "./ChatHistoryStore";
import { SessionSummarizer } from "./SessionSummarizer";
import { PROFILE_DIMENSIONS } from "../../types/memory";
import type { ProfileDimension, UserModelResult } from "../../types/memory";
import {
  normalizeUserModel,
  gateAgentModel,
  sanitizeObservation,
  hasAgentContent,
  MAX_OBSERVATIONS,
} from "./profile/gatekeeper";
import {
  collectReadingBehaviorInput,
  computeReadingBehavior,
} from "./profile/extractors/readingBehavior";
import {
  collectConversationPatternInput,
  computeConversationPatterns,
} from "./profile/extractors/conversationPatterns";
import {
  collectLibraryOrganizationInput,
  computeLibraryOrganization,
} from "./profile/extractors/libraryOrganization";
import {
  collectToolUsageInput,
  computeToolUsage,
} from "./profile/extractors/toolUsage";
import {
  collectResearchFocusInput,
  computeResearchFocus,
} from "./profile/extractors/researchFocus";
import {
  collectLanguagePreferenceInput,
  computeLanguagePreference,
} from "./profile/extractors/languagePreference";
import { z } from "zod";
import { GLOBAL_SOUL_ID } from "../../utils/constants";
import { toErrorMessage } from "../../utils/error";

const MAX_SESSIONS = 50;          // Cap to avoid excessive LLM context loading
const MAX_CHUNKS = 10;            // Hard cap per chunk-split to stay within context window
const MIN_DIALOG_MESSAGES = 3;  // At least 3 user/assistant messages (e.g. 1 question + 1 answer + 1 follow-up)
const MIN_USER_CHARS = 50;    // At least 50 chars of user input (short questions are valid)
const CHUNK_CONTEXT_RATIO = 0.5;  // Use 50% of context window per chunk
const CHARS_PER_TOKEN = 2.5;    // Rough heuristic for token estimation

// ── Zod schemas for LLM extraction ────────────────────────────

const DimensionResult = z.object({
  observations: z.array(z.string()).max(5),
  score: z.number().min(1).max(5),
  summary: z.string(),
});

const ChunkResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    PROFILE_DIMENSIONS.map(d => [d, DimensionResult]),
  )).partial(),
  facts: z.array(z.object({ key: z.string(), value: z.string() })).max(10).optional(),
}).partial();

const FinalResultSchema = z.object({
  dimensions: z.object(Object.fromEntries(
    PROFILE_DIMENSIONS.map(d => [d, DimensionResult]),
  )).partial(),
  facts: z.array(z.object({ key: z.string(), value: z.string() })).optional(),
  overall_summary: z.string().optional(),
}).partial();

// ── LLM prompts ───────────────────────────────────────────────

const CHUNK_SYSTEM_PROMPT = `You are learning the user's preferences from conversation history between a User and an AI assistant about academic research in Zotero.

Extract observations about the user's PREFERENCES for 6 dimensions. For each dimension provide:
- observations: preference-related findings (max 5, concise sentences)
- score: preference intensity, integer 1-5 (1=slight preference, 5=strong preference)
- summary: one sentence describing the user's preference in this area

Dimensions:
1. research_domain — The user's research field(s), topics of interest, and academic focus
2. reading_style — How the user prefers to read papers (skim vs thorough, which sections they focus on, annotation habits)
3. interaction_style — How the user prefers to interact with the AI (brief answers vs detailed explanations, casual vs formal tone, question patterns)
4. output_preference — What output format the user prefers (bullet points vs paragraphs, with/without citations, level of detail)
5. tool_preference — Which tools and features the user gravitates toward (search, extraction, note-taking, cross-paper analysis)
6. language_style — Language and communication preferences (Chinese/English, technical jargon level, abbreviation usage)

Also extract facts as key-value pairs (max 10). Only stable facts: institution, research field, preferred tools, citation style, degree/role.

IMPORTANT: Record only preferences and factual observations. Never judge or evaluate the user's ability, knowledge level, or skill.`;

const AGGREGATE_PROMPT = `Given these segment analyses, produce the FINAL unified user model.

Rules:
- Average scores across segments for each dimension (round to integer)
- Merge observations, keep top 5 most representative per dimension
- Deduplicate facts by key (keep most detailed value)
- Write a 2-3 sentence overall summary describing the user's preferences
- Focus on what the user likes and how they prefer to work, not how skilled they are`;

// ── ProfileManager ────────────────────────────────────────────

class ProfileManager {

  /**
   * Canonical extraction entry point.
   *
   * 1. Runs the pure-code extractors — always succeeds (empty data yields
   *    sampleSize-0 features, not an error) and persists immediately.
   * 2. Runs the agent pipeline as an enhancement. If it fails for a lack of
   *    provider/conversations or an LLM error, the code-computed model stands.
   *    Only aborts propagate so the UI can render { aborted: true }.
   */
  async extract(signal?: AbortSignal, onProgress?: (phase: string) => void): Promise<UserModelResult> {
    const codeModel = await this.buildFromExtractors(onProgress);
    try {
      return await this.buildFromAllSessions(signal, onProgress);
    } catch (e) {
      if ((e as any)?.name === "AbortError") throw e;
      // Agent channel failed; the code-computed model is already persisted.
      Zotero.debug(`[Leadero] profile agent extraction skipped: ${toErrorMessage(e)}`);
      return codeModel;
    }
  }

  /**
   * Build the quantitative features layer purely from databases —
   * leadero_reading_progress / leadero_reading_time / leadero_chat_sessions /
   * leadero_chat_messages / leadero_token_usage / leadero_item_metrics and
   * the Zotero user library. Zero LLM involvement by construction.
   */
  async buildFromExtractors(onProgress?: (phase: string) => void): Promise<UserModelResult> {
    onProgress?.("scanning");
    const [
      readingInput,
      convoInput,
      libraryInput,
      toolInput,
      focusInput,
      languageInput,
    ] = await Promise.all([
      collectReadingBehaviorInput(),
      collectConversationPatternInput(),
      collectLibraryOrganizationInput(),
      collectToolUsageInput(),
      collectResearchFocusInput(),
      collectLanguagePreferenceInput(),
    ]);

    onProgress?.("analyzing");
    // normalizeUserModel is idempotent — safe on null (never extracted).
    const model = normalizeUserModel(await this.getModel());
    model.features = {
      ...model.features,
      readingBehavior: computeReadingBehavior(readingInput),
      conversationPatterns: computeConversationPatterns(convoInput),
      libraryOrganization: computeLibraryOrganization(libraryInput),
      toolUsage: computeToolUsage(toolInput),
      researchFocus: computeResearchFocus(focusInput),
      languagePreference: computeLanguagePreference(languageInput),
    };
    model.extractedAt = Date.now();
    model.sessionCount = model.features.conversationPatterns?.sampleSize ?? 0;
    model.source = hasAgentContent(model.dimensions) ? "hybrid" : "code";

    onProgress?.("generating");
    await this.saveModel(model);
    return model;
  }

  /**
   * Agent extraction from all conversation history (chunked).
   * Output passes the code gatekeeper before persisting; the code-computed
   * features layer from any previous run is preserved.
   */
  async buildFromAllSessions(signal?: AbortSignal, onProgress?: (phase: string) => void): Promise<UserModelResult> {
    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) {
      throw new Error("No AI provider configured for chat feature. Please configure an AI provider in Leadero Preferences.");
    }

    const contextWindow = provider.getContextWindow?.() ?? 128000;
    const chunkCharLimit = Math.floor(contextWindow * CHUNK_CONTEXT_RATIO * CHARS_PER_TOKEN);

    // 1. Get and filter sessions
    const allSessions = await chatHistoryStore.listSessions();
    const qualifyingSessions: Array<{ id: string; messages: Array<{ role: string; content: string }> }> = [];

    const sessions = allSessions.slice(0, MAX_SESSIONS);
    for (const session of sessions) {
      try {
        const messages = await chatHistoryStore.getMessages(session.id, 999);
        const dialogMessages = messages.filter(m => m.role === "user" || m.role === "assistant");
        if (dialogMessages.length < MIN_DIALOG_MESSAGES) continue;

        const userChars = dialogMessages
          .filter(m => m.role === "user")
          .reduce((sum, m) => sum + (m.content || "").length, 0);
        if (userChars < MIN_USER_CHARS) continue;

        qualifyingSessions.push({ id: session.id, messages: dialogMessages });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\ProfileManager: " + e);
        // Skip sessions that fail to load
      }
    }

    if (qualifyingSessions.length === 0) {
      throw new Error("No qualifying conversations found. Need at least 3 message exchanges and 50 characters of user input per conversation.");
    }

    onProgress?.('scanning');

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
      // Truncate remaining text that exceeds MAX_CHUNKS instead of
      // appending to the last chunk (which would exceed the char limit).
      // The earlier chunks already cover the most recent sessions,
      // so dropping older transcript is acceptable.
      // No action needed — remaining is simply discarded.
    }

    // 4. Per-chunk extraction
    const chunkResults: string[] = [];
    const chunkErrors: string[] = [];
    let previousSummary = "";

    onProgress?.('analyzing');

    for (let i = 0; i < chunks.length; i++) {
      if (signal?.aborted) break;
      try {
        const prompt = previousSummary
          ? `## Previous Analysis\n${previousSummary}\n\n## Conversation Segment\n${chunks[i]}`
          : `## Conversation Segment\n${chunks[i]}`;

        if (signal?.aborted) break;
        const result = await extractWithProvider(
          provider,
          CHUNK_SYSTEM_PROMPT,
          prompt,
          ChunkResultSchema,
        );

        const dimSummaries = PROFILE_DIMENSIONS.map(d => {
          const dim = result.dimensions[d] ?? { score: 3, summary: '', observations: [] };
          return `${d}: ${dim.summary} (${dim.score}/5)`;
        }).join("; ");

        previousSummary = dimSummaries + "\nFacts: " + (result.facts || []).map((f: { key: string; value: string }) => `${f.key}=${f.value}`).join(", ");
        chunkResults.push(JSON.stringify(result));
      } catch (e: any) {
        chunkErrors.push(`chunk ${i}: ${toErrorMessage(e)}`);
      }
    }

    if (chunkResults.length === 0) {
      const detail = chunkErrors.length > 0
        ? ` Failures: ${chunkErrors.slice(0, 3).join('; ')}`
        : '';
      throw new Error(`All extraction attempts failed.${detail}`);
    }

    // 5. Final aggregation
    let finalResult: UserModelResult;

    onProgress?.('generating');

    if (signal?.aborted) {
      throw new DOMException("Profile extraction aborted", "AbortError");
    }

    if (chunkResults.length === 1) {
      const parsed = JSON.parse(chunkResults[0]);
      finalResult = {
        dimensions: Object.fromEntries(
          PROFILE_DIMENSIONS.map(d => [d, parsed.dimensions?.[d] ?? { score: 3, summary: '', observations: [] }]),
        ),
        facts: Array.isArray(parsed.facts) ? parsed.facts : [],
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
          PROFILE_DIMENSIONS.map(d => [d, aggregated.dimensions?.[d] ?? { score: 3, summary: '', observations: [] }]),
        ),
        facts: Array.isArray(aggregated.facts) ? aggregated.facts : [],
        overall_summary: aggregated.overall_summary || '',
        extractedAt: Date.now(),
        sessionCount: qualifyingSessions.length,
        chunkCount: chunkResults.length,
      };
    }

    // 6. Gate agent output through code, preserve code-computed features,
    //    then persist (upsert).
    const gated = gateAgentModel(finalResult);
    const existing = await this.getModel();
    if (existing?.features) gated.features = existing.features;
    gated.source = gated.features ? "hybrid" : "agent";
    await this.saveModel(gated);

    return normalizeUserModel(gated);
  }

  /**
   * Load cached user model from storage. Null when never extracted; any
   * stored content (legacy v1 included) is shape-normalized to current schema.
   */
  async getModel(): Promise<UserModelResult | null> {
    try {
      const entries = await MemoryStore.query({
        soulId: GLOBAL_SOUL_ID,
        tier: "profile",
        key: "user_model",
      });
      if (entries.length === 0) return null;
      return normalizeUserModel(JSON.parse(entries[0].content));
    } catch (e) {
      Zotero.debug("[Leadero] src\core\memory\ProfileManager: " + e);
      return null;
    }
  }

  /**
   * Add a single observation to a dimension (incremental update).
   * Does not change the score — only updates the observations array.
   * New observations are prepended (newest first) and the list is capped at
   * MAX_OBSERVATIONS from the gatekeeper, evicting the oldest entry.
   * normalizeUserModel keeps the FIRST cap items when truncating on save,
   * so ordering newest-first is what makes a fresh observation survive
   * once the dimension is full (appending would let it be cut).
   */
  async addObservation(
    dimension: ProfileDimension,
    observation: string,
  ): Promise<void> {
    const clean = sanitizeObservation(observation);
    if (!clean) return;

    const model = normalizeUserModel(await this.getModel());
    const dimensions = { ...model.dimensions };
    const dim = dimensions[dimension] || { score: 3, summary: "", observations: [] };

    // Deduplicate post-normalization ("A  B" matches "A B")
    if (dim.observations.some(o => o === clean)) return;

    dim.observations.unshift(clean);
    if (dim.observations.length > MAX_OBSERVATIONS) {
      dim.observations = dim.observations.slice(0, MAX_OBSERVATIONS);
    }

    dimensions[dimension] = dim;
    await this.saveModel({ ...model, dimensions });
  }

  /**
   * Trigger a lightweight session summary on session end.
   *
   * Mirrors BackgroundExtractor thresholds (5+ dialog messages, 50+ chars)
   * so on-session-end and startup backfill use the same bar. Skips sessions
   * already marked `summaryExtracted` to avoid duplicate work.
   */
  async onSessionEnd(sessionId: string): Promise<void> {
    try {
      const session = await chatHistoryStore.getSession(sessionId);
      if (!session || session.context?.summaryExtracted) return;

      const messages = await chatHistoryStore.getMessages(sessionId, 200);
      const dialogMessages = messages.filter(
        m => m.role === "user" || m.role === "assistant",
      );
      if (dialogMessages.length < 5) {
        await chatHistoryStore.updateSessionContext(sessionId, {
          summaryExtracted: true,
          skipReason: "too_few_messages",
        });
        return;
      }

      const transcript = dialogMessages
        .map(m => `[${m.role}]: ${(m.content || "").slice(0, 500)}`)
        .join("\n");

      if (transcript.length < 50) {
        await chatHistoryStore.updateSessionContext(sessionId, {
          summaryExtracted: true,
          skipReason: "too_short",
        });
        return;
      }

      const summary = await SessionSummarizer.summarize(transcript);
      if (summary.summary && summary.summary.length > 10) {
        await MemoryManager.addSummary(
          sessionId,
          summary.summary,
          summary.topics,
          summary.structured,
        );
      }

      await chatHistoryStore.updateSessionContext(sessionId, {
        summaryExtracted: true,
      });
    } catch (e) {
      Zotero.debug("[Leadero] src\core\memory\ProfileManager: " + e);
      // Don't block session deletion on summary extraction failures.
    }
  }

  /**
   * Clear all profile data, including legacy 5-dimension entries.
   */
  async clearProfile(): Promise<void> {
    const entries = await MemoryStore.query({ soulId: GLOBAL_SOUL_ID, tier: "profile" });
    if (entries.length === 0) return;
    const ids = entries.map(e => e.id);
    const placeholders = ids.map(() => '?').join(',');
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_memory WHERE id IN (${placeholders})`,
        ids,
      );
    });
  }

  // ── Private helpers ─────────────────────────────────────────

  private async saveModel(model: UserModelResult): Promise<void> {
    // Normalize every write: stamps the schema version and guards the undo
    // path, which snapshots models of any age and writes them back verbatim.
    const normalized = normalizeUserModel(model);
    const content = JSON.stringify(normalized);
    const existing = await MemoryStore.get("user_model");
    if (existing) {
      await MemoryStore.update("user_model", {
        content,
      });
    } else {
      await MemoryStore.create({
        id: "user_model",
        soulId: GLOBAL_SOUL_ID,
        tier: "profile",
        key: "user_model",
        content,
        timestamp: Date.now(),
      });
    }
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
        feature: "profile",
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
    feature: "profile",
  });
  const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
  const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
  const parsed = JSON.parse(cleaned);
  return schema.parse(parsed);
}

export default new ProfileManager();
