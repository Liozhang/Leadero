/**
 * CognitiveResumeBuilder — generates a structured resume summary for
 * pipeline sessions that are interrupted and later resumed.
 *
 * The summary tells the AI "where we left off" so it can continue
 * seamlessly, satisfying the Resumable Cognition design principle:
 * "resume means restore cognitive state, not just phase index."
 *
 * Integration (preset.onResume):
 *   const summary = CognitiveResumeBuilder.build(state);
 *   state.mutable._cognitiveResumeSummary = summary;
 *   state.mutable._cognitiveResumeInjected = false;
 *
 * Each phase's buildMessage checks:
 *   if (!ctx.mutable._cognitiveResumeInjected && ctx.mutable._cognitiveResumeSummary) {
 *     msg = ctx.mutable._cognitiveResumeSummary + '\n\n' + msg;
 *     (ctx.mutable as any)._cognitiveResumeInjected = true;
 *   }
 */

import type { RunState } from './types';

// ── Constants ──

/** Max characters for key findings (each finding truncated to this) */
const MAX_FINDING_CHARS = 200;

/** Max total summary length */
const MAX_SUMMARY_LENGTH = 2500;

/** Phase label mapping */
const PHASE_LABELS: Record<string, string> = {
  exploration: 'Phase 1: Exploration',
  investigation: 'Phase 2: Investigation',
  outline: 'Phase 3: Outline',
  'section-writing': 'Phase 4: Writing',
  review: 'Phase 5: Review',
};

// ── Public API ──

/**
 * Build a cognitive resume summary from the current RunState.
 * Called during preset.onResume — reads accumulated state but writes nothing.
 */
export function build(state: RunState): string {
  const parts: string[] = [];

  parts.push('[Research Resume Context]');

  // 1. Current phase
  const phaseInfo = buildPhaseInfo(state);
  if (phaseInfo) parts.push(phaseInfo);

  // 2. Dimensions progress
  const dimsInfo = buildDimensionsInfo(state);
  if (dimsInfo) parts.push(dimsInfo);

  // 3. Key findings
  const findingsInfo = buildKeyFindings(state);
  if (findingsInfo) parts.push(findingsInfo);

  // 4. Evidence archive status
  const evidenceInfo = buildEvidenceInfo(state);
  if (evidenceInfo) parts.push(evidenceInfo);

  // 5. Outline status (if applicable)
  const outlineInfo = buildOutlineInfo(state);
  if (outlineInfo) parts.push(outlineInfo);

  // 6. Writing progress (if applicable)
  const writingInfo = buildWritingInfo(state);
  if (writingInfo) parts.push(writingInfo);

  // 7. Warnings accumulated so far
  const warningsInfo = buildWarningsInfo(state);
  if (warningsInfo) parts.push(warningsInfo);

  parts.push('Continue from where we left off.');

  let summary = parts.join('\n');

  // Enforce length cap
  if (summary.length > MAX_SUMMARY_LENGTH) {
    summary = summary.slice(0, MAX_SUMMARY_LENGTH - 50) + '\n[...truncated]';
  }

  return summary;
}

// ── Builders ──

function buildPhaseInfo(state: RunState): string | null {
  const phases = state.definition.phases;
  if (!phases?.length) return null;

  // Find the last completed phase from phaseOutputs
  const completedPhases = phases.filter(p => state.phaseOutputs[p.id]);
  const lastCompleted = completedPhases[completedPhases.length - 1];

  const label = lastCompleted ? PHASE_LABELS[lastCompleted.id] : PHASE_LABELS[phases[0].id];
  if (!label) return null;

  const totalPhases = phases.length;
  const completedCount = completedPhases.length;

  return `## Current Phase: ${label} (${completedCount}/${totalPhases} phases completed)`;
}

function buildDimensionsInfo(state: RunState): string | null {
  const dims = state.mutable._discoveredDimensions as string[] | undefined;
  if (!dims?.length) return null;

  // Check investigation progress from subTaskOutputs.
  // subTaskOutputs indices may be sparse (e.g. after resume from mid-pipeline),
  // so check actual keys rather than assuming dense 0-based ordering.
  const investigationOutputs = state.subTaskOutputs['investigation'] ?? {};
  const completedList = dims.filter((_, i) => investigationOutputs[i] != null);
  const pendingList = dims.filter((_, i) => investigationOutputs[i] == null);
  const totalDims = dims.length;

  const lines: string[] = [];
  if (completedList.length > 0) {
    lines.push(`## Completed Dimensions (${completedList.length}/${totalDims}): ${completedList.join(', ')}`);
  }
  if (pendingList.length > 0) {
    lines.push(`## Pending Dimensions (${pendingList.length}/${totalDims}): ${pendingList.join(', ')}`);
  }

  return lines.join('\n');
}

function buildKeyFindings(state: RunState): string | null {
  const learnings = state.mutable.learnings as Array<{ query?: string; finding?: string; source?: string }> | undefined;
  if (!learnings?.length) return null;

  // Take top 5 most recent learnings
  const top5 = learnings.slice(-5);
  const findings = top5
    .map(l => {
      const text = l.finding || l.query || '';
      return text.length > MAX_FINDING_CHARS ? text.slice(0, MAX_FINDING_CHARS) + '...' : text;
    })
    .filter(Boolean);

  if (findings.length === 0) return null;

  return `## Key Findings (recent ${findings.length}):\n${findings.map(f => `- ${f}`).join('\n')}`;
}

function buildEvidenceInfo(state: RunState): string | null {
  const adapter = state.mutable._evidence as any;
  const entries = adapter?.getEntries?.() as unknown[] | undefined;
  if (!entries?.length) return null;

  const highConf = entries.filter((e: any) => e.confidence === 'high').length;
  const types = new Set(entries.map((e: any) => e.type));

  const parts: string[] = [`## Evidence Archive: ${entries.length} entries`];
  if (highConf > 0) parts.push(`(${highConf} high confidence)`);
  if (types.size > 0) parts.push(`Types: ${[...types].join(', ')}`);

  return parts.join(' ');
}

function buildOutlineInfo(state: RunState): string | null {
  const outline = state.phaseOutputs['outline'] as string | undefined;
  if (!outline) return null;

  // Count sections by ## headers
  const sections = outline.match(/^##\s+.+$/gm);
  const count = sections?.length ?? 0;

  return count > 0
    ? `## Outline Status: Drafted with ${count} sections`
    : '## Outline Status: Drafted';
}

function buildWritingInfo(state: RunState): string | null {
  const writingOutputs = state.subTaskOutputs['section-writing'] ?? {};
  const sections = Object.entries(writingOutputs);

  if (sections.length === 0) return null;

  // Count citations across all written sections
  const totalCitations = sections.reduce((sum, [, content]) => {
    const text = typeof content === 'string' ? content : '';
    return sum + (text.match(/\[\[itemId:\d+\]\]/g) || []).length;
  }, 0);

  return `## Writing Progress: ${sections.length} sections completed (${totalCitations} citations)`;
}

function buildWarningsInfo(state: RunState): string | null {
  const warnings: string[] = [
    ...(state.mutable._stagnationWarnings || []),
    ...(state.mutable._qualityWarnings || []),
  ];

  if (warnings.length === 0) return null;

  // Show up to 3 most recent warnings
  const recent = warnings.slice(-3);
  return `## Active Warnings (${warnings.length} total):\n${recent.map(w => `- ${w}`).join('\n')}`;
}
