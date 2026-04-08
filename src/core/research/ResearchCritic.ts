/**
 * ResearchCritic - Evaluate research completeness and identify gaps
 *
 * Assesses the quality of research findings after all sub-questions
 * have been executed, and suggests follow-up queries if needed.
 */

import AIProviderRegistry from '../ai/AIProviderRegistry';
import promptTemplateManager from '../prompt/PromptTemplateManager';
import { FALLBACK_CRITIQUE_PROMPT } from './prompts';

import type { SubQuestion, SubQuestionResult, CritiqueReport } from './types';
import { z } from 'zod';

const CritiqueReportSchema = z.object({
  coverageScore: z.number().min(0).max(1).describe('Overall coverage of the original question, 0-1'),
  evidenceStrength: z.enum(['weak', 'moderate', 'good', 'strong']).describe('Strength of evidence'),
  gaps: z.array(z.object({
    subQuestionId: z.string(),
    reason: z.string().describe('Why this area is under-explored'),
    suggestion: z.string().describe('Specific follow-up action'),
  })).describe('Identified research gaps'),
  conflicts: z.array(z.object({
    claim: z.string().describe('The conflicting claim'),
    sources: z.array(z.number()).describe('Item IDs of conflicting sources'),
    contrast: z.string().describe('Description of the contradiction'),
  })).describe('Conflicts between sources'),
  needsMoreResearch: z.boolean().describe('Whether additional research is needed'),
  suggestedFollowUps: z.array(z.object({
    id: z.string(),
    question: z.string(),
    searchQueries: z.array(z.string()),
    strategy: z.enum(['academic-first', 'web-augmented', 'citation-tracing', 'library-first']),
    dependsOn: z.array(z.string()).default([]),
  })).describe('Suggested follow-up sub-questions'),
  summary: z.string().describe('Brief evaluation summary'),
});

class ResearchCritic {
  /**
   * Evaluate the completeness and quality of research findings.
   */
  async evaluate(
    question: string,
    subQuestions: SubQuestion[],
    results: SubQuestionResult[],
  ): Promise<CritiqueReport> {
    const provider = AIProviderRegistry.getProviderForFeature('synthesize');
    if (!provider) {
      throw new Error('No AI provider available for synthesis. Check your API key configuration.');
    }

    // Load prompt template or use fallback
    const template = promptTemplateManager.getTemplate('research-critique');
    const systemPrompt = template?.content || FALLBACK_CRITIQUE_PROMPT;

    // Build context from all sub-question results
    const subQuestionParts = subQuestions.map((sq) => {
      const result = results.find((r) => r.subQuestionId === sq.id);
      return `### Sub-question: ${sq.question}\n${
        result?.answer
          ? `Answer: ${result.answer.slice(0, 2000)}`
          : 'Status: No answer produced'
      }`;
    });

    const userContent = [
      `## Original Research Question`,
      question,
      '',
      '## Research Findings',
      ...subQuestionParts,
    ].join('\n');

    const result = await provider.generateObject(
      {
        messages: [
          { role: 'system' as const, content: systemPrompt },
          { role: 'user' as const, content: userContent },
        ],
      },
      CritiqueReportSchema,
    );

    return result.object as CritiqueReport;
  }
}

export default new ResearchCritic();
