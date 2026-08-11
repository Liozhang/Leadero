/**
 * buildResult — assemble the final PipelineResult for the research-task preset.
 *
 * Extracted from research-task.ts to keep the main preset file under 1000 lines.
 * Runs citation verification, fallback assembly, bibliography construction,
 * confidence scoring, and aggregates all warning streams.
 */

import { EvidenceChain } from "../../../research/EvidenceChain";
import BrainTriggers from "../../../brain/BrainTriggers";
import { detectConflicts, enrichConflictsWithConcepts, formatConflictReport } from "../../../brain/BeliefRevisor";
import contradictionSync from "../../../brain/domainLens/ContradictionSync";
import { advanceThemeCursor } from "../../../tracking/injectIncrementalEvidence";
import type { ReportHypothesisNode, ReportHypothesisTree } from "../../../research/types";
import {
  verifyCitations,
  calculateConfidence,
  getEvidenceEntries,
  DIMENSION_COVERAGE_KEY,
  type DimensionCoverageSnapshot,
} from "./citation-verification";
import { noteMarkdownToHtml } from "../../../../utils/markdown";
import { getString } from "../../../../utils/locale";
import { toErrorMessage } from "../../../../utils/error";
import { escapeHtml } from "../../../../utils/escapeHtml";
import { truncate } from "../../../../utils/truncate";

export async function buildResult(
  state: any,
): Promise<{
  sessionId: string;
  pipelineType: string;
  data: any;
  reportContent: string;
  noteIds: number[];
  confidence: number | undefined;
  warnings: string[];
  completedAt: number;
}> {
  const reviewContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';
  const sessionId = state.sessionId;
  const config = state.config;

  // Phase 5 completion sequence — flush evidence before reading final entries.
  try { await state.evidenceStore.flush(); } catch (e) { Zotero.debug('[Leadero] research-task: Phase 5 evidence flush failed: ' + e); /* non-blocking */ }

  // Read raw review content for verification.
  const rawContent = typeof reviewContent === 'string' ? reviewContent : String(reviewContent || '');

  // 3-tier citation verification (R9 invalid / P1 unread / R10 low-similarity / R8 retracted).
  const verify = await verifyCitations(rawContent, state);
  const checkedContent = verify.content;

  // Surface retracted citations as an explicit warning
  if (verify.retractedCount > 0) {
    if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
    state.mutable._qualityWarnings.push(
      `[Retracted] ${verify.retractedCount} citation(s) to retracted papers were stripped from the report (detected via Retraction Watch Database)`,
    );
  }

  // Fallback content when review fails (mirrors Orchestrator.buildFallbackContent):
  //   1) section drafts → 2) evidence entries listing → 3) search queries log
  let effectiveContent = checkedContent;
  // usedFallback tracks whether effectiveContent diverged from the verified
  // review output. When true, `verify`'s counts (computed against rawContent)
  // no longer match effectiveContent's citations, so confidence must be
  // re-derived from effectiveContent (see FIX #3 below).
  let usedFallback = false;
  if (!effectiveContent?.trim()) {
    usedFallback = true;
    const draftNoteIds = (state.mutable._sectionDraftNoteIds || []) as number[];
    if (draftNoteIds.length > 0) {
      const drafts = Object.values(state.subTaskOutputs['section-writing'] || {}).filter(Boolean) as string[];
      if (drafts.length > 0) effectiveContent = drafts.join('\n\n');
    }
    if (!effectiveContent?.trim()) {
      const fallbackEntries = getEvidenceEntries(state);
      if (fallbackEntries.length > 0) {
        effectiveContent = fallbackEntries.slice(0, 20).map((e: any) =>
          `• ${e.title || e.type} — ${e.excerpt ? truncate(String(e.excerpt), 100) : ''}`,
        ).join('\n');
      }
      // Third fallback: extract search queries from action log
      const SEARCH_TOOLS_FALLBACK = ['search-web', 'search-library', 'search-online-papers'];
      const searchQueries = state.actionLog
        .filter((a: any) => SEARCH_TOOLS_FALLBACK.includes(a.toolName) && a.success)
        .map((a: any) => {
          try {
            const args = typeof a.arguments === 'string' ? JSON.parse(a.arguments) : a.arguments;
            return args?.query;
          } catch { return null; }
        })
        .filter(Boolean) as string[];
      if (searchQueries.length > 0) {
        const querySection = `\n## Search Queries\n${searchQueries.map(q => `- ${q}`).join('\n')}`;
        effectiveContent = (effectiveContent || '') + querySection;
      }
    }
  }

  // C-B: ensure internal emission blocks are stripped from ALL effectiveContent
  // paths (normal verifyCitations path already strips, but fallback drafts/query
  // paths bypass verifyCitations and may still contain JSON blocks).
  effectiveContent = (effectiveContent || '')
    .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, '')
    .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, '');

  // Build bibliography from evidence entries (Orchestrator parity)
  const evidenceEntries = getEvidenceEntries(state);
  const bibliography = evidenceEntries.map((e: any) => {
    if (e.parentItemId) {
      return {
        itemId: e.parentItemId,
        citation: `[${e.title || 'Untitled'}](zotero://select?itemId=${e.parentItemId})`,
        type: e.type,
        excerpt: e.excerpt,
      };
    }
    if (e.type === 'webpage') {
      return {
        noteId: e.noteId,
        citation: `[${e.title || 'Untitled'}](${e.source || ''})`,
        type: e.type,
        excerpt: e.excerpt,
      };
    }
    if (e.type === 'academic-search') {
      return {
        noteId: e.noteId,
        citation: getString('research-academic-search', { args: { source: e.source || '' } }),
        type: e.type,
        excerpt: e.excerpt,
      };
    }
    return {
      noteId: e.noteId,
      citation: e.title || 'Untitled',
      type: e.type || 'other',
      excerpt: e.excerpt,
    };
  });

  // Confidence = weighted score reflecting citation correctness, content quality,
  // dimension coverage, and cross-soul review assessment.
  //
  // FIX (#5): previously this was a simple (total - flagged) / total, which ignored
  // quality warnings, dimension coverage, and cross-soul verdict. A report with
  // perfect citations but "reject" from peer review would show 100% confidence.
  const qualityWarningsCount = (state.mutable._qualityWarnings || []).length;
  const dimensionCoverage = state.mutable[DIMENSION_COVERAGE_KEY] as DimensionCoverageSnapshot | undefined;
  const crossSoulAssessment = (state.mutable as any)._crossSoulReview?.overallAssessment;

  let confidence: number | null;
  if (usedFallback) {
    const fallbackVerify = await verifyCitations(effectiveContent, state);
    // Re-verification strips invalid citations from effectiveContent; adopt
    // the cleaned content so the saved report and bibliography are consistent
    // with the confidence value.
    effectiveContent = fallbackVerify.content;
    confidence = calculateConfidence(
      effectiveContent,
      fallbackVerify.invalidCount,
      fallbackVerify.unverifiedCount,
      fallbackVerify.lowSimCount,
      qualityWarningsCount,
      dimensionCoverage?.ratio,
      crossSoulAssessment,
      fallbackVerify.retractedCount,
    );
    // Flag that this report was assembled from fallback content — the review
    // phase did not produce a final merged report, so confidence reflects
    // un-reviewed section drafts, not a vetted synthesis.
    if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
    state.mutable._qualityWarnings.push(
      getString('research-warning-fallback-report', {
        args: {
          invalid: fallbackVerify.invalidCount,
          unverified: fallbackVerify.unverifiedCount,
          lowSim: fallbackVerify.lowSimCount,
        },
      }),
    );
  } else {
    confidence = calculateConfidence(
      effectiveContent,
      verify.invalidCount,
      verify.unverifiedCount,
      verify.lowSimCount,
      qualityWarningsCount,
      dimensionCoverage?.ratio,
      crossSoulAssessment,
      verify.retractedCount,
    );
  }

  // Save report note with structured header (Orchestrator.saveReportNote parity).
  // Prefers subCollectionId (Evidence sub-collection) over the top-level output collection.
  let reportNoteId: number | undefined;
  try {
    const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const title = (config.question || '').slice(0, 60);
    const html =
      `<h1>${getString('research-report-note-title')} ${escapeHtml(title)}</h1>\n` +
      `<p><b>${getString('research-generated-at')}</b> ${timestamp}</p><hr/>\n` +
      noteMarkdownToHtml(effectiveContent);
    const note = new Zotero.Item('note');
    note.setNote(html);
    await note.saveTx();
    reportNoteId = note.id;

    const targetCollectionId = state.subCollectionId ?? state.outputCollectionId;
    if (targetCollectionId) {
      const collection = Zotero.Collections.get(targetCollectionId);
      if (collection) await Zotero.DB.executeTransaction(async () => { collection.addItem(note.id); });
    }
  } catch (e) {
    const errMsg = toErrorMessage(e);
    Zotero.debug(`[Leadero] report note save failed: ${errMsg}`);
    if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
    state.mutable._evidenceErrors.push(
      getString('research-warning-report-note-save-failed', { args: { detail: errMsg } }),
    );
  }

  // Archive collected search keywords as a unified note (Orchestrator Phase 5 parity)
  try {
    await state.evidenceStore.archiveAllCollectedKeywords(config.question);
  } catch (e) {
    Zotero.debug(`[Leadero] Failed to archive keywords: ${e}`);
  }

  // Brain learning on all imported papers (Orchestrator Phase 5 parity, fire-and-forget)
  try {
    const importedIds = evidenceEntries
      .filter((e: any) => e.parentItemId && e.parentItemId > 0 && e.type === 'imported')
      .map((e: any) => e.parentItemId);
    const uniqueIds = [...new Set(importedIds)];
    if (uniqueIds.length > 0) {
      await Promise.all(uniqueIds.map(id => BrainTriggers.processItemAuto(id).catch(() => {})));
    }
  } catch { /* non-blocking */ }

  // ── Caveat banner: honest positioning of what verification does/doesn't guarantee ──
  // Always present as the first warning so users understand the report's
  // verification scope before relying on it. Citation existence and metadata
  // integrity are checked; interpretation correctness, balance, and currency
  // are NOT. See research-lifecycle-critique.md §7.
  const caveatWarning = getString('research-caveat-expert-review-required');

  // ── P2-#8: HypothesisTree summary ──
  // Append the tree summary to warnings only when forks were explored.
  // A tree with only the root node (0 forks) is the normal basic-version state
  // and does not need to be surfaced as a warning to the user.
  const hypothesisWarnings: string[] = [];
  try {
    const tree = state.mutable._hypothesisTree as any;
    if (tree && typeof tree.getSummary === 'function') {
      const treeSummary = tree.getSummary();
      // Only include summary if there are forks (nodes > 1)
      if (treeSummary && tree.size?.() > 1) {
        hypothesisWarnings.push(treeSummary);
      }
    }
  } catch { /* non-blocking */ }

  // ── P3-#14: BeliefRevisor — detect evidence contradictions ──
  // Consumes ContradictionRecord[] from EvidenceChain when an instance
  // was attached to state.mutable._evidenceChain (populated by future
  // pipeline hooks that call chain.linkClaimToEvidence). Basic version
  // only FLAGS conflicts — it never mutates Brain concepts.
  //
  // Non-blocking: any failure (missing chain, import error, etc.) is
  // swallowed. The warnings array stays clean when there is nothing to
  // report. The structured Conflict[] is stored on mutable so downstream
  // consumers (UI, future auto-revision) can read it without re-parsing
  // the warnings string.
  const beliefConflictWarnings: string[] = [];
  try {
    // I7: use instanceof instead of duck-type — prevents silent failure if
    // EvidenceChain.detectContradictions is ever renamed.
    const chain = state.mutable._evidenceChain;
    const contradictions =
      chain instanceof EvidenceChain ? chain.detectContradictions() : [];
    const conflicts = detectConflicts(contradictions);
    // Paper Anatomy: enrich conflicts with conceptIds + auto-downgrade modality
    await enrichConflictsWithConcepts(conflicts);
    if (conflicts.length > 0) {
      const report = formatConflictReport(conflicts);
      if (report) beliefConflictWarnings.push(report);
      state.mutable._beliefConflicts = conflicts;
    }
    // ── Task 7: ContradictionSync — persist contradictions to Lens table ──
    // Reuses the `contradictions` array already produced above. Non-fatal:
    // wrapped in its own try/catch so a sync failure never blocks the
    // pipeline and never confuses the BeliefRevisor error path.
    if (contradictions.length > 0) {
      try {
        await contradictionSync.syncFromRecords(contradictions, {
          inquiryId: null,
        });
      } catch (syncErr) {
        Zotero.debug(
          `[Leadero] research-task: ContradictionSync failed (non-blocking): ${syncErr}`,
        );
      }
    }
  } catch (e) {
    Zotero.debug(`[Leadero] research-task: BeliefRevisor failed (non-blocking): ${e}`);
  }

  // ── Revision guidance from Cross-Soul review (FIX #1) ──
  // _revisionInstructions was populated in the review phase onPhaseComplete
  // when the peer-reviewer assessed 'revise' or 'reject'. Previously this
  // text was appended to the report body (phaseOutputs['review']), leaking
  // agent-internal "Revision Instructions" into the user-facing report. Now
  // it is surfaced only as a warning so the user sees the review verdict
  // without polluting the report content.
  const revisionWarnings: string[] = [];
  const revisionInstructions = (state.mutable as any)._revisionInstructions as string | undefined;
  if (revisionInstructions?.trim()) {
    revisionWarnings.push(revisionInstructions.trim());
  }

  // ── Paper Anatomy: Epistemic risk warning from uncertainty signals ──
  // Scans all claims tracked by EvidenceChain, queries UncertaintyStore for
  // their aggregated uncertainty scores, and surfaces the top high-risk
  // claims (score > 0.7) as a warning so the user knows which claims carry
  // the most epistemic risk before relying on the report.
  const epistemicRiskWarnings: string[] = [];
  try {
    const chain = state.mutable._evidenceChain as EvidenceChain | undefined;
    if (chain) {
      const { default: uncertaintyStore } = await import("../../../brain/UncertaintyStore");
      // Collect all claimIds from the serialized chain state
      const serialized = chain.serialize?.();
      const parsed = serialized ? JSON.parse(serialized) : { links: [], claims: [] };
      const claimIdSet = new Set<string>();
      for (const link of parsed.links || []) {
        if (link.claimId) claimIdSet.add(link.claimId);
      }
      for (const claimId of parsed.claims || []) {
        claimIdSet.add(claimId);
      }

      // Query uncertainty for each claim, collect high-risk ones.
      // ClaimAnatomySummary has signals[] (each with confidence) and netConfidence.
      // Compute an effective uncertainty score: 1 - netConfidence, boosted by
      // the number of negative signals.
      const highRiskClaims: { claimId: string; score: number; signalCount: number }[] = [];
      for (const claimId of claimIdSet) {
        const summary = await uncertaintyStore.aggregateForClaim(claimId);
        // Effective uncertainty: high when netConfidence is low AND many signals exist
        const effectiveScore = Math.min(1, (1 - summary.netConfidence) * 0.5 + summary.signals.length * 0.1);
        if (effectiveScore > 0.7) {
          highRiskClaims.push({
            claimId,
            score: effectiveScore,
            signalCount: summary.signals.length,
          });
        }
      }

      if (highRiskClaims.length > 0) {
        // Sort by score descending, take top 5
        highRiskClaims.sort((a, b) => b.score - a.score);
        const top = highRiskClaims.slice(0, 5);
        const lines = top.map(
          (c) => `  - [${c.claimId}] uncertainty ${(c.score * 100).toFixed(0)}% (${c.signalCount} signals)`,
        );
        epistemicRiskWarnings.push(
          `[Epistemic Risk] ${highRiskClaims.length} claim(s) carry high uncertainty:\n${lines.join("\n")}`,
        );
      }
    }
  } catch (e) {
    Zotero.debug(`[Leadero] result-builder: epistemic risk scan failed (non-blocking): ${e}`);
  }

  // ── Metadata verification warnings ──
  // MetadataVerifier (run during the review phase because
  // disableMetadataVerification: false) flags paper titles/years near
  // [[itemId:N]] citations that look fabricated (trigram similarity in the
  // 0.1–0.7 band vs. the real Zotero record, or year differing by > 1).
  // Each mismatch becomes a user-visible warning so the user can spot
  // AI-invented bibliographic data at a glance.
  const metadataWarnings: string[] = [];
  const metadataMismatches = (state.mutable as any)._metadataMismatches as
    | Array<{ itemId: number; field: 'title' | 'year'; aiSaid: string; zoteroSays: string; similarity?: number }>
    | undefined;
  if (metadataMismatches && metadataMismatches.length > 0) {
    for (const m of metadataMismatches) {
      if (m.field === 'title') {
        const simSuffix = m.similarity != null ? ` (similarity ${m.similarity.toFixed(2)})` : '';
        metadataWarnings.push(
          getString('research-warning-metadata-title-mismatch', {
            args: {
              itemId: m.itemId,
              aiSaid: m.aiSaid,
              zoteroSays: m.zoteroSays,
              detail: simSuffix,
            },
          }),
        );
      } else if (m.field === 'year') {
        metadataWarnings.push(
          getString('research-warning-metadata-year-mismatch', {
            args: {
              itemId: m.itemId,
              aiSaid: m.aiSaid,
              zoteroSays: m.zoteroSays,
            },
          }),
        );
      }
    }
  }

  // ── Tracking backflow (T7): advance the theme's research cursor so the next
  // run only sees events newer than this one. Best-effort + non-blocking.
  try {
    const themeId = state.config.params?.themeId as string | undefined;
    if (themeId) {
      await advanceThemeCursor(themeId);
    }
  } catch (e) {
    Zotero.debug(`[Leadero] buildResult: theme cursor advance failed (non-blocking): ${e}`);
  }

  return {
    sessionId,
    pipelineType: 'research-task',
    data: {
      phaseOutputs: state.phaseOutputs,
      evidenceEntries: evidenceEntries.map((e: any) => ({
        text: String(e.excerpt || e.content || '').slice(0, 200),
        source: e.title || e.source || 'Unknown',
        type: e.type || 'unknown',
      })),
      learningsCount: state.mutable.learnings?.length ?? 0,
      // Structured report (Orchestrator.ResearchReport parity)
      report: {
        title: getString('research-report-title', { args: { question: (config.question || '').slice(0, 50) } }),
        fullContent: effectiveContent,
        bibliography,
        summary: effectiveContent.slice(0, 500),
        confidence,
        sections: (() => {
          const matches = effectiveContent.match(/^##\s+.+$/gm);
          return matches ? matches.map(s => s.replace(/^##\s*/, '').trim()) : [];
        })(),
        warnings: [
          caveatWarning,
          ...(state.mutable._stagnationWarnings || []),
          ...(state.mutable._qualityWarnings || []),
          ...(state.mutable._evidenceErrors || []),
          ...hypothesisWarnings,
          ...beliefConflictWarnings,
          ...revisionWarnings,
          ...epistemicRiskWarnings,
          ...metadataWarnings,
        ],
        // Structured per-dimension coverage (consumed by frontend radar chart).
        // Written by checkDimensionCoverage during the section-writing qualityGate.
        // Optional: absent when CoverageCheck never ran (e.g. no dimensions discovered).
        dimensionCoverage: state.mutable[DIMENSION_COVERAGE_KEY] || undefined,
        // Serializable hypothesis tree (C6 persistence). Without this, the
        // fork/abandon/complete evolution is lost when the session ends.
        // Built from the runtime HypothesisTree via serialize(), stripped of
        // phaseSnapshot (bulky/internal) and nextForkId (internal counter).
        hypothesisTree: buildHypothesisSnapshot(state.mutable._hypothesisTree),
        // Paper Anatomy: three new structured fields from the deep extraction layers.
        // Optional: absent when no toulmin/uncertainty data was extracted.
        toulminArgCount: state.mutable._toulminArgCount || undefined,
        uncertaintySignalCount: state.mutable._uncertaintySignalCount || undefined,
        evidenceErrors: state.mutable._evidenceErrors || undefined,
      },
    },
    reportContent: effectiveContent,
    noteIds: reportNoteId ? [reportNoteId] : [],
    confidence: confidence ?? undefined,
    warnings: [
      caveatWarning,
      ...(state.mutable._stagnationWarnings || []),
      ...(state.mutable._qualityWarnings || []),
      ...(state.mutable._evidenceErrors || []),
      ...hypothesisWarnings,
      ...beliefConflictWarnings,
      ...revisionWarnings,
      ...metadataWarnings,
    ],
    completedAt: Date.now(),
  };
}

/**
 * Build a serializable hypothesis-tree snapshot for ResearchReport.
 *
 * Returns undefined when:
 *   - no HypothesisTree was attached to mutable state, or
 *   - the tree has no forks (size ≤ 1) — a root-only tree carries no
 *     evolution history worth persisting (matches the existing
 *     hypothesisWarnings "only when forks" rule).
 *
 * Strips phaseSnapshot (bulky, internal debugging data) and nextForkId
 * (internal counter) so the persisted form stays lean and user-meaningful.
 */
function buildHypothesisSnapshot(tree: any): ReportHypothesisTree | undefined {
  if (!tree || typeof tree.serialize !== 'function' || typeof tree.size !== 'function') {
    return undefined;
  }
  // Root-only tree: nothing to persist (no forks explored).
  if (tree.size() <= 1) return undefined;

  try {
    const parsed = JSON.parse(tree.serialize());
    if (!parsed || !Array.isArray(parsed.nodes) || !parsed.rootId) return undefined;

    const nodes: ReportHypothesisNode[] = parsed.nodes.map((n: any) => ({
      id: String(n.id),
      parentId: n.parentId == null ? null : String(n.parentId),
      hypothesis: String(n.hypothesis ?? ''),
      status: n.status === 'abandoned' || n.status === 'completed' ? n.status : 'active',
      evidenceIds: Array.isArray(n.evidenceIds) ? n.evidenceIds.filter((e: any) => typeof e === 'number') : [],
      confidence: typeof n.confidence === 'number' ? n.confidence : 0,
      createdAtPhase: String(n.createdAtPhase ?? ''),
      createdAt: typeof n.createdAt === 'number' ? n.createdAt : 0,
      children: Array.isArray(n.children) ? n.children.map((c: any) => String(c)) : [],
    }));

    return {
      rootId: String(parsed.rootId),
      activeNodeId: String(parsed.activeNodeId ?? parsed.rootId),
      nodes,
    };
  } catch {
    return undefined;
  }
}
