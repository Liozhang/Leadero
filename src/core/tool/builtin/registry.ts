/**
 * Builtin tool handler registry — pure aggregator.
 *
 * All handler implementations live in modules under ./handlers/. This file
 * imports them and merges into the single `executeTool` object that
 * ToolManager dispatches to via `(executeTool as any)[handler].call(executeTool, args)`.
 *
 * Adding a new handler module:
 *   1. Create handlers/<group>.ts exporting a default object of async handlers.
 *   2. Import it here and add `...newHandlers,` to executeTool below.
 *
 * `TOOL_FEATURE_MAP` is exported separately for ToolManager's provider routing.
 */

import type { AIFeature } from "../../../types/config";

// Handler modules
import itemsHandlers from "./handlers/items";
import notesHandlers from "./handlers/notes";
import tagsHandlers from "./handlers/tags";
import collectionsHandlers from "./handlers/collections";
import academicSearchHandlers from "./handlers/academic-search";
import patentSearchHandlers from "./handlers/patent-search";
import researchHandlers from "./handlers/research";
import probeHandlers from "./handlers/probe";
import exportHandlers from "./handlers/export";
import readerHandlers from "./handlers/reader";
import synthesisHandlers from "./handlers/synthesis";
import tasksHandlers from "./handlers/tasks";
import pdfHandlers from "./handlers/pdf";
import utilitiesHandlers from "./handlers/utilities";
import batchHandlers from "./handlers/batch";
import analysisHandlers from "./handlers/analysis";
import annotationsHandlers from "./handlers/annotations";
import memoryHandlers from "./handlers/memory";
import diagnosticsHandlers from "./handlers/diagnostics";
import chatHistoryHandlers from "./handlers/chatHistory";
import cronHandlers from "./handlers/cron";
import maintenanceHandlers from "./handlers/maintenance";
import brainHandlers from "./handlers/brain";
import htmlStorageHandlers from "./handlers/htmlStorage";
import discoveryHandlers from "./handlers/discovery";
import semanticHandlers from "./handlers/semantic";
import readerAnnotationHandlers from "./handlers/reader";
import libraryHandlers from "./handlers/library";

// Citation / reading / deep-analysis / feeds / language / undo
import citationHandlers from "./handlers/citation";
import readingSchedulerHandlers from "./handlers/reader";
import deepAnalysisHandlers from "./handlers/deepAnalysis";
import feedsForwardingHandlers from "./handlers/feedsForwarding";
import languageHandlers from "./handlers/language";
import undoHandlers from "./handlers/undo";
import agentHandlers from "./handlers/agent";
import trackingHandlers from "./handlers/tracking";

// Datasource file atomic handlers (read-file / parse-csv / parse-json / validate-data).
// Live under ./atomic/ and back the datasource-management agent.
import { readFile } from "./atomic/read-file";
import { parseCsvFile } from "./atomic/parse-csv";
import { parseJsonFile } from "./atomic/parse-json";
import { validateData } from "./atomic/validate-data";

const datasourceFileHandlers = {
  readFile,
  parseCsvFile,
  parseJsonFile,
  validateData,
};

// Datasource query (shared between main Agent and datasource-manager sub-agent)
import { jcrQuery, cassQuery, beallsQuery, warningQuery } from "./atomic/datasource/query";
// JCR write
import {
  jcrInsert,
  jcrUpdate,
  jcrDelete,
  jcrClear,
  jcrExport,
  jcrDryRun,
  jcrImportRows,
} from "./atomic/datasource/write-jcr";
// CASS write
import {
  cassInsert,
  cassUpdate,
  cassDelete,
  cassClear,
  cassExport,
  cassDryRun,
  cassImportRows,
} from "./atomic/datasource/write-cass";
// Warning write
import {
  warningInsert,
  warningUpdate,
  warningDelete,
  warningClear,
  warningExport,
  warningDryRun,
  warningImportRows,
} from "./atomic/datasource/write-warning";
// Bealls write
import {
  beallsJournalsInsert,
  beallsJournalsUpdate,
  beallsJournalsDelete,
  beallsJournalsClear,
  beallsPublishersInsert,
  beallsPublishersUpdate,
  beallsPublishersDelete,
  beallsPublishersClear,
  beallsMetricsInsert,
  beallsMetricsUpdate,
  beallsMetricsDelete,
  beallsMetricsClear,
  beallsClearAll,
  beallsExport,
  beallsDryRun,
  beallsImportRows,
} from "./atomic/datasource/write-bealls";
// Audit
import { listAuditLog, restoreSnapshot } from "./atomic/datasource/audit";

/**
 * Aggregated datasource handler map.
 *
 * Typed explicitly as a map of `(args: any) => Promise<any>` so that the
 * exported `executeTool` does not surface the (un-exported) `WriteContext`
 * interface from write-bealls.ts in its inferred type — TS would otherwise
 * fail with TS4023 (cannot name) when emitting declarations.
 */
const datasourceHandlers: Record<string, (args: any) => Promise<any>> = {
  // Query (shared)
  jcrQuery,
  cassQuery,
  beallsQuery,
  warningQuery,
  // JCR write
  jcrInsert,
  jcrUpdate,
  jcrDelete,
  jcrClear,
  jcrExport,
  jcrDryRun,
  jcrImportRows,
  // CASS write
  cassInsert,
  cassUpdate,
  cassDelete,
  cassClear,
  cassExport,
  cassDryRun,
  cassImportRows,
  // Warning write
  warningInsert,
  warningUpdate,
  warningDelete,
  warningClear,
  warningExport,
  warningDryRun,
  warningImportRows,
  // Bealls write
  beallsJournalsInsert,
  beallsJournalsUpdate,
  beallsJournalsDelete,
  beallsJournalsClear,
  beallsPublishersInsert,
  beallsPublishersUpdate,
  beallsPublishersDelete,
  beallsPublishersClear,
  beallsMetricsInsert,
  beallsMetricsUpdate,
  beallsMetricsDelete,
  beallsMetricsClear,
  beallsClearAll,
  beallsExport,
  beallsDryRun,
  beallsImportRows,
  // Audit
  listAuditLog,
  restoreSnapshot,
};

/**
 * Feature assignment for skills that need specific AI provider routing.
 *
 * Keys MUST be skill.id (kebab-case), NOT handler names (camelCase).
 * Include skills whose handler:
 *   - Calls getActive() internally → needs correct provider pre-set
 *   - Uses EmbeddingsManager → needs "embedding" feature for provider resolution
 *   - Uses modelRouter directly → listed for documentation/cost-tracking consistency
 * Skills returning data for agent processing only (no AI call) are NOT listed.
 */
export const TOOL_FEATURE_MAP: Record<string, AIFeature> = {
  // Translation: dedicated language task
  "translate-text": "translation",
  "extract-paper-keywords": "chat",

  // Metadata: paper metadata extraction, uses agent model
  "score-paper": "agent",

  // Analysis: structure parsing
  "parse-paper-structure": "chat",

  // Synthesis: cross-paper analysis
  "cross-analyze-papers": "chat",

  // Smart Annotation: AI-powered annotation workflow
  "auto-annotate-sections": "chat",
  "summarize-annotations": "chat",
  "batch-annotate-comments": "chat",

  // Vision: image analysis (figures, charts)
  "analyze-image-deep": "vision",
  "analyze-paper-figures": "vision",

  // Discovery: AI-driven paper discovery and research suggestions
  "discover-related-papers": "chat",
  "generate-research-suggestions": "chat",

  // Format Review: paper format compliance checking
  "format-review": "chat",

  // Deep Search: multi-round iterative pipeline
  "deep-search": "chat",

  // Embedding: semantic search / similarity (use embedding-aware provider)
  "qa-cross-papers": "embedding",
  "cluster-annotations": "embedding",
  // search-items: embedding only for semantic/rank shapes; ToolManager
  // downgrades keyword/list/missingPdfOnly calls to "chat" (mode-aware routing)
  "search-items": "embedding",
  "search-annotations": "embedding",
  "rss-score-relevance": "embedding",
  "find-inline-citations": "embedding",

  // Brain: academic knowledge extraction (use strongest model)
  "brain-extract-concepts": "agent",
  "brain-search-concepts": "agent",
  "brain-get-network": "agent",
  "brain-extract-from-conversation": "agent",
  "brain-explain-concept": "agent",
  "brain-forget-concept": "agent",
  "brain-find-gaps": "agent",
  "brain-generate-digest": "agent",

  // Discovery: entity extraction and domain search use AI
  "discover-extract-entities": "agent",
  "discover-search-domain": "agent",
};

// ── Aggregate all handler modules into one flat object ───────────

export const executeTool = {
  ...itemsHandlers,
  ...notesHandlers,
  ...tagsHandlers,
  ...collectionsHandlers,
  ...academicSearchHandlers,
  ...patentSearchHandlers,
  ...researchHandlers,
  ...probeHandlers,
  ...exportHandlers,
  ...readerHandlers,
  ...synthesisHandlers,
  ...tasksHandlers,
  ...pdfHandlers,
  ...utilitiesHandlers,
  ...batchHandlers,
  ...analysisHandlers,
  ...annotationsHandlers,
  ...memoryHandlers,
  ...diagnosticsHandlers,
  ...chatHistoryHandlers,
  ...cronHandlers,
  ...maintenanceHandlers,
  ...brainHandlers,
  ...htmlStorageHandlers,
  ...discoveryHandlers,
  ...semanticHandlers,
  ...libraryHandlers,

  // Citation / reading / deep-analysis / feeds / language
  ...citationHandlers,
  ...readingSchedulerHandlers,
  ...deepAnalysisHandlers,
  ...feedsForwardingHandlers,
  ...languageHandlers,

  // Undo support (capturePreState / captureUndo) — called by name by ToolManager
  ...undoHandlers,

  // Reader-based annotation creation (gated to iframe/sidebar mode)
  ...readerAnnotationHandlers,

  // Sub-agent dispatch (LLM-driven agent tool)
  ...agentHandlers,

  // Item Tracker (deterministic CRUD + check)
  ...trackingHandlers,

  // Datasource file tools (read / parse / validate; backs datasource-mgmt agent)
  ...datasourceFileHandlers,

  // Datasource query / write / audit handlers (JCR / CASS / Warning / Bealls +
  // audit log + snapshot restore). Backs the datasource-manager sub-agent.
  ...datasourceHandlers,
};
