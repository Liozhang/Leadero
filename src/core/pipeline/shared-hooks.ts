/**
 * Shared Hooks — Phase 1-2 common logic for both task and project presets.
 *
 * Extracted from ResearchOrchestrator's executePhase onIteration callback.
 * Covers:
 *   - Exploration buildMessage + parseOutput (with parseDimensions)
 *   - Investigation (deep-dive) buildMessage + parseOutput
 *   - Common onToolResult: learnings, graphTracker, evidenceStore, BrainTriggers
 *   - Pre-search setup (beforePipeline helper)
 */

import researchGraphTracker from "../research/ResearchGraphTracker";
import citationNetwork from "../research/CitationNetwork";
import { LibraryContextBuilder } from "../research/LibraryContext";
import BrainTriggers from "../brain/BrainTriggers";
import type {
  FusionPaper,
} from "../search/SearchPipeline";
import { parseDimensions } from "./dimensions";
import type { DimensionProposal } from "./types";
import type {
  PipelineConfig,
  RunState,
  PhaseContext,
  PhaseHooks,
  SubTaskDef,
} from "./types";
import { DEFAULT_AI_WEIGHT } from "../../utils/constants";
import { getString } from "../../utils/locale";
import { truncate } from "../../utils/truncate";

// ── Constants ──

const MAX_DIMENSIONS = 10;
export const MAX_SECTIONS = 10;
const MAX_LEARNINGS = 100;
const LEARNING_SLICE = 300;

// ── Smart Truncate (paragraph-boundary aware) ──

/**
 * R3: Truncate text at paragraph boundaries instead of mid-sentence.
 * Extracted from ResearchOrchestrator.smartTruncate so preset hooks can use it
 * without a class instance.
 */
export function smartTruncate(content: string, budget: number): string {
  if (!content || content.length <= budget) return content;
  const paragraphs = content.split("\n\n").filter(Boolean);
  const result: string[] = [];
  let used = 0;
  for (const para of paragraphs) {
    const needed = para.length + (result.length > 0 ? 2 : 0); // +2 for \n\n
    if (used + needed > budget * 0.95) break;
    result.push(para);
    used += needed;
  }
  const truncated = result.length > 0
    ? result.join("\n\n")
    : content.slice(0, budget); // R5: single oversized paragraph fallback —
    // without this, result=[] and the function returns only the truncation
    // notice with zero content, silently dropping all findings for that dimension.
  if (content.length > budget) {
    return truncated + `\n\n[${getString("research-truncated-notice")}]`;
  }
  return truncated;
}

// Search tools eligible for structured learnings extraction (Orchestrator parity)
export const SEARCH_TOOLS_FOR_LEARNINGS = new Set([
  "search-web",
  "search-online-papers",
  "search-items",
]);

/**
 * Structured learnings entry — mirrors ResearchOrchestrator's LearningsEntry.
 * Captures query + finding per search tool call so other dimensions can avoid
 * repeating identical searches.
 */
interface StructuredLearning {
  query: string;
  source: string;
  finding: string;
  dimensionIndex: number;
}

/**
 * Append a structured learning with query-fingerprint deduplication (P0-B).
 * Returns true if appended, false if duplicate skipped.
 */
export function appendStructuredLearning(
  state: RunState,
  entry: StructuredLearning,
): boolean {
  if (!state.mutable.learnings) state.mutable.learnings = [];
  const list = state.mutable.learnings as StructuredLearning[];
  const fp = entry.query.toLowerCase().replace(/\s+/g, " ").trim();
  for (const existing of list) {
    const existingFp = (existing.query || "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    // M-B: include dimensionIndex in dedup key — different dimensions legitimately
    // issuing the same query (cross-dimension triangulation) should both be kept.
    // Previously global dedup silently dropped the second occurrence.
    if (
      existingFp === fp &&
      existing.source === entry.source &&
      existing.dimensionIndex === entry.dimensionIndex
    ) {
      return false;
    }
  }
  list.push(entry);
  if (list.length > MAX_LEARNINGS) {
    list.splice(0, 20);
  }
  return true;
}

/**
 * Record an evidence archive error with bounded deduplication.
 * Replaces repeated inline _evidenceErrors patterns across presets.
 */
export function recordEvidenceError(
  state: RunState,
  toolName: string,
  error: unknown,
): void {
  if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
  const errMsg = error instanceof Error ? error.message : String(error);
  state.mutable._evidenceErrors.push(`${toolName}: ${errMsg.slice(0, 120)}`);
  if (state.mutable._evidenceErrors.length > 20)
    state.mutable._evidenceErrors.splice(0, 5);
}

// ── Exploration Hooks ──

export function createExplorationHooks(options?: {
  isProject?: boolean;
}): PhaseHooks {
  const isProject = options?.isProject;

  return {
    buildMessage: async (
      ctx: PhaseContext,
      subTask?: SubTaskDef,
    ): Promise<string> => {
      const { config, mutable } = ctx;
      // H1: when executing a per-dimension sub-task (the main broad survey has
      // already identified dimensions), focus on the ASSIGNED dimension so each
      // sub-task gathers dimension-specific evidence for Phase 2 — instead of
      // re-running the identical broad-survey prompt N times (which made Phase 2
      // deep-dive arbitrary/converging dimensions instead of the intended ones).
      const dimension = subTask?.payload?.dimension as
        | DimensionProposal
        | undefined;
      const parts: string[] = [`Research Question: ${config.question}`];
      if (config.scope) parts.push(`Scope: ${config.scope}`);
      if (config.constraints) parts.push(`Constraints: ${config.constraints}`);
      if (config.collectionId) {
        parts.push(
          `Zotero Collection: Prioritize items in collection ID ${config.collectionId}`,
        );
      }
      if (config.selectedItems?.length) {
        parts.push(`Selected Items: [${config.selectedItems.join(", ")}]`);
      }

      // Pre-search landscape injected via preMessage by engine
      if (mutable.preSearchSummary) {
        parts.push(
          `\n## Pre-Search Landscape (auto-discovered)\n${mutable.preSearchSummary}`,
          "IMPORTANT: The above directions have already been explored by deep-search. Focus your own searches on gap-filling, non-academic sources (search-web), and library items (search-items). Do NOT call deep-search on the main topic again.",
        );
      }

      // Library context
      if (mutable.libraryContext) {
        parts.push(
          `\n## User Library Clues (for reference only, not guaranteed to be correct)\n${mutable.libraryContext}`,
        );
      }

      // Brain context
      if (mutable.brainContext) {
        parts.push(`\n${mutable.brainContext}`);
      }

      // Existing dimensions (project mode)
      if (isProject && mutable.existingDimensions) {
        const dims: DimensionProposal[] = mutable.existingDimensions;
        const dimList = dims
          .map(
            (d) =>
              `- **${d.label}** (${d.id})${d.subTypes?.length ? `: ${d.subTypes.slice(0, 4).join(", ")}` : ""}`,
          )
          .join("\n");
        parts.push(`\n## Existing Domain Dimensions\n${dimList}`);
        parts.push(
          "These dimensions already exist in this domain. Focus on discovering NEW entities and relationships within these dimensions. Use discover-propose-dimension only if you find a truly new aspect not covered above.",
        );
      }

      // Resume / re-execution guard: when substantial learnings already
      // exist (from a prior truncated run), the dedup machinery
      // (_readNoteIds + appendStructuredLearning) causes new searches to
      // return mostly duplicates. The agent then loops — search → dedup
      // → no new finding → search again — until it re-truncates, creating
      // an infinite stop→resume→stop cycle. Break this by directing the
      // agent to synthesize existing learnings into dimensions instead of
      // searching more. Threshold 20 balances breadth vs. cycle prevention.
      //
      // NOTE: _cognitiveResumeSummary only embeds the 5 most recent
      // learnings, which is insufficient to synthesize dimensions. Inject
      // a larger sample here so the agent has real material to work from.
      const existingLearnings = Array.isArray(mutable.learnings)
        ? mutable.learnings.length
        : 0;
      if (dimension) {
        // H1: dimension-specific sub-task — focus exploration on THIS dimension
        // so Phase 2 receives one coherent, dimension-scoped survey per sub-task
        // (its first `###` header) instead of N redundant broad surveys. This
        // keeps the exploration→investigation dimension identity consistent.
        parts.push(
          `\n## Your Assigned Dimension: ${dimension.label}`,
          dimension.sampleQuery
            ? `Suggested search angle: ${dimension.sampleQuery}`
            : "",
          dimension.subTypes?.length
            ? `Entity types to look for within this dimension: ${dimension.subTypes.slice(0, 5).join(", ")}`
            : "",
          `\nFocus your searches and reading on "${dimension.label}" ONLY. Gather concrete evidence, key papers/entities, and initial findings specific to this dimension.`,
          "Do NOT re-survey the whole topic or enumerate other dimensions — the broad survey is already done.",
          `Output your findings under a single header: \`### 1. ${dimension.label}\` with the key entities, seminal works, and initial findings you discovered.`,
        );
      } else if (existingLearnings >= 20) {
        const learningsList = (mutable.learnings as StructuredLearning[]) ?? [];
        const recentLearnings = learningsList.slice(-30);
        const learningsBlock = recentLearnings
          .map(
            (l, idx) =>
              `${idx + 1}. [${l.source || "?"}] ${l.query || ""}: ${(l.finding || "").slice(0, 150)}`,
          )
          .join("\n");

        parts.push(
          `\n## ⚠ OVERRIDE: Sufficient Data Already Collected`,
          `Prior exploration gathered ${existingLearnings} learnings. This section SUPERSEDES the "MANDATORY: call search tools" instruction — further searches will mostly return duplicates (already deduped by query fingerprinting).`,
          `\n### Already-Gathered Learnings (most recent ${recentLearnings.length}, synthesize these into dimensions):`,
          learningsBlock,
          `\nYour task NOW:`,
          `1. Group the above learnings into 3-8 key dimensions`,
          `2. Output in EXACT format: \`### 1. Dimension Title\` with why-it-matters and initial findings`,
          `3. Do NOT call more than 1 additional search — prioritize outputting dimensions now`,
        );
      } else {
        parts.push(
          "\nConduct a broad survey to identify the key dimensions of this research topic.",
          "Focus on breadth, not depth. Identify 3-8 major dimensions for investigation.",
          "List each dimension as a numbered header: `### 1. Dimension Title`",
        );
      }

      return parts.join("\n\n");
    },

    parseOutput: (content: string, ctx: PhaseContext) => {
      const existing = ctx.mutable.existingDimensions as
        | DimensionProposal[]
        | undefined;
      const dimensions = parseDimensions(content, {
        inferTypes: true,
        existingDimensions: existing,
      });

      return {
        output: content,
        subTasks: dimensions.slice(0, MAX_DIMENSIONS).map((d, i) => ({
          id: `dimension-${i}`,
          label: d.label,
          payload: { dimension: d, index: i },
        })),
      };
    },

    onToolResult: createCommonToolResultHandler({ isProject }),
  };
}

// ── Investigation (Deep-Dive) Hooks ──

export function createInvestigationHooks(options?: {
  isProject?: boolean;
  mode?: "quick-scan" | "deep-mining";
}): PhaseHooks {
  const isProject = options?.isProject;
  const mode = options?.mode;

  return {
    buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
      const { config, mutable } = ctx;
      const dimension = subTask?.payload?.dimension as
        | DimensionProposal
        | undefined;
      const dimLabel =
        dimension?.label || subTask?.payload?.dimension || "General Analysis";
      const _dimId = dimension?.id || "";
      const dimSubTypes = dimension?.subTypes?.join(", ") || "";
      // M-P12-1: read the dimension index from the sub-task payload, NOT from
      // mutable._currentDimensionIndex. In the SERIAL path buildMessage runs
      // BEFORE onSubTaskStart sets that mutable, so it would hold the PREVIOUS
      // dimension's index (off-by-one, wrong cross-dimension learnings filter,
      // and the "Already-Used Queries in This Dimension" block would list the
      // previous dimension's queries). payload.index is set by parseOutput.
      const dimIndex =
        (subTask?.payload?.index as number) ??
        (mutable._currentDimensionIndex as number) ??
        -1;
      // R6: filter empty values — failed/empty exploration subtasks still
      // write a key, inflating the denominator (e.g. "1/5" instead of "1/3").
      // Mirrors parseOutput's own empty-filtering logic.
      const dimTotal = ctx.subTaskOutputs["exploration"]
        ? Object.values(ctx.subTaskOutputs["exploration"]).filter(
            (v: any) => v && typeof v === "string" && v.trim().length > 0,
          ).length
        : 0;
      const dimIndicator =
        dimIndex >= 0 && dimTotal > 0 ? ` (${dimIndex + 1}/${dimTotal})` : "";

      const parts: string[] = [
        `Research Question: ${config.question}`,
        `\n## Your Assigned Dimension${dimIndicator}: ${dimLabel}`,
      ];

      if (dimSubTypes) {
        parts.push(`Sub-types to look for: ${dimSubTypes}`);
      }

      // Pre-search landscape (injected from afterInit pre-search results).
      // Without this, the agent has no awareness of papers already discovered.
      if (mutable.preSearchSummary) {
        parts.push(
          `\n## Pre-Search Landscape (auto-discovered)\n${mutable.preSearchSummary}`,
        );
      }

      // Available evidence — papers/webpages already archived by pre-search or
      // earlier phases. The agent can read these via read-document / get-annotations.
      const manifest = (ctx.evidenceManifest as string | undefined)?.trim();
      if (manifest) {
        parts.push(`\n## Available Evidence\n${manifest.slice(0, 4000)}`);
      }

      // Cross-dimension learnings feedback (structured format, exclude current dimension).
      // Only inject entries from *other* dimensions to avoid redundant hints.
      // M-P12-1: reuse the payload-derived dimIndex (see above) — same value,
      // avoids re-reading the stale mutable.
      const currentDimIdx = dimIndex;
      const allLearnings = (mutable.learnings || []) as StructuredLearning[];
      const otherLearnings = allLearnings
        .filter(
          (l) =>
            l.dimensionIndex !== undefined &&
            l.dimensionIndex !== currentDimIdx,
        )
        .slice(-20);
      if (otherLearnings.length > 0) {
        const learningsBlock = otherLearnings
          .map(
            (l) =>
              `- \`${l.query || "(unknown query)"}\` (${l.source}) → ${l.finding}`,
          )
          .join("\n");
        parts.push(
          "\n## Search Learnings from Other Dimensions\n" +
            "The following keywords and strategies have been productive in other dimensions. Consider using similar approaches:\n" +
            learningsBlock,
        );
      }

      // P0-C: inject current dimension's already-used queries
      const currentDimLearnings = allLearnings
        .filter((l) => l.dimensionIndex === currentDimIdx)
        .map((l) => l.query)
        .filter(Boolean);
      if (currentDimLearnings.length > 0) {
        const uniqueQueries = [...new Set(currentDimLearnings)].slice(-15);
        parts.push(
          "\n## Already-Used Queries in This Dimension\n" +
            "Do NOT repeat these searches — they have been executed already:\n" +
            uniqueQueries.map((q) => `- \`${q}\``).join("\n"),
        );
      }

      if (isProject) {
        parts.push(
          "\nConduct a focused investigation into this dimension.",
          "Extract specific entities (people, organizations, papers, etc.)",
          "Use discover-add-entity to persist each discovered entity.",
          "Use discover-add-evidence to document sources.",
        );
      } else {
        parts.push(
          "\nConduct a deep investigation into ONLY this dimension.",
          "## Research Protocol (follow strictly)",
          "1. FIRST: Use search-online-papers or search-web to find sources for this dimension",
          "   (do NOT rely on your training data — all findings must come from actual sources)",
          "2. THEN: Use read-document or visit-webpage to read the most relevant papers/pages",
          "3. Extract structured evidence for each claim",
          "4. Output your findings WITH the claim-evidence JSON block at the end",
        );
      }

      return parts.join("\n\n");
    },

    parseOutput: (content: string, ctx: PhaseContext) => {
      // B-P1: Build investigation subTasks from exploration dimension outputs.
      // Exploration stores per-dimension outputs in subTaskOutputs["exploration"].
      // Each entry becomes one investigation sub-task (deep-dive into that dimension).
      const explorationOutputs =
        ctx.subTaskOutputs["exploration"] ||
        ctx.subTaskOutputs["deep-dive"] ||
        {};
      const dimEntries = Object.entries(explorationOutputs).filter(
        ([, v]) => v && typeof v === "string" && v.trim().length > 0,
      );

      let subTasks: SubTaskDef[];

      if (dimEntries.length > 0) {
        subTasks = dimEntries.slice(0, MAX_DIMENSIONS).map(([idx, dimOutput], i) => {
          const dims = parseDimensions(dimOutput, { inferTypes: true });
          const dim = dims[0] || {
            id: `dim-${idx}`,
            label: `Dimension ${Number(idx) + 1}`,
            suggestedEntityType: "custom" as const,
            sampleQuery: "",
            priority: 2,
            origin: "ai-discovered" as const,
          };
          return {
            id: `investigation-dim-${i}`,
            label: dim.label,
            payload: { dimension: dim, index: i },
          };
        });
      } else {
        // Fallback: no exploration outputs — parse investigation's own output
        // (e.g. single-call mode or resumed pipeline with missing exploration data)
        const dims = parseDimensions(content, { inferTypes: true });
        subTasks = dims.slice(0, MAX_DIMENSIONS).map((d, i) => ({
          id: `investigation-dim-${i}`,
          label: d.label,
          payload: { dimension: d, index: i },
        }));
      }

      return { output: content, subTasks };
    },

    onToolResult: createCommonToolResultHandler({ isProject, mode }),
  };
}

// ── Outline Hooks ──

export function createOutlineHooks(): PhaseHooks {
  return {
    // Outline phase also benefits from tool result tracking (evidence, learnings, graph).
    onToolResult: createCommonToolResultHandler(),
    buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
      const { config, phaseOutputs, subTaskOutputs } = ctx;
      // I-4: strip P1.5 claim-evidence JSON blocks + self-review tags from
      // cross-phase context. Without this, exploration/investigation outputs
      // (which contain JSON blocks per P1.5 prompt) leak into outline LLM input.
      const stripInternal = (s: string): string =>
        (s || "")
          .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, "")
          .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, "");
      const phase1Content = stripInternal(phaseOutputs["exploration"] || "");
      const truncatedP1 = smartTruncate(phase1Content, 6000);
      const phase2SubTasks =
        subTaskOutputs["investigation"] || subTaskOutputs["deep-dive"] || {};
      const summaries = Object.values(phase2SubTasks);
      const budget = Math.max(
        2000,
        Math.min(3000, Math.floor(18000 / Math.max(summaries.length, 1))),
      );

      const parts: string[] = [
        `Research Question: ${config.question}`,
        `\n## Phase 1: Exploration Findings\n${truncatedP1}`,
      ];

      if (summaries.length > 0) {
        parts.push("\n## Phase 2: Investigation Summaries");
        for (let i = 0; i < summaries.length; i++) {
          parts.push(
            `\n### Dimension ${i + 1}\n${smartTruncate(String(summaries[i]), budget)}`,
          );
        }
      }

      parts.push(
        "\nCreate a structured report outline based on the above findings.",
        "Output sections as `## N. Section Title` followed by a brief description.",
        "Aim for 4-8 sections.",
        "",
        "When listing evidence references for each section, categorize each as:",
        "- [A] Core reference — directly addresses this section's topic",
        "- [B] Supporting reference — provides relevant context or supplementary data",
        "- [C] Background reference — general context, cite briefly",
      );

      return parts.join("\n\n");
    },

    parseOutput: (content: string, ctx: PhaseContext) => {
      const sections = parseSections(content);
      // Store sections in mutable for downstream section-writing phase.
      // Outline hasSubTasks: false, so runSubTasks won't be called for outline.
      (ctx.mutable as any)._outlineSections = sections.slice(0, MAX_SECTIONS);
      // M-C: surface fallback case — if parseSections returned a single
      // "Main Content" entry, the outline LLM didn't emit ## headers or **bold**
      // section markers. Writing phase would then run as 1 giant subtask.
      // Warn so the user knows the report structure may be off.
      if (
        sections.length === 1 &&
        sections[0].title === "Main Content" &&
        content.length > 100
      ) {
        const warnings = ((ctx.mutable as any)._stagnationWarnings as string[]) ?? [];
        warnings.push(
          "Outline parsing fell back to single-section mode (no ## or ** section markers detected). Report structure may be undivided.",
        );
        (ctx.mutable as any)._stagnationWarnings = warnings;
      }
      return { output: content };
    },
  };
}

// ── Common onToolResult Handler ──

function createCommonToolResultHandler(options?: {
  isProject?: boolean;
  mode?: "quick-scan" | "deep-mining";
}): PhaseHooks["onToolResult"] {
  return (toolName, args, result, success, state) => {
    if (!success) return;

    // 1. Structured learnings from search tools only (Orchestrator pattern).
    //    Avoids noise from non-search tools (visit-webpage, read-document, etc.)
    //    and captures query→finding mapping for cross-dimension feedback.
    if (SEARCH_TOOLS_FOR_LEARNINGS.has(toolName)) {
      try {
        const argsObj =
          typeof args === "string" ? JSON.parse(args || "{}") : args || {};
        const resultObj =
          typeof result === "string"
            ? JSON.parse(result || "{}")
            : result || {};
        const query = argsObj?.query || "";
        // Extract findings from result items/articles/data
        const items =
          resultObj?.results ||
          resultObj?.items ||
          resultObj?.articles ||
          resultObj?.data ||
          [];
        const finding = (items as unknown[])
          .slice(0, 3)
          .map((it: any) => it.title || it.name || "")
          .filter(Boolean)
          .join("; ");
        if (query && finding) {
          appendStructuredLearning(state, {
            query,
            source: toolName,
            finding: finding.slice(0, LEARNING_SLICE),
            dimensionIndex:
              (state.mutable._currentDimensionIndex as number) ?? -1,
          });
        }
      } catch (e) {
        Zotero.debug("[Leadero] shared-hooks: " + e);
        /* skip malformed tool results */
      }
    }
    const text = typeof result === "string" ? result : JSON.stringify(result);

    // 2. GraphTracker update
    // Forward an explicit dimensionIndex when the sub-task set one (parallel
    // investigation path — each sub-task's mutable._currentDimensionIndex is its
    // own). Sequential path leaves it undefined and the tracker falls back to
    // its setCurrentDimension() global. This avoids the global being scrambled
    // when multiple sub-tasks interleave tool calls concurrently.
    const explicitDim = state.mutable._currentDimensionIndex;
    if (typeof explicitDim === "number" && explicitDim >= 0) {
      researchGraphTracker.update(toolName, args, result, success, 0, explicitDim);
    } else {
      researchGraphTracker.update(toolName, args, result, success, 0);
    }

    // 3. Evidence archival
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      try {
        const opts: any = {};
        // Project mode: try to extract entityIds from context
        if (options?.isProject && state.mutable._recentEntityIds) {
          const recentIds = (
            state.mutable._recentEntityIds as Array<[string, number]>
          )
            .filter(([, eid]) => eid > 0)
            .map(([, eid]) => eid);
          if (recentIds.length > 0) opts.entityIds = recentIds;
        }
        adapter.archive(toolName, args, result, success, opts);
      } catch (e) {
        recordEvidenceError(state, toolName, e);
      }
    }

    // 4. CitationNetwork metadata relations (task mode, create-item)
    if (!options?.isProject && toolName === "create-item") {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId || parsed?.item_id;
        if (itemId && state.config.selectedItems?.length) {
          const allIds = [itemId, ...state.config.selectedItems];
          const relations = citationNetwork.findMetadataRelations(allIds);
          const strong = relations.filter(
            (r) => r.score >= 0.3 && r.relatedItemId === itemId,
          );
          if (strong.length > 0) {
            const relText = strong
              .slice(0, 3)
              .map((r) => {
                const item = Zotero.Items.get(r.itemId);
                return `${item?.getField("title") || "Item " + r.itemId} (${r.relationType}, ${Math.round(r.score * 100)}%)`;
              })
              .join("; ");
            appendStructuredLearning(state, {
              query: "metadata-relation",
              source: "metadata-relation",
              finding: `Related to library: ${relText}`,
              dimensionIndex:
                (state.mutable._currentDimensionIndex as number) ?? -1,
            });
          }
        }
      } catch (e) {
        Zotero.debug("[Leadero] shared-hooks: " + e);
        /* skip */
      }
    }

    // 5. BrainTriggers — fire-and-forget on create-item
    if (toolName === "create-item") {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId || parsed?.item_id;
        if (itemId) {
          BrainTriggers.processItemAuto(itemId).catch(() => {});
        }
      } catch (e) {
        Zotero.debug("[Leadero] shared-hooks: " + e);
        /* best effort */
      }
    }

    // 6. Project mode: track recent entity IDs for evidence linking
    if (options?.isProject) {
      if (
        (toolName === "discover-add-entity" ||
          toolName === "discover-update-entity") &&
        success
      ) {
        try {
          const parsed = JSON.parse(text);
          const eid = parsed?.entity?.id || parsed?.id;
          if (eid) {
            if (!state.mutable._recentEntityIds)
              state.mutable._recentEntityIds = [];
            (state.mutable._recentEntityIds as Array<[string, number]>).push([
              toolName,
              eid,
            ]);
            // P1-C: dedup by entity-name fingerprint before counting (parity with incremental)
            const ename = (parsed?.entity?.name || parsed?.name || "")
              .toLowerCase()
              .replace(/\s+/g, " ")
              .trim();
            if (!state.mutable._seenEntityNames)
              state.mutable._seenEntityNames = [];
            if (ename && !state.mutable._seenEntityNames.includes(ename)) {
              state.mutable._seenEntityNames.push(ename);
              if (state.mutable._seenEntityNames.length > 500) {
                state.mutable._seenEntityNames.splice(0, 100);
              }
              if (!state.mutable._miningStats)
                state.mutable._miningStats = {
                  entitiesFound: 0,
                  queriesRun: 0,
                };
              state.mutable._miningStats.entitiesFound++;
            }
            // Cap at 50 recent IDs
            if (state.mutable._recentEntityIds.length > 50) {
              state.mutable._recentEntityIds.splice(0, 10);
            }
          }
        } catch (e) {
          Zotero.debug("[Leadero] shared-hooks: " + e);
          /* skip */
        }
      }

      // Mining progress tracking
      if (!state.mutable._miningStats) {
        state.mutable._miningStats = { entitiesFound: 0, queriesRun: 0 };
      }
      if (
        [
          "search-items",
          "search-online-papers",
          "search-web",
          "deep-search",
          "discover-search-domain",
          "trace-citation-chain",
        ].includes(toolName)
      ) {
        state.mutable._miningStats.queriesRun++;
      }
    }
  };
}

// ── Section Parser ──

export function parseSections(
  outline: string,
): Array<{ title: string; content: string }> {
  // Strategy 1: split by markdown headers. Match 2+ '#' so common LLM
  // deviations (### instead of ##) are parsed, not silently collapsed into a
  // single-section fallback. Numbering separators: . ) ] (Latin) and 、 ） (CJK).
  const HEADER_RE = /^#{2,}\s+/m;
  if (HEADER_RE.test(outline)) {
    const chunks = outline
      .split(/(?=^#{2,}\s)/m)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    // R4: drop chunks that don't START with a header — the preamble text before
    // the first ## line (e.g. "Here is the outline:") previously became a bogus
    // { title: "Untitled" } section, inflating the count and producing a junk
    // section-writing sub-task.
    const headered = chunks.filter((s) => /^#{2,}\s+/.test(s));
    if (headered.length > 0) {
      return headered.slice(0, MAX_SECTIONS).map((s) => {
        const match = s.match(/^#{2,}\s+\d*[.、)\]）]?\s*(.+)/);
        const title = match ? match[1].trim() : "Untitled";
        const content = s.replace(/^#{2,}\s+\d*[.、)\]）]?\s*.+/, "").trim();
        return { title, content };
      });
    }
  }
  // Strategy 2: full-line bold (require entire trimmed line to be **wrapped**)
  const boldLines = outline
    .split(/\n/)
    .filter((l) => l.trim().startsWith("**") && l.trim().endsWith("**"));
  if (boldLines.length >= 2) {
    return boldLines.slice(0, MAX_SECTIONS).map((b) => ({
      title: b
        .trim()
        .replace(/^\*\*|\*\*$/g, "")
        .trim(),
      content: "",
    }));
  }
  // Fallback: no parseable structure. The outline quality-gate + loop will warn
  // and retry; if it still fails, section-writing produces one section from the
  // raw content rather than nothing.
  return [{ title: "Main Content", content: outline.slice(0, 4000) }];
}

// ── Pre-Search Helper ──

export async function runPreSearch(
  config: PipelineConfig,
  state: RunState,
  signal?: AbortSignal,
): Promise<string | undefined> {
  try {
    const { runSearchPipeline } = await import("../search/SearchPipeline");
    const report = state.report;

    report("Pre-search: expanding queries...");

    const result = await runSearchPipeline({
      query: config.question,
      maxRounds: 2,
      maxResultsPerRound: 15,
      maxTotalResults: 30,
      scoreThreshold: 40,
      aiWeight: DEFAULT_AI_WEIGHT,
      // Keep parity with research-task.ts afterInit: enable Phase A review search.
      includeReviewSearch: true,
      abortSignal: signal,
    });

    const { papers, metadata } = result;
    if (papers.length === 0) return undefined;

    report(`Pre-search: ${papers.length} papers in ${metadata.rounds} rounds`);

    // Archive to evidence store
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      for (const paper of papers.slice(0, 20)) {
        adapter.archive(
          "deep-search-pipeline",
          { query: config.question },
          `${paper.title} (${paper.year}) — ${paper.authors}`,
          true,
        );
      }
    }

    // Feed to graph tracker
    if (metadata.queriesByRound) {
      await researchGraphTracker.feedFromPipeline(
        metadata.queriesByRound,
        metadata.discoveredQueries,
      );
    }

    // Build landscape summary
    const summary = buildLandscapeSummary(papers, metadata);
    state.mutable.preSearchSummary = summary;
    return summary;
  } catch (e) {
    Zotero.debug("[Leadero] shared-hooks: " + e);
    return undefined;
  }
}

// ── Brain + Library Context Helper ──

export async function loadContexts(config: PipelineConfig): Promise<{
  libraryContext?: string;
  brainContext?: string;
}> {
  let libraryContext: string | undefined;
  let brainContext: string | undefined;

  try {
    const ctx = await new LibraryContextBuilder().build(
      config.question,
      config.collectionId,
    );
    // Quality gate: only inject if verified keywords OR core authors exist.
    // isValid alone may be true with empty validated content (low signal).
    if (
      ctx.isValid &&
      ((ctx as any).verifiedKeywords?.length > 0 ||
        (ctx as any).coreAuthors?.length > 0)
    ) {
      libraryContext = ctx.toString();
    } else {
      libraryContext = undefined; // don't inject low-signal context
    }
  } catch (e) {
    Zotero.debug("[Leadero] shared-hooks: " + e);
    /* non-blocking */
  }

  try {
    const { default: builder } = await import("../brain/BrainContextBuilder");
    const ctx = await builder.build(config.question);
    if (ctx.valid) {
      brainContext = ctx.formattedText;
    } else {
      brainContext = undefined;
    }
  } catch (e) {
    Zotero.debug("[Leadero] shared-hooks: " + e);
    /* non-blocking */
  }

  return { libraryContext, brainContext };
}

// ── Landscape Summary Builder ──

export function buildLandscapeSummary(
  papers: FusionPaper[],
  metadata: {
    rounds?: number;
    discoveredQueries?: string[];
    decomposedEvents?: Array<{ title: string; queries?: string[] }>;
    scoreDistribution?: { high: number; medium: number; low: number };
  },
): string {
  const sections: string[] = [];

  const discoveredQueries = metadata.discoveredQueries;
  if (discoveredQueries && discoveredQueries.length > 0) {
    sections.push(
      `**Discovered search directions:** ${discoveredQueries.slice(0, 8).join("; ")}`,
    );
  }

  // Review/survey papers from Phase A — surface them prominently because they
  // map the field's structure and are the highest-value source for dimension
  // discovery. paperType "review"/"roundup" are AI-assigned during eval.
  const reviewPapers = papers.filter(
    (p) => p.paperType === "review" || p.paperType === "roundup" || p.isRoundup,
  );
  if (reviewPapers.length > 0) {
    sections.push(`**Review/Survey sources (${reviewPapers.length}, high-value for dimension discovery):**`);
    for (const p of reviewPapers.slice(0, 5)) {
      const yearStr = p.year ? ` (${p.year})` : "";
      const domainStr = p.primaryDomain ? ` [${p.primaryDomain}]` : "";
      sections.push(`- ${p.title}${yearStr}${domainStr}`);
    }
  }

  const decomposedEvents = metadata.decomposedEvents;
  if (decomposedEvents && decomposedEvents.length > 0) {
    sections.push("**Sub-events from review articles:**");
    for (const event of decomposedEvents.slice(0, 5)) {
      sections.push(
        `- ${event.title}${event.queries?.length ? ` → ${event.queries.slice(0, 2).join(", ")}` : ""}`,
      );
    }
  }

  const tagFreq = new Map<string, number>();
  const emerging: string[] = [];
  const breakthroughs: string[] = [];
  for (const p of papers) {
    for (const tag of p.tags || [])
      tagFreq.set(tag, (tagFreq.get(tag) ?? 0) + 1);
    if (p.isBreakthrough && p.title) breakthroughs.push(p.title);
    for (const tag of (p.tags || []).slice(0, 3)) {
      if (/^[A-Z]/.test(tag) || tag.includes("-")) {
        if (!emerging.includes(tag)) emerging.push(tag);
      }
    }
  }

  const hotTags = [...tagFreq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t, c]) => `${t}(${c})`);
  if (hotTags.length > 0)
    sections.push(`**Hot topics:** ${hotTags.join(", ")}`);
  if (emerging.length > 0)
    sections.push(
      `**Emerging tools/methods:** ${emerging.slice(0, 8).join(", ")}`,
    );

  // Breakthrough results — grouped under a single heading
  if (breakthroughs.length > 0) {
    sections.push("**Breakthrough results:**");
    for (const t of breakthroughs.slice(0, 3)) sections.push(`- ${t}`);
  }

  // Domain Coverage — groups papers by primaryDomain so exploration knows
  // which subfields are already represented and can avoid duplicating them.
  const domainGroups = new Map<string, FusionPaper[]>();
  for (const p of papers) {
    const domain = p.primaryDomain || "Other";
    if (!domainGroups.has(domain)) domainGroups.set(domain, []);
    domainGroups.get(domain)!.push(p);
  }
  if (domainGroups.size > 0) {
    const domainLines: string[] = ["**Domain Coverage:**"];
    const sortedDomains = [...domainGroups.entries()].sort(
      (a, b) => b[1].length - a[1].length,
    );
    for (const [domain, domainPapers] of sortedDomains) {
      const domainTags = new Set<string>();
      for (const p of domainPapers) {
        for (const t of (p.tags || []).slice(0, 5)) domainTags.add(t);
      }
      const tagList = [...domainTags].slice(0, 5).join(", ");
      domainLines.push(
        `- **${domain}** (${domainPapers.length} papers)${tagList ? `: ${tagList}` : ""}`,
      );
    }
    sections.push(domainLines.join("\n"));
  }

  const webCount = papers.filter((p) => p.paperType === "web").length;
  if (webCount > 0)
    sections.push(
      `**Source composition:** ${papers.length - webCount} academic + ${webCount} web`,
    );

  if (metadata.scoreDistribution) {
    const d = metadata.scoreDistribution;
    sections.push(
      `**Quality:** high(${d.high}) / medium(${d.medium}) / low(${d.low})`,
    );
  }

  const result = sections.join("\n");
  return truncate(result, 3000);
}

/**
 * Create output collections for pipeline presets.
 * Common pattern across citation-trace, gap-analysis, literature-scan.
 * Returns undefined ids if creation fails or condition is false (non-blocking).
 */
export async function createOutputCollections(opts: {
  prefix: string;
  subName: string;
  question?: string;
  /** Only create when true. Omit / undefined = always create. */
  condition?: boolean;
}): Promise<{ outputCollectionId?: number; subCollectionId?: number }> {
  if (opts.condition === false) return {};
  try {
    const collection = new Zotero.Collection();
    collection.name = `${opts.prefix}: ${(opts.question || "").slice(0, 60)}`;
    await collection.saveTx();
    const outputCollectionId = collection.id;

    const subCollection = new Zotero.Collection();
    subCollection.name = opts.subName;
    subCollection.parentID = outputCollectionId;
    await subCollection.saveTx();
    const subCollectionId = subCollection.id;

    return { outputCollectionId, subCollectionId };
  } catch (e) {
    Zotero.debug("[Leadero] shared-hooks: " + e);
    // Non-blocking
    return {};
  }
}
