/**
 * CrossSoulValidator — Cross-soul review for research reports.
 *
 * Uses a different soul (peer-reviewer) to review the report produced by
 * the main pipeline. Satisfies the "Cross-Soul Validation" principle:
 * the reviewer has a different cognitive stance from the writer.
 *
 * Integration point: research-task.ts review phase onPhaseComplete.
 *
 * Silent-failure visibility (archive/research-lifecycle-critique.md §4.2):
 * Every path that previously returned `[]` (empty warnings) now returns a
 * user-visible warning string, because a green checkmark on a report that
 * was never actually reviewed is a trust-killer. The only path that returns
 * a genuinely empty array is a successful review that found no issues.
 */

import type {} from './types';
import { buildReviewMessage } from './reviewPrompt';
import { parseReviewResult, reviewToWarnings } from './parseReview';
import type { RunState } from '../pipeline/types';
import { getString } from '../../utils/locale';
import { toErrorMessage } from '../../utils/error';

/** Read-only tool whitelist for the reviewer soul. No search/import — only reading. */
const REVIEWER_TOOLS = [
  'get-item',
  'read-document',
  'get-pdf-body-text',
  'get-annotations',
  'qa-paper-fulltext',
  'search-items',
  'get-item',
  // L-39: 'get-related-items' removed — no such tool id exists.
];

/** Max wait time for the reviewer (5 minutes). */
const REVIEWER_TIMEOUT_MS = 5 * 60 * 1000;

/** Sentinel message used by the timeout promise so the catch can detect it. */
const TIMEOUT_ERROR_MESSAGE = 'Cross-soul review timed out';

/** Minimum report length (in chars) for a meaningful peer review. */
const MIN_REPORT_LENGTH = 500;

/**
 * Run a cross-soul review of the completed research report.
 *
 * Creates a new AgentEngine instance with the peer-reviewer soul,
 * sends the report for structured review, parses the result,
 * and returns warnings for pipeline integration.
 *
 * Visibility contract: every failure/skip path returns a non-empty array of
 * user-visible warning strings (so the caller surfaces them). Only a
 * successful, issue-free review returns `[]`.
 *
 * @param state - Current pipeline RunState (used for evidence manifest, outline, report content)
 * @returns warnings array (empty ONLY when review ran successfully and found no issues)
 */
export async function review(state: RunState): Promise<string[]> {
  const reportContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';

  // Skip cross-soul review when the report is too short to produce a meaningful review.
  // A 500-char floor prevents the reviewer from receiving an empty/thin report that
  // would cause JSON parse failures and spurious "revise" warnings downstream.
  //
  // This is a legitimate skip (not a failure), but it still must be user-visible:
  // an empty report that silently produces a green checkmark is misleading. Surface
  // a localized "skipped — too short" note so the user knows review did not run.
  const reportLength = reportContent?.trim().length ?? 0;
  if (reportLength < MIN_REPORT_LENGTH) {
    return [
      getString('research-warning-cross-soul-skipped-short', {
        args: { length: reportLength, minimum: MIN_REPORT_LENGTH },
      }),
    ];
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
            () => reject(new Error(TIMEOUT_ERROR_MESSAGE)),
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

    // Layer-3 raw-text fallback inside parseReviewResult never throws, but when it
    // fires the reviewer produced unstructured output — surface that as a distinct,
    // user-visible signal so the report doesn't show a clean checkmark over an
    // unparseable review. Detect via the Layer-3 marker suggestion string.
    const reviewResult = parseReviewResult(rawContent, 'peer-reviewer');
    const usedLayer3Fallback = reviewResult.findings.some(
      f => f.suggestion === 'Reviewer produced unstructured output — review the full reviewer response manually.',
    );

    // Convert to warning strings for pipeline integration
    const warnings = reviewToWarnings(reviewResult);

    // Store full review result in mutable for potential future use
    state.mutable._crossSoulReview = reviewResult;

    // If parsing fell all the way through to the raw-text fallback, prepend a
    // user-visible degradation note. The existing findings-derived warnings may
    // still be empty (overallAssessment is 'approve' in that branch), so without
    // this the user would see no signal at all.
    if (usedLayer3Fallback) {
      warnings.unshift(
        getString('research-warning-cross-soul-degraded-parse'),
      );
    }

    return warnings;
  } catch (err) {
    // Previously this swallowed ALL errors and returned `[]`, producing a green
    // checkmark over a report that was never reviewed (timeout, engine crash,
    // cancelled execution, etc.). Now surface a user-visible, localized warning
    // distinguishing the timeout case from generic failures.
    const errMsg = toErrorMessage(err);
    const isTimeout = errMsg === TIMEOUT_ERROR_MESSAGE;
    Zotero.debug(`[Leadero] CrossSoulValidator: review failed, degrading to skip: ${errMsg}`);
    return [
      getString('research-warning-cross-soul-skipped', {
        args: {
          detail: isTimeout
            ? getString('research-warning-cross-soul-timeout')
            : errMsg,
        },
      }),
    ];
  } finally {
    // Always cancel the reviewer to release resources (executionLock, timers).
    // Must be in finally — timeout path jumps to catch and skips try-body cleanup.
    if (reviewer) {
      try { reviewer.cancelExecution(); } catch (e) {         Zotero.debug("[Leadero] src\core\validation\CrossSoulValidator: " + e);  /* non-blocking */ }
    }
  }
}
