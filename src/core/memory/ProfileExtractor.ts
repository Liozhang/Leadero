/**
 * ProfileExtractor - LLM-based user profile extraction from conversation transcripts
 *
 * Uses Vercel AI SDK's generateObject for structured extraction across 5 dimensions.
 * Only extracts positive/neutral observations to avoid user discomfort.
 *
 * Architecture: Called by ProfileManager.extractFromSession() (mode 2)
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { ProfileDimension } from "../../types/memory";
import { z } from "zod";

const ProfileSchema = z.object({
  research_context: z.object({
    observations: z.array(z.string()).describe("Research field, methodology, institution, domain expertise"),
    summary: z.string().optional().describe("One-sentence summary of research context"),
  }),
  cognitive_profile: z.object({
    observations: z.array(z.string()).describe("Cognitive strengths, thinking patterns, technical proficiency"),
    summary: z.string().optional().describe("One-sentence summary of cognitive profile"),
  }),
  psychological_traits: z.object({
    observations: z.array(z.string()).describe("Positive/neutral traits: openness to new methods, patience with complexity, attention patterns"),
    summary: z.string().optional().describe("One-sentence summary of psychological traits"),
  }),
  behavioral_patterns: z.object({
    observations: z.array(z.string()).describe("Interaction habits, query patterns, language style, learning tendencies"),
    summary: z.string().optional().describe("One-sentence summary of behavioral patterns"),
  }),
  workflow_preferences: z.object({
    observations: z.array(z.string()).describe("Workflow habits, tool preferences, output format preferences, common operation sequences"),
    summary: z.string().optional().describe("One-sentence summary of workflow preferences"),
  }),
  facts: z.object({
    observations: z.array(z.object({
      key: z.string().describe("Short identifier, e.g. 'research-topic', 'tool-preference'"),
      value: z.string().describe("Concise fact statement"),
    })).describe("Key-value facts learned from the conversation"),
  }),
});

export interface FactObservation {
  key: string;
  value: string;
}

export interface ProfileExtractionResult {
  dimensions: Record<ProfileDimension, { observations: string[]; summary?: string }>;
  facts: FactObservation[];
}

const SYSTEM_PROMPT = `You are a user cognitive analyst. Analyze the conversation transcript and extract observations across five dimensions, plus key-value facts.

IMPORTANT: Only record positive or neutral observations. Do NOT record cognitive biases, negative emotions, personality flaws, or anything the user might find uncomfortable or offensive.

Dimensions:
- research_context: Research field, methodology, institution, domain knowledge level
- cognitive_profile: Cognitive strengths, thinking patterns (theoretical vs practical, detail vs big-picture), technical proficiency
- psychological_traits: Openness to new methods/tools, patience with complex tasks, attention patterns (deep focus vs broad browsing). ONLY positive/neutral.
- behavioral_patterns: Interaction habits (session rhythm, language style, question construction), learning tendencies (exploration vs step-by-step)
- workflow_preferences: Common operation sequences, tool combinations, output format preferences

Rules:
- Only extract observations with clear evidence from the conversation
- Each observation should be a single concise sentence
- If no evidence exists for a dimension, return empty observations array
- Do not hallucinate or infer beyond what is explicitly stated
- For facts: extract concrete, verifiable facts (e.g. research topic, tool preference). Use short kebab-case keys. Limit to 10 most important facts.`;

const DIMS: ProfileDimension[] = ["research_context", "cognitive_profile", "psychological_traits", "behavioral_patterns", "workflow_preferences"];

// Map old dimension names that the LLM might still output
const OLD_DIM_MAP: Record<string, ProfileDimension> = {
  preferences: "workflow_preferences",
  interests: "research_context",
  emotions: "psychological_traits",
  comprehension: "cognitive_profile",
  ideas: "behavioral_patterns",
};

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

      const dimensions: Record<ProfileDimension, { observations: string[]; summary?: string }> = {} as any;
      for (const dim of DIMS) {
        dimensions[dim] = obj[dim] || { observations: [] };
      }
      // Map any old keys that the LLM might still output
      for (const [oldKey, newKey] of Object.entries(OLD_DIM_MAP)) {
        if (obj[oldKey] && !obj[newKey]) {
          dimensions[newKey] = obj[oldKey];
        }
      }

      return {
        dimensions,
        facts: Array.isArray(obj.facts?.observations) ? obj.facts.observations : [],
      };
    } catch {
      return ProfileExtractor.emptyExtraction();
    }
  }

  private static emptyExtraction(): ProfileExtractionResult {
    return {
      dimensions: {
        research_context: { observations: [] },
        cognitive_profile: { observations: [] },
        psychological_traits: { observations: [] },
        behavioral_patterns: { observations: [] },
        workflow_preferences: { observations: [] },
      },
      facts: [],
    };
  }
}

export default ProfileExtractor;
