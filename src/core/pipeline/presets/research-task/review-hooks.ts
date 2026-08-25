/**
 * Review phase hooks for research-task preset.
 *
 * Handles review phase: buildMessage, parseOutput, onToolResult.
 * onPhaseComplete is composed in the main preset file.
 */

import type { PhaseContext, SubTaskDef } from "../../types";
import { buildCitationUniverse, stripAgentPreamble } from "./shared-helpers";
import { writingHooks } from "./writing-hooks";

export const reviewHooks = {
  // Phase 5 reviewer also uses tool result handler — tracks readNoteIds for P1 verification.
  onToolResult: writingHooks.onToolResult,

  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const outline = phaseOutputs["outline"] || "";
    const _writingOutputs = subTaskOutputs["section-writing"] || {};
    const draftNoteIds = (mutable._sectionDraftNoteIds || []) as number[];
    const revisionContext = (mutable as any)._revisionContext;

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Report Outline\n${outline.slice(0, 3000)}`,
    ];

    // Inject revision instructions at the TOP of the prompt so they dominate
    // the agent's attention. Triggered on BOTH 'revise' and 'reject' (reject
    // previously did not retry, silently shipping broken reports). The reject
    // branch (in buildRevisionPrompt) produces a stronger, rewrite-oriented
    // directive so the agent does substantive rewrites, not micro-edits.
    if (revisionContext && (revisionContext.assessment === 'revise' || revisionContext.assessment === 'reject')) {
      parts.unshift(`## Revision Instructions\n${revisionContext.prompt.slice(0, 3000)}`);
    }

    // Draft noteIds for deep review
    if (draftNoteIds.length > 0) {
      parts.push("\n## Section Drafts (read via get-item-notes)");
      for (let i = 0; i < draftNoteIds.length; i++) {
        if (draftNoteIds[i] > 0) parts.push(`- Section ${i + 1}: noteId ${draftNoteIds[i]}`);
      }
    }

    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 4000)}`);
    }

    // Closed citation universe — reviewer must not introduce new citations
    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    parts.push(
      "\nReview all section drafts for global consistency, transition quality, citation accuracy, and duplicate content.",
      "Read full section drafts using get-item-notes on the noteIds above before merging.",
      "Produce the complete final report with all sections merged.",
    );

    return parts.join("\n\n");
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({
    // The review phase's text output becomes the user-facing report verbatim.
    // Models occasionally prefix it with conversational meta-commentary (e.g.
    // after a blocked tool call during whitebox interrupt: "I cannot create a
    // note… instead I will provide the report in this response") — strip that
    // preamble before it is stored into phaseOutputs and shipped as report
    // content. Conservative: see stripAgentPreamble.
    output: stripAgentPreamble(content),
  }),
};
