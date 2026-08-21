/**
 * Writing phase hooks for research-task preset.
 *
 * Handles section-writing phase: buildMessage, parseOutput, onToolResult,
 * onSubTaskComplete, and buildSubTaskLoopMessage.
 */

import type { PhaseContext, SubTaskDef } from "../../types";
import type { RunState } from "../../types";
import { noteMarkdownToHtml } from "../../../../utils/markdown";
import {
  SEARCH_TOOLS_FOR_LEARNINGS,
  appendStructuredLearning,
  smartTruncate,
  recordEvidenceError,
} from "../../shared-hooks";
import {
  findBestDimensionMatch,
  buildCitationUniverse,
  linkAllPaperAnatomyLayers,
} from "./shared-helpers";
import researchGraphTracker from "../../../research/ResearchGraphTracker";
import citationNetwork from "../../../research/CitationNetwork";
import BrainTriggers from "../../../brain/BrainTriggers";

export const writingHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const section = subTask?.payload?.section as
      | { title: string; content: string }
      | undefined;
    const outline = phaseOutputs["outline"] || "";
    const phase2SubTasks =
      subTaskOutputs["investigation"] || subTaskOutputs["deep-dive"] || {};
    const summaries = Object.values(phase2SubTasks);
    // M-P34-1: subTaskOutputs is keyed by numeric sub-index, so Object.keys
    // yields ["0","1",...] — useless for keyword matching (findBestDimensionMatch
    // always returns -1 → every section got dimension 0's context). Use the
    // actual discovered dimension labels (aligned with sub-task order) instead.
    const dimensionLabels =
      (mutable._discoveredDimensions as string[] | undefined) ||
      Object.keys(phase2SubTasks);

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section?.title || "Main Content"}`,
      section?.content ? `\nSection Description: ${section.content}` : "",
      `\n## Full Outline\n${outline.slice(0, 4000)}`,
    ];

    // Best-matching dimension summary (keyword overlap) instead of always picking summaries[0].
    // Falls back to summaries[0] if no dimension clears the threshold so we still inject context.
    if (summaries.length > 0) {
      const sectionTitle = subTask?.label || section?.title || "";
      let bestIdx = findBestDimensionMatch(sectionTitle, dimensionLabels);
      if (bestIdx < 0 || bestIdx >= summaries.length) bestIdx = 0;
      const bestSummary = smartTruncate(String(summaries[bestIdx] || ""), 3000);
      if (bestSummary) {
        parts.push(`\n## Relevant Investigation Context\n${bestSummary}`);
      }
    }

    // Previous section ending for continuity
    if (mutable.prevDraftEnding) {
      parts.push(`\n## Previous Section Ending\n${mutable.prevDraftEnding}`);
    }

    // Evidence manifest
    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 4000)}`);
    }

    // Closed citation universe — only allow citing items we have evidence for
    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    parts.push(
      "\nWrite this section based on the outline and evidence above.",
      "Use inline citations: `[[itemId:N]]` to reference Zotero items.",
      "Write in academic style with clear structure.",
    );

    return parts.join("\n\n");
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    // prevDraftEnding is updated in PipelineEngine.runSubTasks (both main loop
    // and subtask loop), not here. This parseOutput may be overridden by the
    // section-writing hooks in research-task.ts hooks map.
    return { output: content };
  },

  onToolResult: (toolName: string, _args: any, result: any, success: boolean, state: RunState) => {
    if (!success) return;

    // Structured learnings (search tools only, Orchestrator parity).
    // Phase 4 (writing) typically doesn't run searches, but keep the format
    // consistent with Phase 1-2 in case the agent calls a search mid-writing.
    if (SEARCH_TOOLS_FOR_LEARNINGS.has(toolName)) {
      try {
        const argsObj = typeof _args === "string" ? JSON.parse(_args || "{}") : (_args || {});
        const resultObj = typeof result === "string" ? JSON.parse(result || "{}") : (result || {});
        const query = argsObj?.query || "";
        const items = resultObj?.items || resultObj?.articles || resultObj?.data || [];
        const finding = (items as unknown[])
          .slice(0, 3)
          .map((it: any) => it.title || it.name || "")
          .filter(Boolean)
          .join("; ");
        if (query && finding) {
          appendStructuredLearning(state, {
            query,
            source: toolName,
            finding: finding.slice(0, 300),
            dimensionIndex: (state.mutable._currentDimensionIndex as number) ?? -1,
          });
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // skip malformed tool results
      }
    }
    const text = typeof result === "string" ? result : JSON.stringify(result);

    // GraphTracker
    researchGraphTracker.update(toolName, _args, result, success, 0);

    // Evidence archival
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      try {
        adapter.archive(toolName, _args, result, success);
      } catch (e) {
        recordEvidenceError(state, toolName, e);
      }
    }

    // Auto-add imported items to research output collection
    if (toolName === "create-item") {
      try {
        const parsed = JSON.parse(text);
        const itemIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId);
        const outputColId = state.mutable._adapterConfig?.outputCollectionId;
        if (outputColId && itemIds.length > 0) {
          try {
            const col = Zotero.Collections.get(outputColId);
            if (col) {
              // Fire-and-forget; addItems calls saveTx internally.
              Promise.resolve(col.addItems(itemIds)).catch(() => {});
            }
          } catch (e) {
            Zotero.debug("[Leadero] writing-hooks: " + e);
            // best effort
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // skip
      }
    }

    // CitationNetwork metadata relations — check each successfully imported item
    // against existing library items for author/journal/co-citation relationships.
    if (toolName === "create-item") {
      try {
        const parsed = JSON.parse(text);
        const importedIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId as number);
        if (importedIds.length > 0 && state.config.selectedItems?.length) {
          const allIds = [...importedIds, ...state.config.selectedItems];
          const relations = citationNetwork.findMetadataRelations(allIds);
          if (relations) {
            const strong = relations.filter(
              (r: any) =>
                r.score >= 0.3 &&
                (importedIds.includes(r.itemId) || importedIds.includes(r.relatedItemId)),
            );
            if (strong.length > 0) {
              const relText = strong.slice(0, 3).map((r: any) => {
                const item = Zotero.Items.get(r.itemId);
                return `${item?.getField("title") || "Item " + r.itemId} (${r.relationType}, ${Math.round(r.score * 100)}%)`;
              }).join("; ");
              appendStructuredLearning(state, {
                query: "metadata-relation",
                source: "metadata-relation",
                finding: `Related to library: ${relText}`,
                dimensionIndex: (state.mutable._currentDimensionIndex as number) ?? -1,
              });
            }
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // skip
      }
    }

    // BrainTriggers — process each successfully imported item for auto-learning
    if (toolName === "create-item") {
      try {
        const parsed = JSON.parse(text);
        const importedIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId as number);
        for (const itemId of importedIds) {
          BrainTriggers.processItemAuto(itemId).catch(() => {});
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // best effort
      }
    }

    // Track readNoteIds for citation verification (P1 unread check).
    // get-item(includeNotes=true) returns { notes: [...] }; we record the
    // noteId so the verifier can confirm the agent actually opened the note.
    if (toolName === "get-item" && success) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed?.notes)) {
          if (!state.mutable._readNoteIds) state.mutable._readNoteIds = [];
          for (const note of parsed.notes) {
            if (note.id && typeof note.id === "number") {
              (state.mutable._readNoteIds as number[]).push(note.id);
            }
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // skip
      }
    }

    // FIX (#7): Expand read tracking to PDF/content tools so citations from
    // papers read via read-document / get-pdf-body-text / qa-paper-fulltext
    // / get-annotations are not flagged as "unread" by P1 verification.
    // These tools return itemId directly (not noteId), so we record itemIds
    // in a parallel set that citation-verification.ts checks alongside
    // _readNoteIds.
    const PDF_READ_TOOLS = new Set([
      'read-document',
      'get-pdf-body-text',
      'qa-paper-fulltext',
      'get-annotations',
    ]);
    if (PDF_READ_TOOLS.has(toolName) && success) {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId ?? parsed?.item_id;
        if (itemId && typeof itemId === "number") {
          if (!state.mutable._readItemIds) state.mutable._readItemIds = [];
          (state.mutable._readItemIds as number[]).push(itemId);
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // skip
      }
    }
  },

  onSubTaskComplete: async (subIndex: number, subTask: SubTaskDef, output: string, state: RunState) => {
    const title = subTask.label || `Section ${subIndex + 1}`;
    // If a note already exists (loop rewrite scenario), update content instead of creating new
    const existingNoteId = state.mutable._sectionDraftNoteIds?.[subIndex];
    if (existingNoteId && existingNoteId > 0) {
      try {
        const note = Zotero.Items.get(existingNoteId);
        if (note?.isNote()) {
          note.setNote(noteMarkdownToHtml(output || ""));
          await note.saveTx();
          await state.evidenceStore.flush();
          await linkAllPaperAnatomyLayers(output, state);
          return;
        }
      } catch (e) {
        Zotero.debug("[Leadero] writing-hooks: " + e);
        // fallback to create new below
      }
    }
    // First write — create new note
    const noteId = await state.evidenceStore.archiveSectionDraft(
      subIndex, title, output || "", noteMarkdownToHtml(output || ""),
    );
    // Only overwrite stored noteId on successful creation; preserve valid noteId on failure
    if (noteId && noteId > 0) {
      if (!state.mutable._sectionDraftNoteIds) state.mutable._sectionDraftNoteIds = [];
      state.mutable._sectionDraftNoteIds[subIndex] = noteId;
    }
    await state.evidenceStore.flush();
    await linkAllPaperAnatomyLayers(output, state);
  },

  buildSubTaskLoopMessage: (ctx: PhaseContext, subTask: SubTaskDef, previousDraft: string) => {
    const { config, phaseOutputs, evidenceManifest, mutable } = ctx;
    const section = subTask?.payload?.section as
      | { title: string; content: string }
      | undefined;
    const outline = phaseOutputs["outline"] || "";

    // FIX (#4): If stagnation was detected for this sub-task, inject a wrap-up
    // intervention into the self-review prompt so the agent knows it must
    // consolidate and finalize rather than continue exploring.
    const subIndex = subTask?.payload?.index ?? (subTask?.id ? parseInt(subTask.id.replace('section-', ''), 10) : NaN);
    const intervention = (mutable as any)?._stagnationIntervention?.[subIndex];
    if (intervention) {
      // Clear the flag so it only applies to this immediate next iteration.
      delete (mutable as any)._stagnationIntervention[subIndex];
    }

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section?.title || "Main Content"}`,
      section?.content ? `\nSection Description: ${section.content}` : "",
      `\n## Full Outline\n${outline.slice(0, 3000)}`,
      `\n## Your Previous Draft\n${previousDraft.slice(0, 5000)}`,
    ];

    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 3000)}`);
    }

    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    // FIX (#4): Stagnation intervention block — injected when the sub-task
    // gained fewer learnings/entities than the configured threshold.
    if (intervention) {
      parts.push(
        "\n## Wrap-Up Directive",
        `Your last exploration round yielded only +${intervention.newLearnings} learnings` +
          (intervention.newEntities !== undefined ? ` and +${intervention.newEntities} entities` : '') +
          ` (threshold: ${intervention.threshold?.minLearnings ?? 2} learnings, ${intervention.threshold?.minEntities ?? 1} entities).`,
        "This sub-task is at risk of spinning without progress.",
        "Focus on CONSOLIDATING existing evidence into a complete draft rather than searching for new sources.",
        "Ensure every major claim in this section has a `[[itemId:N]]` citation.",
        "If the section is already substantively complete, produce the final clean version now.",
      );
    }

    parts.push(
      "\n## Self-Review Protocol",
      "Before rewriting, analyze your previous draft:",
      "",
      "### Step 1: Identify Issues",
      "Read the draft carefully and list specific problems:",
      "- **Thin paragraphs**: which paragraphs lack evidence, examples, or depth?",
      "- **Missing citations**: which factual claims lack `[[itemId:N]]` references?",
      "- **Weak logic**: where are transitions abrupt or arguments unsupported?",
      "- **Claim strength**: are any claims stronger than their evidence warrants? (e.g. \"demonstrates\" with only one source)",
      "",
      "### Step 2: Prioritize",
      "Select the **top 3 most impactful issues** to fix. Be specific about which claim or paragraph needs work.",
      "",
      "### Step 3: Produce Improved Version",
      "Rewrite the section addressing these 3 issues. Use tools to find additional evidence if needed.",
      "",
      "Output the complete improved section. Do NOT output a partial section.",
      "At the very end, append exactly one of: `<!-- self-review: pass -->` or `<!-- self-review: fail -->`.",
    );

    return parts.join("\n\n");
  },
};
