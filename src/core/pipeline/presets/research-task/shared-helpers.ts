/**
 * Shared helpers for research-task preset.
 *
 * Pure functions and shared utilities used across multiple phase hooks.
 * Has no dependency on any other research-task/* file.
 */

import type { PhaseContext } from "../../types";
import type { RunState } from "../../types";
import { EvidenceChain } from "../../../research/EvidenceChain";
import { parsePaperAnatomy } from "../../../research/PaperAnatomyParser";
import { hashClaim } from "../../../research/claimIdHash";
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
 * Paper Anatomy: Parse the combined paper-anatomy block from LLM output
 * and wire all three layers (claims, arguments, uncertainty) in one pass.
 *
 * ONE parse → THREE stores. Called from onSubTaskComplete hooks.
 * Robust: if anything fails, records to _evidenceErrors and continues.
 */
export async function linkAllPaperAnatomyLayers(
  output: string,
  state: RunState,
): Promise<void> {
  try {
    const anatomy = parsePaperAnatomy(output);

    // Layer 1: claim-evidence links → EvidenceChain (sync, in-memory)
    if (anatomy.links.length > 0) {
      const chain = ensureEvidenceChain(state);
      for (const link of anatomy.links) {
        chain.linkClaimToEvidence(
          hashClaim(link.claim),
          String(link.evidenceItemId),
          link.relation,
        );
      }
      state.mutable._claimEvidenceLinkedCount =
        (state.mutable._claimEvidenceLinkedCount || 0) + anatomy.links.length;
    }

    // Layer 2: Toulmin arguments → ArgumentStore (async, persisted)
    if (anatomy.arguments.length > 0) {
      const { default: argumentStore } = await import("../../../brain/ArgumentStore");
      let stored = 0;
      for (const arg of anatomy.arguments) {
        const id = await argumentStore.storeArgument(arg);
        if (id > 0) stored++;
      }
      state.mutable._toulminArgCount = (state.mutable._toulminArgCount || 0) + stored;
    }

    // Layer 3: uncertainty signals → UncertaintyStore (async, persisted)
    if (anatomy.signals.length > 0) {
      const { default: uncertaintyStore } = await import("../../../brain/UncertaintyStore");
      let stored = 0;
      for (const s of anatomy.signals) {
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
    }
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
    state.mutable._evidenceErrors.push(`paper-anatomy linking failed: ${errMsg.slice(0, 120)}`);
  }
}

// ── Agent Preamble Stripping ──

/**
 * Preamble budget: prose before the first markdown heading is only treated as
 * strippable agent chatter when it stays under this many characters. A real
 * report intro paragraph can be long; model apologies ("I cannot create a
 * note due to the current whitebox interrupt…") are short.
 */
const MAX_PREAMBLE_CHARS = 600;

/** ATX heading line: 1-6 #'s followed by a title (`# Title`, `## Section`). */
const ATX_HEADING_RE = /^#{1,6}\s+\S/;

/**
 * Strip conversational agent preamble that precedes the actual report body.
 *
 * LLM agents sometimes prefix their deliverable with meta-commentary — e.g.
 * after a tool call is blocked during a whitebox interrupt, the model may
 * write "I cannot create a new note due to the current whitebox interrupt.
 * Instead, I will provide the complete revised report directly in this
 * response…" before the report itself. Without stripping, that chatter ships
 * verbatim as the report's opening paragraph.
 *
 * Conservative by design:
 *   - no-op when the content already starts with a heading;
 *   - only strips prose BEFORE the first ATX heading (`#`…`######`);
 *   - only strips when the preamble stays under MAX_PREAMBLE_CHARS — longer
 *     leading prose is treated as a legitimate (heading-less) report intro
 *     and kept intact;
 *   - never touches anything after the first heading.
 */
export function stripAgentPreamble(content: string): string {
  const trimmed = (content || '').replace(/^\s+/, '');
  if (!trimmed || ATX_HEADING_RE.test(trimmed)) return trimmed;

  const lines = trimmed.split('\n');
  let scanned = 0;
  for (let i = 0; i < lines.length; i++) {
    if (ATX_HEADING_RE.test(lines[i])) {
      // Found the report start — drop the prose above it.
      try {
        Zotero.debug(
          `[Leadero] review output: stripped ${i} preamble line(s) of agent chatter`,
        );
      } catch {
        // debug unavailable in some contexts — stripping still proceeds
      }
      return lines.slice(i).join('\n');
    }
    scanned += lines[i].length + 1;
    if (scanned > MAX_PREAMBLE_CHARS) break;
  }
  return trimmed;
}
