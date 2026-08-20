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
import { getPref } from "../../../../utils/prefs";
import {
  resolveLayer2Fields,
  buildBibliographyYamlBlock,
  computeBoundaryHash,
  buildBoundaryMarker,
  enrichCitationMarkers,
} from "../../../research/BibliographyEnrichment";

export async function buildResult(
  state: any,
  opts?: { partial?: boolean },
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

  // Surface retracted citations as an explicit warning.
  // C6: wrap in partial guard — buildResult runs once on truncation and again
  // on completion; without this the warning is pushed twice (once per call),
  // duplicating it in the final warnings list.
  if (!opts?.partial && verify.retractedCount > 0) {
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
      const SEARCH_TOOLS_FALLBACK = ['search-web', 'search-items', 'search-online-papers'];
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
      // Layer 1 citation 链接 + Layer 2 开放格式元数据（author/year/title/doi/
      // bibtex/csljson 等）。resolveLayer2Fields 全守卫，item 不可解析时返回 {}。
      return {
        itemId: e.parentItemId,
        citation: `[${e.title || 'Untitled'}](zotero://select?itemId=${e.parentItemId})`,
        type: e.type,
        excerpt: e.excerpt,
        confidence: e.confidence,
        ...resolveLayer2Fields(e.parentItemId),
      };
    }
    if (e.type === 'webpage') {
      return {
        noteId: e.noteId,
        citation: `[${e.title || 'Untitled'}](${e.source || ''})`,
        type: e.type,
        excerpt: e.excerpt,
        confidence: e.confidence,
      };
    }
    if (e.type === 'academic-search') {
      return {
        noteId: e.noteId,
        citation: getString('research-academic-search', { args: { source: e.source || '' } }),
        type: e.type,
        excerpt: e.excerpt,
        confidence: e.confidence,
      };
    }
    return {
      noteId: e.noteId,
      citation: e.title || 'Untitled',
      type: e.type || 'other',
      excerpt: e.excerpt,
      confidence: e.confidence,
    };
  });

  // Confidence = weighted score reflecting citation correctness, content quality,
  // dimension coverage, and cross-soul review assessment.
  //
  // FIX (#5): previously this was a simple (total - flagged) / total, which ignored
  // quality warnings, dimension coverage, and cross-soul verdict. A report with
  // perfect citations but "reject" from peer review would show 100% confidence.
  const qualityWarningsCount = (state.mutable._qualityWarnings || []).length
    + ((state.mutable as any)._crossSoulWarnings || []).length;
  const dimensionCoverage = state.mutable[DIMENSION_COVERAGE_KEY] as DimensionCoverageSnapshot | undefined;
  const crossSoulAssessment = (state.mutable as any)._crossSoulReview?.overallAssessment;

  let confidence: number | null;
  if (usedFallback) {
    // FIX (H7): verify against the PRE-cleaning content so the denominator
    // matches fallbackVerify's counts, then adopt the cleaned content so the
    // saved report and bibliography stay consistent with the confidence value.
    const fallbackVerify = await verifyCitations(effectiveContent, state);
    effectiveContent = fallbackVerify.content;
    confidence = calculateConfidence(
      fallbackVerify.totalCitations,
      fallbackVerify.invalidCount,
      fallbackVerify.unverifiedCount,
      fallbackVerify.lowSimCount,
      qualityWarningsCount,
      dimensionCoverage?.ratio,
      crossSoulAssessment,
      fallbackVerify.retractedCount,
      dimensionCoverage?.threshold,
    );
    // Flag that this report was assembled from fallback content — the review
    // phase did not produce a final merged report, so confidence reflects
    // un-reviewed section drafts, not a vetted synthesis.
    // C6: wrap in partial guard (same reason as the retracted push above).
    if (!opts?.partial) {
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
    }
  } else {
    // C2: pass verify.totalCitations (post-normalization count) as the
    // denominator, matching the numerator's counting basis.
    confidence = calculateConfidence(
      verify.totalCitations,
      verify.invalidCount,
      verify.unverifiedCount,
      verify.lowSimCount,
      qualityWarningsCount,
      dimensionCoverage?.ratio,
      crossSoulAssessment,
      verify.retractedCount,
      dimensionCoverage?.threshold,
    );
  }

  // ── Layer 2：自包含可移植报告补全 ──
  // 三项追加，让一份 Markdown 报告脱离 Zotero 后仍完整可用（§10/§11/§9.5A）：
  //   1) References：CSL 渲染的参考文献段（人可读，自然流向 Zotero note + DOCX）
  //   2) Bibliography Data：YAML 书目附录（机器可读，供 Pandoc / BibTeX 工具消费）
  //   3) verified-boundary 哈希标记：声明"标记之前均为 Leadero 生成并验证"
  // 这些追加发生在 confidence 计算之后，不影响置信度；在 note 保存之前，故 note 与
  // reportContent 共享同一份富内容。citationStyle 解析：文档级 > 全局 pref > "apa"。
  const citationStyle = getPref('research.citationStyle') || 'apa';

  // 0) 引用标记内嵌最小证据包（§8 跨设备韧性）：把 [[itemId:N]] 解析成
  //    [[itemId:N|title=…|doi=…|url=…|verified=…]]，使他设备索引未同步时前端
  //    仍能展示标题/DOI。在 note 保存之前执行，note 路径会剥离 |meta（自带 itemData）。
  try {
    effectiveContent = enrichCitationMarkers(effectiveContent);
  } catch (e) {
    Zotero.debug(`[Leadero] result-builder: citation marker enrichment failed (non-blocking): ${e}`);
  }
  // 一致性：按正文中首次出现顺序排列，使数值型样式（IEEE / GB/T 7714 numeric）的
  // References 编号与文内 [i]（前端 resolveCitations 同样按首次出现编号）对齐。
  // 未在正文引用的证据条目排在末尾（保留不丢失）。
  const citedInOrder: number[] = [];
  const citedSeen = new Set<number>();
  for (const m of (effectiveContent || '').matchAll(/\[\[itemId:(\d+)/g)) {
    const id = Number(m[1]);
    if (Number.isFinite(id) && !citedSeen.has(id)) {
      citedSeen.add(id);
      citedInOrder.push(id);
    }
  }
  const bibItemIds = [
    ...citedInOrder.filter((id) => bibliography.some((b: any) => b.itemId === id)),
    ...bibliography
      .map((b: any) => b.itemId)
      .filter(
        (id: any): id is number => typeof id === 'number' && !citedSeen.has(id),
      ),
  ];

  // L4-1: Build paragraph-level evidence map for whitebox display.
  // Built before References/Bibliography/boundary sections are appended
  // so section titles and paragraph indices match the agent-written body.
  const paragraphEvidenceMap: Record<string, Array<{ paraIndex: number; itemIds: number[] }>> = {};
  if (effectiveContent) {
    const sectionBlocks = effectiveContent.split(/\n(?=##\s)/);
    for (const block of sectionBlocks) {
      const titleMatch = block.match(/^##\s+(.+)/m);
      const title = titleMatch ? titleMatch[1].trim() : "";
      if (!title) continue;
      const body = block.replace(/^##\s+.+$/m, "").trim();
      if (!body) continue;
      const paragraphs = body.split(/\n\n+/).filter((p: string) => p.trim());
      const entries: Array<{ paraIndex: number; itemIds: number[] }> = [];
      for (let i = 0; i < paragraphs.length; i++) {
        const matches = [...paragraphs[i].matchAll(/\[\[itemId:(\d+)/g)];
        const ids = matches.map(m => Number(m[1]));
        if (ids.length > 0) {
          entries.push({ paraIndex: i, itemIds: [...new Set(ids)] });
        }
      }
      if (entries.length > 0) {
        paragraphEvidenceMap[title] = entries;
      }
    }
  }

  // 1) References（CSL 渲染）
  let referencesSection = '';
  if (bibItemIds.length > 0) {
    try {
      const citeManager = (await import('../../../citation/CiteManager')).default;
      const rendered = await citeManager.makeBibliography(bibItemIds, citationStyle);
      if (rendered && rendered.trim()) {
        // NOTE: auto-generated section headings use literals for now; add
        // FluentMessageID keys (research-references-section / research-bibliography-data-section)
        // to addon/locale/*/addon.ftl before shipping if localization is desired.
        referencesSection = `\n\n## References\n\n${rendered.trim()}\n`;
      }
    } catch (e) {
      Zotero.debug(`[Leadero] result-builder: references rendering failed (non-blocking): ${e}`);
    }
  }
  effectiveContent = (effectiveContent || '') + referencesSection;

  // 2) Bibliography Data（YAML 附录）
  const yamlBlock = buildBibliographyYamlBlock(bibliography);
  if (yamlBlock) {
    effectiveContent = effectiveContent + `\n\n## Bibliography Data\n\n` + yamlBlock;
  }

  // 3) 验证边界哈希标记（哈希覆盖标记之前的全部内容）
  try {
    const digest = await computeBoundaryHash(effectiveContent);
    effectiveContent = effectiveContent + `\n\n${buildBoundaryMarker(digest)}\n`;
  } catch (e) {
    Zotero.debug(`[Leadero] result-builder: boundary marker failed (non-blocking): ${e}`);
  }

  // Save report note with structured header (Orchestrator.saveReportNote parity).
  // Prefers subCollectionId (Evidence sub-collection) over the top-level output collection.
  let reportNoteId: number | undefined;
  // M-P5-2: skip durable side effects on the truncation path ({ partial: true }).
  // The completion path's buildResult runs them once. Without this, truncation→
  // resume created duplicate report notes, double-archived keywords, and
  // advanced the theme cursor in a run that never completed.
  if (!opts?.partial) {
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
  } // end M-P5-2 partial guard

  // ── Caveat banner: honest positioning of what verification does/doesn't guarantee ──
  // Always present as the first warning so users understand the report's
  // verification scope before relying on it. Citation existence and metadata
  // integrity are checked; interpretation correctness, balance, and currency
  // are NOT. See archive/research-lifecycle-critique.md §7.
  const caveatWarning = getString('research-caveat-expert-review-required');

  // R7: HypothesisTree dead code removed — the tree was initialized and
  // serialized but never mutated (no fork/addEvidence calls anywhere in the
  // codebase), so tree.size() > 1 was always false and hypothesisWarnings
  // was always empty.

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
    // Phase 4: capture evidence summary for frontend whitebox display
    const evidenceSummary =
      chain instanceof EvidenceChain ? chain.getEvidenceSummary() : null;
    if (evidenceSummary) {
      state.mutable._evidenceSummary = evidenceSummary;
    }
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
  // M-P5-2: skip on the truncation/partial path — the cursor must only advance
  // when the run actually completes.
  if (!opts?.partial) {
    try {
      const themeId = state.config.params?.themeId as string | undefined;
      if (themeId) {
        await advanceThemeCursor(themeId);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] buildResult: theme cursor advance failed (non-blocking): ${e}`);
    }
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
      // Phase 4: EvidenceChain summary for frontend whitebox confidence display
      evidenceSummary: state.mutable._evidenceSummary || undefined,
      // Phase 5: full audit trail (unbounded, not sent to AI) + user interventions
      fullTrace: state.mutable._fullTrace || [],
      userInterventions: state.mutable._userInterventions || [],
      // Structured report (Orchestrator.ResearchReport parity)
      report: {
        title: getString('research-report-title', { args: { question: (config.question || '').slice(0, 50) } }),
        fullContent: effectiveContent,
        bibliography,
        summary: effectiveContent.slice(0, 500),
        confidence,
        citationStyle,
        sections: (() => {
          const matches = effectiveContent.match(/^##\s+.+$/gm);
          return matches ? matches.map(s => s.replace(/^##\s*/, '').trim()) : [];
        })(),
        warnings: [
          caveatWarning,
          ...(state.mutable._stagnationWarnings || []),
          ...(state.mutable._qualityWarnings || []),
          ...((state.mutable as any)._crossSoulWarnings || []),
          ...(state.mutable._evidenceErrors || []),
          ...beliefConflictWarnings,
          ...revisionWarnings,
          ...epistemicRiskWarnings,
          ...metadataWarnings,
        ],
        // Structured per-dimension coverage (consumed by frontend radar chart).
        // Written by checkDimensionCoverage during the section-writing qualityGate.
        // Optional: absent when CoverageCheck never ran (e.g. no dimensions discovered).
        dimensionCoverage: state.mutable[DIMENSION_COVERAGE_KEY] || undefined,
        // Paper Anatomy: three new structured fields from the deep extraction layers.
        // Optional: absent when no toulmin/uncertainty data was extracted.
        toulminArgCount: state.mutable._toulminArgCount || undefined,
        uncertaintySignalCount: state.mutable._uncertaintySignalCount || undefined,
        evidenceErrors: state.mutable._evidenceErrors || undefined,
        // L4-1: paragraph-level evidence mapping for whitebox per-paragraph badges
        paragraphEvidenceMap,
      },
    },
    reportContent: effectiveContent,
    noteIds: reportNoteId ? [reportNoteId] : [],
    confidence: confidence ?? undefined,
    warnings: [
      caveatWarning,
      ...(state.mutable._stagnationWarnings || []),
      ...(state.mutable._qualityWarnings || []),
      ...((state.mutable as any)._crossSoulWarnings || []),
      ...(state.mutable._evidenceErrors || []),
      ...beliefConflictWarnings,
      ...revisionWarnings,
      ...epistemicRiskWarnings,
      ...metadataWarnings,
    ],
    completedAt: Date.now(),
  };
}

