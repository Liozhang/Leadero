/**
 * ProfileExtractor - LLM-based user profile extraction from conversation transcripts
 *
 * Uses Vercel AI SDK's generateObject for structured extraction of user
 * preferences, interests, emotions, and comprehension level.
 *
 * Architecture: Called by ProfileManager.extractFromSession() (mode 2)
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { ProfileDimension } from "../../types/memory";
import { z } from "zod";

const ProfileSchema = z.object({
  preferences: z.object({
    observations: z.array(z.string()).describe("User preferences detected in the conversation"),
    summary: z.string().optional().describe("One-sentence summary of preferences"),
  }),
  interests: z.object({
    observations: z.array(z.string()).describe("Research topics or domains the user cares about"),
    summary: z.string().optional().describe("One-sentence summary of research interests"),
  }),
  emotions: z.object({
    observations: z.array(z.string()).describe("Emotional signals: frustration, excitement, confusion, satisfaction"),
    summary: z.string().optional().describe("One-sentence summary of emotional patterns"),
  }),
  comprehension: z.object({
    observations: z.array(z.string()).describe("Level of understanding: expert, intermediate, beginner in specific domains"),
    summary: z.string().optional().describe("One-sentence summary of comprehension level"),
  }),
  ideas: z.object({
    observations: z.array(z.string()).describe("Research ideas, hypotheses, questions, or inspirations mentioned by the user"),
    summary: z.string().optional().describe("One-sentence summary of research ideas"),
  }),
  facts: z.object({
    observations: z.array(z.object({
      key: z.string().describe("Short identifier, e.g. 'research-topic', 'tool-preference'"),
      value: z.string().describe("Concise fact statement"),
    })).describe("Key-value facts learned from the conversation"),
  }),
});

type DimensionData = { observations: string[]; summary?: string };
type ProfileExtraction = Record<string, DimensionData>;

export interface FactObservation {
  key: string;
  value: string;
}

export interface ProfileExtractionResult {
  dimensions: Record<ProfileDimension, { observations: string[]; summary?: string }>;
  facts: FactObservation[];
}

const SYSTEM_PROMPT = `You are a user profile analyzer. Given a conversation transcript between a User and an AI assistant (about academic research in Zotero), extract observations about the user across five dimensions, plus key-value facts.

Rules:
- Only extract observations with clear evidence from the conversation
- Each observation should be a single concise sentence
- If no evidence exists for a dimension, return empty observations array
- Do not hallucinate or infer beyond what is explicitly stated
- Focus on actionable signals that would help personalize future responses
- For facts: extract concrete, verifiable facts (e.g. research topic, tool preference, methodology). Use short kebab-case keys. Limit to 10 most important facts.`;

export class ProfileExtractor {
  static async extract(
    transcript: string,
    systemPromptOverride?: string,
  ): Promise<ProfileExtractionResult> {
    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) {
      return ProfileExtractor.emptyExtraction();
    }

    try {
      const messages = [
        { role: "system" as const, content: systemPromptOverride || SYSTEM_PROMPT },
        {
          role: "user" as const,
          content: `Analyze this conversation:\n\n${transcript}`,
        },
      ];

      let obj: any;
      if (provider.generateObject) {
        const result = await provider.generateObject(
          { messages, temperature: 0.1, maxTokens: 1500 },
          ProfileSchema,
        );
        obj = result.object;
      } else {
        // Fallback for providers without generateObject (e.g. native GLMCodingProvider)
        const jsonHint = "\n\nIMPORTANT: Respond ONLY with valid JSON. No markdown, no code fences.";
        const response = await provider.execute({
          messages: [
            ...messages.slice(0, -1),
            { ...messages[messages.length - 1], content: messages[messages.length - 1].content + jsonHint },
          ],
          temperature: 0.1,
          maxTokens: 1500,
        });
        const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
        const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
        obj = JSON.parse(cleaned);
      }
      return {
        dimensions: {
          preferences: obj.preferences || { observations: [] },
          interests: obj.interests || { observations: [] },
          emotions: obj.emotions || { observations: [] },
          comprehension: obj.comprehension || { observations: [] },
          ideas: obj.ideas || { observations: [] },
        },
        facts: Array.isArray(obj.facts?.observations) ? obj.facts.observations : [],
      };
    } catch {
      return ProfileExtractor.emptyExtraction();
    }
  }

  private static emptyExtraction(): ProfileExtractionResult {
    return {
      dimensions: {
        preferences: { observations: [] },
        interests: { observations: [] },
        emotions: { observations: [] },
        comprehension: { observations: [] },
        ideas: { observations: [] },
      },
      facts: [],
    };
  }
}

export default ProfileExtractor;
