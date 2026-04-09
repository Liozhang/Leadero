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
});

type DimensionData = { observations: string[]; summary?: string };
type ProfileExtraction = Record<string, DimensionData>;

const SYSTEM_PROMPT = `You are a user profile analyzer. Given a conversation transcript between a User and an AI assistant (about academic research in Zotero), extract observations about the user across five dimensions.

Rules:
- Only extract observations with clear evidence from the conversation
- Each observation should be a single concise sentence
- If no evidence exists for a dimension, return empty observations array
- Do not hallucinate or infer beyond what is explicitly stated
- Focus on actionable signals that would help personalize future responses`;

export class ProfileExtractor {
  private static providerCache: { provider: any; checked: boolean } = {
    provider: null,
    checked: false,
  };

  static async extract(
    transcript: string,
  ): Promise<Record<ProfileDimension, { observations: string[]; summary?: string }>> {
    const provider = await ProfileExtractor.ensureProvider();
    if (!provider) {
      return ProfileExtractor.emptyExtraction();
    }

    try {
      const result = await provider.generateObject(
        {
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `Analyze this conversation:\n\n${transcript}`,
            },
          ],
          temperature: 0.1,
          maxTokens: 1000,
        },
        ProfileSchema,
      );

      const obj = result.object as ProfileExtraction;
      return {
        preferences: obj.preferences || { observations: [] },
        interests: obj.interests || { observations: [] },
        emotions: obj.emotions || { observations: [] },
        comprehension: obj.comprehension || { observations: [] },
        ideas: obj.ideas || { observations: [] },
      };
    } catch {
      return ProfileExtractor.emptyExtraction();
    }
  }

  private static async ensureProvider() {
    if (ProfileExtractor.providerCache.checked) {
      return ProfileExtractor.providerCache.provider;
    }

    ProfileExtractor.providerCache.checked = true;
    const provider = AIProviderRegistry.getProviderForFeature("chat");
    ProfileExtractor.providerCache.provider = provider;
    return provider;
  }

  private static emptyExtraction(): Record<ProfileDimension, { observations: string[]; summary?: string }> {
    return {
      preferences: { observations: [] },
      interests: { observations: [] },
      emotions: { observations: [] },
      comprehension: { observations: [] },
      ideas: { observations: [] },
    };
  }
}

export default ProfileExtractor;
