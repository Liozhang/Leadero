/**
 * Cross-Soul Validation — Review Prompt Builder
 *
 * Constructs the structured prompt for the peer-reviewer soul.
 * Instructs the reviewer to output JSON following a defined schema,
 * with clear fallback handling in the parser.
 */

import type { ReviewResult } from './types';

/**
 * Build the user message for the peer-reviewer soul.
 * The system prompt comes from SoulManager.buildSystemPrompt('peer-reviewer').
 */
export function buildReviewMessage(
  reportContent: string,
  evidenceManifest: string,
  outline: string,
): string {
  const parts: string[] = [
    'You are reviewing a research report. Your task is to identify problems and provide actionable suggestions.',
    '',
    '## Full Report',
    reportContent.slice(0, 15000),
  ];

  if (outline) {
    parts.push('', '## Report Outline (for structure reference)', outline.slice(0, 3000));
  }

  if (evidenceManifest) {
    parts.push('', '## Available Evidence', evidenceManifest.slice(0, 3000));
  }

  parts.push(
    '',
    '## Output Format',
    'Respond with a JSON object following this exact schema:',
    '```json',
    JSON.stringify(REVIEW_JSON_EXAMPLE, null, 2),
    '```',
    '',
    'Guidelines:',
    '- findings: array of issues found (empty array if none)',
    '- overallAssessment: "approve" (minor issues only), "revise" (needs fixes), "reject" (fundamental problems)',
    '- claimCritiques: optional — only include if you identify specific claim-level issues',
    '- Be specific: each finding must have a location, description, and suggestion',
    '- Do NOT introduce new citations or references',
    '- Focus on: logical gaps, unsupported claims, structural issues, citation problems, confirmation bias',
    '',
    'Output ONLY the JSON object, no markdown wrapping.',
  );

  return parts.join('\n');
}

/** Example JSON for the prompt — serves as both schema documentation and few-shot example */
const REVIEW_JSON_EXAMPLE: ReviewResult = {
  soulId: 'peer-reviewer',
  findings: [
    {
      type: 'claim_unsupported',
      severity: 'major',
      location: 'Section 2, paragraph 3',
      description: 'The claim about transformer efficiency is only supported by a single source [[itemId:42]] with no additional evidence.',
      suggestion: 'Add supporting evidence from at least one more independent study, or soften the claim language.',
    },
    {
      type: 'structural_issue',
      severity: 'minor',
      location: 'Section 4',
      description: 'The conclusion repeats points already made in Section 2 without adding new information.',
      suggestion: 'Consolidate redundant points or add new synthesis in the conclusion.',
    },
  ],
  overallAssessment: 'revise',
  claimCritiques: [
    {
      claimText: 'Transformer models achieve 15% improvement over CNNs',
      assessment: 'partially_supported',
      comment: 'Only one source supports this claim. Need verification from additional studies.',
    },
  ],
};
