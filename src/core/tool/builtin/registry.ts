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
import chatHistoryHandlers from "./handlers/chat-history";
import cronHandlers from "./handlers/cron";
import maintenanceHandlers from "./handlers/maintenance";
import brainHandlers from "./handlers/brain";
import htmlStorageHandlers from "./handlers/html-storage";
import discoveryHandlers from "./handlers/discovery";
import semanticHandlers from "./handlers/semantic";
import readerAnnotationHandlers from "./handlers/readerAnnotation";

// Citation / reading / deep-analysis / feeds / language / undo
import citationHandlers from "./handlers/citation";
import readingSchedulerHandlers from "./handlers/reading-scheduler";
import deepAnalysisHandlers from "./handlers/deep-analysis";
import feedsForwardingHandlers from "./handlers/feeds-forwarding";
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
  "rank-items-by-relevance": "embedding",
  "search-annotations": "embedding",
  "rss-score-relevance": "embedding",
  "find-inline-citations": "embedding",
  "semantic-search-library": "embedding",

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
};
