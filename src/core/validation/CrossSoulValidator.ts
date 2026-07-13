/**
 * CrossSoulValidator — Cross-soul review for research reports.
 *
 * Uses a different soul (peer-reviewer) to review the report produced by
 * the main pipeline. Satisfies the "Cross-Soul Validation" principle:
 * the reviewer has a different cognitive stance from the writer.
 *
 * Integration point: research-task.ts review phase onPhaseComplete.
 */

import type { ReviewResult } from './types';
import { buildReviewMessage } from './reviewPrompt';
import { parseReviewResult, reviewToWarnings } from './parseReview';
import type { RunState } from '../pipeline/types';

/** Read-only tool whitelist for the reviewer soul. No search/import — only reading. */
const REVIEWER_TOOLS = [
  'get-item-notes',
  'get-pdf-text',
  'get-pdf-body-text',
  'get-annotations',
  'qa-paper-fulltext',
  'search-library',
  'get-item',
  'get-related-items',
];

/** Max wait time for the reviewer (5 minutes). */
const REVIEWER_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Run a cross-soul review of the completed research report.
 *
 * Creates a new AgentEngine instance with the peer-reviewer soul,
 * sends the report for structured review, parses the result,
 * and returns warnings for pipeline integration.
 *
 * @param state - Current pipeline RunState (used for evidence manifest, outline, report content)
 * @returns warnings array (empty if no issues found, merged into pipeline warnings)
 */
export async function review(state: RunState): Promise<string[]> {
  const reportContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';
  // Skip cross-soul review when the report is too short to produce a meaningful review.
  // A 500-char floor prevents the reviewer from receiving an empty/thin report that
  // would cause JSON parse failures and spurious "revise" warnings downstream.
  if (!reportContent?.trim() || reportContent.trim().length < 500) {
    return reportContent?.trim().length > 0
      ? [`[CrossSoul] Skipped — report too short for meaningful review (${reportContent.trim().length} chars, minimum 500)`]
      : [];
  }

  const outline = state.phaseOutputs['outline'] || '';
  // Evidence manifest from the adapter's summary (mutable._evidenceManifest is never set by pipeline)
  const evidenceManifest = (state.mutable._evidence as any)?.getManifestSummary?.(3000) || '';

  let reviewer: any = null;
  try {
    // Dynamic import to avoid circular dependencies at module load time
    const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');

    // Create isolated agent for the reviewer
    reviewer = new AgentEngineClass();

    // Build the user message with report content + evidence
    const userMessage = buildReviewMessage(reportContent, evidenceManifest, outline);

    // Execute the review with peer-reviewer soul (different cognitive stance)
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    let result: any;
    try {
      result = await Promise.race([
        reviewer.execute({
          message: userMessage,
          soulId: 'peer-reviewer',
          conversationHistory: [],
          allowedTools: REVIEWER_TOOLS,
          disableVerification: true,
          idleTimeoutMs: REVIEWER_TIMEOUT_MS,
        }),
        new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(
            () => reject(new Error('Cross-soul review timed out')),
            REVIEWER_TIMEOUT_MS,
          );
        }),
      ]);
    } finally {
      // Clear the timeout when execute wins the race — otherwise the handle
      // lingers until REVIEWER_TIMEOUT_MS elapses (5 min), delaying GC.
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }

    // Parse the structured review result
    const rawContent = result?.content || '';
    Zotero.debug(`[Leadero] CrossSoulValidator: reviewer rawContent length=${rawContent.length}, soulId=peer-reviewer`);
    const reviewResult = parseReviewResult(rawContent, 'peer-reviewer');

    // Convert to warning strings for pipeline integration
    const warnings = reviewToWarnings(reviewResult);

    // Store full review result in mutable for potential future use
    state.mutable._crossSoulReview = reviewResult;

    return warnings;
  } catch (err) {
    Zotero.debug(`[Leadero] CrossSoulValidator: review failed, degrading to skip: ${err}`);
    return [];
  } finally {
    // Always cancel the reviewer to release resources (executionLock, timers).
    // Must be in finally — timeout path jumps to catch and skips try-body cleanup.
    if (reviewer) {
      try { reviewer.cancelExecution(); } catch { /* non-blocking */ }
    }
  }
}
