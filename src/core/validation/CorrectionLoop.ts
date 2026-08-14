/**
 * CorrectionLoop — Basic revision plan generator.
 *
 * Consumes CrossSoulValidator's structured `ReviewResult` (stored in
 * `state.mutable._crossSoulReview`) and produces a structured
 * `RevisionPlan` when the reviewer's overallAssessment is 'revise' or
 * 'reject'. The plan is converted to a revision prompt fragment appended
 * to the review phase output so the final merged report naturally
 * incorporates the corrections.
 *
 * Basic version: pure data transformation — no AI call. The review phase
 * agent produces the merged final report; CorrectionLoop only supplies
 * structured guidance appended to that output.
 */

import type { ReviewResult, ReviewFinding } from './types';

/** Action categories mapped from finding description/suggestion text. */
export type RevisionAction =
  | 'strengthen'
  | 'add_evidence'
  | 'restructure'
  | 'clarify'
  | 'remove_claim'
  | 'general';

/** A single structured revision instruction. */
export interface RevisionInstruction {
  /** Reviewer-supplied location string (e.g. "Section 3: Methodology"). */
  location: string;
  /** What the reviewer found (e.g. "missing citations"). */
  finding: string;
  /** Categorized action to take. */
  action: RevisionAction;
  /** Reviewer's suggestion text. */
  detail: string;
  /** Original finding severity. */
  severity: 'critical' | 'major' | 'minor';
}

/** A structured plan to apply to the final report. */
export interface RevisionPlan {
  instructions: RevisionInstruction[];
  /** One-line summary of revisions needed. */
  summary: string;
  /** Echoes the reviewer's overall assessment. */
  reviewAssessment: 'revise' | 'reject';
}

/**
 * Generate a structured RevisionPlan from CrossSoulValidator's ReviewResult.
 *
 * Returns null when:
 *   - reviewResult is null/undefined
 *   - overallAssessment is 'approve'
 *   - findings array is empty
 *
 * @param reviewResult - The structured review result stored in state.mutable._crossSoulReview
 * @returns RevisionPlan or null if no revisions needed
 */
export function generateRevisionPlan(
  reviewResult: ReviewResult | null | undefined,
): RevisionPlan | null {
  if (!reviewResult) return null;
  if (reviewResult.overallAssessment === 'approve') return null;
  if (!reviewResult.findings || reviewResult.findings.length === 0) return null;

  const instructions: RevisionInstruction[] = reviewResult.findings.map(finding => ({
    location: finding.location || '(unspecified location)',
    finding: finding.description || '',
    action: mapFindingToAction(finding),
    detail: finding.suggestion || '',
    severity: finding.severity,
  }));

  const criticalCount = instructions.filter(i => i.severity === 'critical').length;
  const majorCount = instructions.filter(i => i.severity === 'major').length;
  const minorCount = instructions.filter(i => i.severity === 'minor').length;
  const summary = `${instructions.length} revision(s) needed: ${criticalCount} critical, ${majorCount} major, ${minorCount} minor.`;

  return {
    instructions,
    summary,
    reviewAssessment: reviewResult.overallAssessment as 'revise' | 'reject',
  };
}

/**
 * Keyword arrays per RevisionAction.
 *
 * BOTH English and Chinese keywords are matched. The peer-reviewer soul emits
 * findings in the user's UI language (docs/archive/research-personas-and-needs.md §7),
 * and Leadero's primary market is Chinese researchers — so matching English
 * keywords alone would cause every Chinese finding to silently fall through to
 * 'general', defeating the classification entirely. English keywords are kept
 * because the soul may still output in English depending on user language.
 *
 * Order matters: earlier branches take precedence (e.g. "evidence" wins over
 * "strength"). The arrays are checked top-to-bottom in `mapFindingToAction`.
 *
 * Chinese keywords below were chosen to cover the phrasings the peer-reviewer
 * soul prompt actually produces (evidence insufficiency, structural issues,
 * vague wording, unsupported claims, weak argumentation) rather than literal
 * dictionary translations.
 */
const ACTION_KEYWORDS: ReadonlyArray<{ action: RevisionAction; keywords: string[] }> = [
  {
    action: 'add_evidence',
    keywords: [
      // English
      'evidence', 'citation', 'source',
      // 中文：证据/引用不足
      '证据不足', '需要更多', '缺乏引用', '支撑不足', '缺少引用', '引用不足', '补充证据', '补充引用',
    ],
  },
  {
    action: 'restructure',
    keywords: [
      // English
      'restructure', 'reorganize', 'reorder',
      // 中文：结构问题
      '结构问题', '段落顺序', '重组', '重新组织', '调整结构', '组织混乱', '逻辑顺序',
    ],
  },
  {
    action: 'clarify',
    keywords: [
      // English (stem 'clarif' catches clarify/clarification/clarifying)
      'clarif', 'unclear', 'vague', 'ambiguous',
      // 中文：表述不清
      '表述不清', '含义模糊', '歧义', '不明确', '表达不清', '含糊', '晦涩',
    ],
  },
  {
    action: 'remove_claim',
    keywords: [
      // English
      'remove', 'delete', 'unsupported',
      // 中文：无支撑/应删除
      '无支撑', '删除', '无法验证', '应删除', '删去', '移除', '缺乏依据', '没有依据',
    ],
  },
  {
    action: 'strengthen',
    keywords: [
      // English
      'strength', 'support', 'weaken', 'weak',
      // 中文：论证薄弱
      '论证薄弱', '加强', '强化', '不够充分', '说服力不足', '论证不足', '论据不足', '论点薄弱',
      // logical gaps → strengthen the argument
      'logical', 'gap', 'missing link', 'non sequitur',
      // 中文：逻辑跳跃/缺失环节
      '逻辑跳跃', '逻辑断裂', '逻辑漏洞', '缺失环节',
      // confirmation bias → strengthen with counter-evidence
      'bias', 'biased', 'cherry-pick', 'cherry pick',
      // 中文：确认偏误/选择性引用
      '确认偏误', '选择性引用', '选择性偏差', '偏倚',
      // redundancy → strengthen is not ideal, but kept here historically;
      // the dedicated redundancy branch below re-routes to remove_claim.
      'redundant', 'redundancy', 'duplication', 'duplicate',
      // 中文：冗余/重复
      '冗余', '重复内容', '重复段落',
    ],
  },
];

/**
 * Map a ReviewFinding to a RevisionAction by keyword matching on description+suggestion.
 *
 * Order matters: earlier branches take precedence (e.g. "evidence" wins over "strength").
 */
function mapFindingToAction(finding: ReviewFinding): RevisionAction {
  const text = `${finding.description || ''} ${finding.suggestion || ''}`.toLowerCase();
  if (!text) return 'general';

  for (const { action, keywords } of ACTION_KEYWORDS) {
    if (includesAny(text, keywords)) {
      // Redundancy/duplication is really a removal task, not a strengthening one;
      // re-route it here so the keyword lives with the strengthen group above
      // (where "weak"/"weaken" conceptually belong) without polluting the action.
      if (
        action === 'strengthen' &&
        includesAny(text, [
          'redundant', 'redundancy', 'duplication', 'duplicate',
          '冗余', '重复内容', '重复段落',
        ])
      ) {
        return 'remove_claim';
      }
      return action;
    }
  }
  return 'general';
}

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some(k => text.includes(k));
}

/**
 * Build a revision prompt fragment to append to the review phase output.
 *
 * The fragment is plain markdown that the review phase agent naturally
 * incorporates when producing the final merged report. The format is
 * intentionally human-readable so downstream consumers (logs, debug)
 * also benefit.
 *
 * Reject assessment produces a stronger directive: the report has serious
 * problems and the agent must rewrite the affected sections substantively
 * (not micro-edit wording). Revise assessment keeps the lighter touch.
 */
export function buildRevisionPrompt(plan: RevisionPlan): string {
  const isReject = plan.reviewAssessment === 'reject';
  const lines: string[] = [
    '',
    isReject
      ? '## REWRITE REQUIRED (Cross-Soul Review: REJECT)'
      : '## Revision Instructions (from Cross-Soul Review)',
    `Assessment: ${plan.reviewAssessment}`,
    plan.summary,
    '',
  ];

  if (isReject) {
    lines.push(
      'The reviewer found SERIOUS problems. Do NOT just tweak wording or move text around.',
      'For every section flagged below: re-examine the underlying evidence, drop unsupported claims entirely rather than hedging them, and rewrite the section from the evidence up. If a section cannot be substantiated from the cited sources, remove it and note the gap rather than leaving a weak version in place.',
      '',
      'Rewrite the flagged sections substantively. Re-merge only after the rewrites.',
      '',
    );
  }

  for (const instr of plan.instructions) {
    lines.push(`- [${instr.severity}] ${instr.location}: ${instr.finding}`);
    if (instr.detail) {
      lines.push(`  Action: ${instr.action} — ${instr.detail}`);
    } else {
      lines.push(`  Action: ${instr.action}`);
    }
  }

  if (isReject) {
    lines.push('', 'Rewrite the flagged sections from evidence, then re-merge the full report.');
  } else {
    lines.push('', 'Address these issues in the final merged report.');
  }

  return lines.join('\n');
}
