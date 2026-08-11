/**
 * Shared helpers for research-task preset.
 *
 * Pure functions and shared utilities used across multiple phase hooks.
 * Has no dependency on any other research-task/* file.
 */

import type { PhaseContext } from "../../types";
import type { RunState } from "../../types";
import { EvidenceChain } from "../../../research/EvidenceChain";
import { parseClaimEvidenceLinks } from "../../../research/ClaimEvidenceLinkParser";
import { hashClaim } from "../../../research/claimIdHash";
import { parseToulminArgs } from "../../../research/ToulminArgParser";
import { parseUncertaintySignals } from "../../../research/UncertaintyParser";
import {} from "../../../../utils/error";

// ── Constants ──

export const MAX_DIMENSIONS = 10;

// ── Pure Helpers ──

/**
 * Find the dimension index whose label best matches a section title via keyword overlap.
 * Mirrors ResearchOrchestrator's keyword-overlap heuristic so writing phase injects
 * the most relevant investigation summary rather than always picking summaries[0].
 *
 * Returns -1 if no dimension clears the minimum overlap threshold (0.1).
 */
export function findBestDimensionMatch(
  sectionTitle: string,
  dimensions: string[],
): number {
  if (!sectionTitle || !dimensions || dimensions.length === 0) return -1;
  const sectionWords = new Set(
    sectionTitle.toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2),
  );
  if (sectionWords.size === 0) return -1;
  let bestIdx = -1;
  let bestScore = 0.1; // minimum threshold
  for (let i = 0; i < dimensions.length; i++) {
    const dimWords = new Set(
      (dimensions[i] || "").toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2),
    );
    let overlap = 0;
    for (const w of sectionWords) {
      if (dimWords.has(w)) overlap++;
    }
    const score = overlap / sectionWords.size;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Build the closed citation universe prompt fragment.
 * Constrains the writer/reviewer to only cite itemIds present in the evidence store.
 */
export function buildCitationUniverse(ctx: PhaseContext): string {
  const adapter = (ctx.mutable as any)._evidence as
    | { getEntries?: () => Array<{ parentItemId?: number }> }
    | undefined;
  const entries = adapter?.getEntries?.() || [];
  const validItemIds = entries
    .filter((e: any) => e.parentItemId && e.parentItemId > 0)
    .map((e: any) => e.parentItemId!);
  if (validItemIds.length > 0) {
    return `\n## Allowed Citation IDs\nOnly these itemIds may be cited (use [[itemId:N]] format): ${validItemIds.join(", ")}\nCiting any other itemId will be flagged as invalid.`;
  }
  return "";
}

/**
 * Lazy-init _evidenceChain on first access. Avoids needing a
 * pipeline init hook. Stored on state.mutable (Record<string, any>).
 *
 * Module-private: only linkClaimsToEvidence (below) calls this. Dropped the
 * `export` since no external module consumes it.
 */
function ensureEvidenceChain(state: RunState): EvidenceChain {
  let chain = state.mutable._evidenceChain as EvidenceChain | undefined;
  if (!chain) {
    chain = new EvidenceChain();
    state.mutable._evidenceChain = chain;
  }
  return chain;
}

/**
 * Wire claim-evidence links from a sub-task's LLM output into
 * the pipeline's EvidenceChain instance. Called from each phase's
 * onSubTaskComplete hook (exploration/investigation/section-writing).
 *
 * Robust: if _evidenceChain missing or parser fails, silently returns
 * (pipeline must not break on linking failure).
 */
export function linkClaimsToEvidence(output: string, state: RunState): void {
  try {
    const chain = ensureEvidenceChain(state);
    const links = parseClaimEvidenceLinks(output);
    const linkedCount = links.length;
    for (const link of links) {
      const claimId = hashClaim(link.claim);
      chain.linkClaimToEvidence(
        claimId,
        String(link.evidenceItemId),
        link.relation,
      );
    }
    // Track successful linking count for buildResult diagnostics
    if (linkedCount > 0) {
      state.mutable._claimEvidenceLinkedCount = (state.mutable._claimEvidenceLinkedCount || 0) + linkedCount;
    }
  } catch (e) {
    // Explicit degradation: record the error so buildResult can warn users
    // that contradiction detection may be incomplete.
    const errMsg = e instanceof Error ? e.message : String(e);
    if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
    state.mutable._evidenceErrors.push(`claim-evidence linking failed: ${errMsg.slice(0, 120)}`);
  }
}

/**
 * Paper Anatomy — Layer 1: Wire Toulmin arguments from a sub-task's LLM
 * output into the pipeline's argument collection.
 *
 * Called from the same onSubTaskComplete hooks as linkClaimsToEvidence.
 * Stores arguments asynchronously into leadero_arguments via ArgumentStore.
 *
 * The claimId for each argument is hashClaim(claimText), which matches
 * the claimId in EvidenceChain if the LLM aligned claim texts (as instructed).
 */
export async function linkToulminArguments(
  output: string,
  state: RunState,
): Promise<void> {
  try {
    const args = parseToulminArgs(output);
    if (args.length === 0) return;

    const { default: argumentStore } = await import("../../../brain/ArgumentStore");
    let stored = 0;
    for (const arg of args) {
      // sourceItemId is not known at this layer — the pipeline doesn't
      // track which item a claim came from. ArgumentStore will use null.
      const id = await argumentStore.storeArgument(arg);
      if (id > 0) stored++;
    }

    state.mutable._toulminArgCount = (state.mutable._toulminArgCount || 0) + stored;
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
    state.mutable._evidenceErrors.push(`toulmin-args linking failed: ${errMsg.slice(0, 120)}`);
  }
}

/**
 * Paper Anatomy — Layer 3: Wire uncertainty signals from a sub-task's
 * LLM output into the uncertainty signal store.
 *
 * Called from the same onSubTaskComplete hooks as linkClaimsToEvidence.
 * Stores signals asynchronously into leadero_uncertainty_signals.
 */
export async function linkUncertaintySignals(
  output: string,
  state: RunState,
): Promise<void> {
  try {
    const signals = parseUncertaintySignals(output);
    if (signals.length === 0) return;

    const { default: uncertaintyStore } = await import("../../../brain/UncertaintyStore");
    let stored = 0;
    for (const s of signals) {
      await uncertaintyStore.storeSignal({
        targetType: "claim",
        targetId: s.claimId,
        signalType: s.signalType,
        modality: s.modality,
        hedgingWords: s.hedgingWords,
        confidence: s.confidence,
        reason: s.reason,
      });
      stored++;
    }

    state.mutable._uncertaintySignalCount =
      (state.mutable._uncertaintySignalCount || 0) + stored;
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
    state.mutable._evidenceErrors.push(`uncertainty-signals linking failed: ${errMsg.slice(0, 120)}`);
  }
}

/**
 * Paper Anatomy — Convenience: wire all three layers from a sub-task output.
 * Calls linkClaimsToEvidence (sync) + linkToulminArguments + linkUncertaintySignals.
 * Call this from onSubTaskComplete hooks instead of calling all three separately.
 */
export async function linkAllPaperAnatomyLayers(
  output: string,
  state: RunState,
): Promise<void> {
  linkClaimsToEvidence(output, state);
  await Promise.all([
    linkToulminArguments(output, state),
    linkUncertaintySignals(output, state),
  ]);
}
