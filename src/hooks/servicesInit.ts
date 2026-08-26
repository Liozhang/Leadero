import {
  scanDuplicatePdfsInItem,
  executeDedupePlan,
} from "../core/zotero/attachmentDedupe";
import {
  institutionalManager,
  persistCookies,
  loadPersistedCookies,
  detectLoginSuccess,
  buildLoginUrl,
} from "../core/metadata/PDFFinderInstitutional";
import appStateManager from "../core/state/AppStateManager";
import MemoryManager from "../core/memory/MemoryManager";
import chatHistoryStore from "../core/memory/ChatHistoryStore";
import SoulManager from "../core/soul/SoulManager";
import TaskManager from "../core/task/TaskManager";
import AICache from "../core/cache/AICache";
import EmbeddingStore from "../core/search/EmbeddingStore";
import noteTemplate from "../modules/noteTemplate";
import ToolManager from "../core/tool/ToolManager";
import promptTemplateManager from "../core/prompt/PromptTemplateManager";
import MethodologyManager from "../core/methodology/MethodologyManager";
import hookManager from "../core/hooks/HookManager";
import AgentSessionManager from "../core/agent/AgentSessionManager";
import providerHealthChecker from "../core/search/ProviderHealthChecker";
import mcpClient from "../core/mcp/MCPClient";
import { MCPManager } from "../core/mcp/MCPManager";
import { anchorProbeJudge } from "../core/probe/AnchorProbeJudge";
import { registerBuiltinProfiles } from "../core/probe/profiles";
import _FulltextSearch from "../core/search/FulltextSearch";
import AutoAnalyzer from "../core/AutoAnalyzer";
import AutoActions from "../core/AutoActions";
import _pdfRecognizer from "../core/pdf/PDFRecognizer";
import _readerStateManager from "../core/reader/ReaderState";
import _attachmentConverter from "../core/attachments/AttachmentConverter";
import _citeManager from "../core/citation/CiteManager";
import agentRouter from "../core/routing/AgentRouter";
import cronScheduler from "../core/cron/CronScheduler";
import { registerNotifier } from "../modules/basic";
import { registerItemTreeColumns } from "../modules/itemTree";
import { registerItemDeleteObserver } from "../core/tracking/ItemDeleteObserver";
import { ChangeTracker } from "../core/tracking/ChangeTracker";
import * as TrackingStore from "../core/tracking/TrackingStore";
import {
  openSplitView,
  cleanupTabResources,
  getSplitTabState,
  registerSplitViewMenu,
  registerOpenDataLoaderMenu,
} from "../core/pdf/splitview/splitViewFactory";
import { translateAndSplitWithOpenDataLoader } from "../core/pdf/translation/opendataloaderSplitAdapter";
import noteVersionStore from "../core/notes/NoteVersionStore";
import * as SessionRepo from "../core/memory/chat/SessionRepo";
import itemMetricsTracker from "../core/metrics/ItemMetricsTracker";
import ProtocolStore from "../core/protocol/ProtocolStore";
import PipelineStore from "../core/protocol/PipelineStore";
import { getPref, getPrefDynamic } from "../utils/prefs";
import { warn } from "../utils/logger";
import {} from "../core/entityTracking";

export async function servicesInit(): Promise<void> {
  // Run versioned pref migrations before any service reads prefs. prefs.js only
  // sets defaults for missing keys; this transforms existing pref values when
  // the config structure changes across releases (Requirement 7). Safe every
  // startup — no-op once at the current version. Must never throw (guarded
  // internally) so it can't break host startup.
  try {
    const { migratePrefs } = await import("../utils/prefMigrations");
    migratePrefs();
  } catch (e) {
    Zotero.debug(`[Leadero] Pref migration dispatch failed (non-fatal): ${e}`);
  }

  // Register all services with AppStateManager for health tracking
  const allServices = [
    "MemoryManager",
    "ChatHistoryStore",
    "SoulManager",
    "TaskManager",
    "AICache",
    "EmbeddingStore",
    "NoteTemplate",
    "ToolManager",
    "PromptTemplateManager",
    "MethodologyManager",
    "HookManager",
    "AgentSessionManager",
    "ProviderHealthChecker",
    "MCPClient",
    "PipelineEngine",
    "AIEnhancements",
    "AgentRouter",
    "CronScheduler",
    "RemoteExecutor",
    "TrackingSchema",
    "MCPServer",
  ];
  // Lazy-loaded modules exposed for integration tests.
  let odlClientMod: any, odlParserMod: any;

  for (const svc of allServices) {
    appStateManager.registerService(svc);
  }

  // AppState is initialized automatically on import
  const _initialState = appStateManager.app.getState();

  // === Phase 1: Independent DB + store initialization (parallel) ===
  // C-3: this array MUST stay index-aligned with the Promise.allSettled list
  // below — a rejected entry is reported to appStateManager under
  // phase1Names[i]. It previously drifted (30 names vs 32 promises, off-by-one
  // from index 6), so failures marked the WRONG service as failed.
  const phase1Names = [
    "MemoryManager",
    "ChatHistoryStore",
    "SoulManager",
    "TaskManager",
    "AICache",
    "EmbeddingStore",
    "PdfChunkStore", // IIFE: PdfChunkStore.initialize + loadIndexFromDB
    "NoteTemplate",
    "BrainSchema",
    "AcademicBrainStore",
    "TokenUsageStore",
    "LensSchema",
    "DomainSchema",
    "DomainEntityStore",
    "ReadingTimeStore",
    "PendingRefStore",
    "JCRSchema",
    "JCRStore",
    "ItemMetricsSchema",
    "CASSSchema",
    "CASSStore",
    "WarningListSchema",
    "WarningListStore",
    "BeallsListSchema",
    "ProtocolSchema",
    "OpenalexJournalCacheSchema",
    "OpenalexJournalCacheStore",
    "TrackingSchema",
    "EntityStore",
    "EventStore",
    "ThemeStore",
    "AuditSchema", // IIFE: AuditSchema + testAccess wiring
  ];

  // F1: Recover stale 'mining' domains left from a previous unclean shutdown.
  // Runs after DomainSchema + DomainEntityStore initialize (Phase 1 awaits below),
  // but the recovery itself must run after Phase 1 completes to guarantee the
  // schema exists. Performed as a sequential post-Phase-1 step.
  const recoverMiningState = async (): Promise<void> => {
    // queryAsync 对写语句的返回形态有两种（纯数字 = 受影响行数，或带
    // rowsAffected 的对象）；两种都取真实值，否则恢复日志恒报 0。
    const affected = (r: unknown): number =>
      typeof r === "number"
        ? r
        : ((r as { rowsAffected?: number } | null)?.rowsAffected ?? 0);
    try {
      // Domains stuck in 'mining' → revert to 'active' so UI is usable.
      const domainResult = await Zotero.DB.queryAsync(
        `UPDATE leadero_domains SET status = 'active', updated_at = ?
         WHERE status = 'mining'`,
        [Date.now()],
      );
      const domainCount = affected(domainResult);

      // Mining runs stuck in 'running' → mark 'interrupted' with completion time.
      const runResult = await Zotero.DB.queryAsync(
        `UPDATE leadero_mining_runs
         SET status = 'interrupted', completed_at = ?
         WHERE status = 'running'`,
        [Date.now()],
      );
      const runCount = affected(runResult);

      if (domainCount > 0 || runCount > 0) {
        Zotero.debug(
          `[Leadero] Mining recovery: ${domainCount} domain(s) reset to 'active', ` +
            `${runCount} mining run(s) marked 'interrupted'.`,
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] Mining recovery failed: ${e}`);
    }
  };
  const [
    brainSchema,
    academicBrainStore,
    tokenUsageStore,
    lensSchema,
    domainSchema,
    domainEntityStore,
    readingTimeStore,
    pendingRefStore,
    jcrSchema,
    jcrStore,
    itemMetricsSchema,
    cassSchema,
    cassStore,
    warningListSchema,
    warningListStore,
    beallsListSchema,
    protocolSchema,
    openalexJournalCacheSchema,
    openalexJournalCacheStore,
    trackingSchema,
    trackingEntityStore,
    trackingEventStore,
    trackingThemeStore,
  ] = await Promise.all([
    import("../core/brain/schema"),
    import("../core/brain/AcademicBrainStore"),
    import("../core/ai/TokenUsageStore"),
    import("../core/brain/domainLens/schema"),
    import("../core/discovery/DomainSchema"),
    import("../core/discovery/DomainEntityStore"),
    import("../core/reading/ReadingTimeStore"),
    import("../core/citation/PendingRefStore"),
    import("../core/data/JCRSchema"),
    import("../core/data/JCRStore"),
    import("../core/data/ItemMetricsSchema"),
    import("../core/data/CASSSchema"),
    import("../core/data/CASSStore"),
    import("../core/data/WarningListSchema"),
    import("../core/data/WarningListStore"),
    import("../core/data/BeallsListSchema"),
    import("../core/protocol/ProtocolSchema"),
    import("../core/data/OpenAlexJournalCacheSchema"),
    import("../core/data/OpenAlexJournalCacheStore"),
    import("../core/tracking/schema/TrackingSchema"),
    import("../core/tracking/EntityStore"),
    import("../core/tracking/EventStore"),
    import("../core/tracking/ThemeStore"),
  ]).then((modules) => modules.map((m) => m.default));
  const phase1Promises: Promise<unknown>[] = [
    MemoryManager.initialize(),
    chatHistoryStore.initialize(),
    SoulManager.initialize(),
    TaskManager.init(),
    AICache.initialize(),
    EmbeddingStore.initialize(),
    (async () => {
      const [{ default: PdfChunkStore }, { default: EmbeddingsManager }] =
        await Promise.all([
          import("../core/search/PdfChunkStore"),
          import("../core/ai/EmbeddingsManager"),
        ]);
      // initialize() no longer takes a dimension — it's inferred from the
      // first embedding (storeChunks) or DB rows (loadIndexFromDB).
      await PdfChunkStore.initialize();
      // Boot must not depend on embedding being configured. getModelInfo()
      // throws a localized error when API mode has no model assigned; here we
      // deliberately degrade (load nothing) with a debug note rather than
      // rejecting this init task. The actionable error surfaces when the user
      // actually runs search/build.
      let bootModelName = '';
      try {
        bootModelName = EmbeddingsManager.getModelInfo().name;
      } catch (e) {
        Zotero.debug(`[Leadero] init: embedding model not configured, skipping PDF chunk index load: ${e}`);
      }
      await PdfChunkStore.loadIndexFromDB(bootModelName);
    })(),
    noteTemplate.initialize(),
    brainSchema.initialize(),
    academicBrainStore.initialize(),
    tokenUsageStore.initialize(),
    lensSchema.initialize(),
    domainSchema.initialize(),
    domainEntityStore.initialize(),
    readingTimeStore.initialize(),
    pendingRefStore.initialize(),
    jcrSchema.initialize(),
    jcrStore.initialize(),
    itemMetricsSchema.initialize(),
    cassSchema.initialize(),
    cassStore.initialize(),
    warningListSchema.initialize(),
    warningListStore.initialize(),
    beallsListSchema.initialize(),
    protocolSchema.initialize(),
    openalexJournalCacheSchema.initialize(),
    openalexJournalCacheStore.initialize(),
    trackingSchema.initialize(),
    trackingEntityStore.initialize(),
    trackingEventStore.initialize(),
    trackingThemeStore.initialize(),
    (async () => {
      const { default: auditSchema } = await import("../core/data/AuditSchema");
      await auditSchema.initialize();
      const crudUtils = await import("../core/data/utils/crud");
      const auditUtils = await import("../core/data/utils/audit");
      const [jcr, cass, warning, bealls] = await Promise.all([
        import("../core/data/JCRStore"),
        import("../core/data/CASSStore"),
        import("../core/data/WarningListStore"),
        import("../core/data/BeallsListStore"),
      ]);
      const { queryPlain } = await import("../core/data/queryPlain");
      const csvParser = await import("../core/data/utils/csvParser");
      const readFileMod = await import("../core/tool/builtin/atomic/read-file");
      const parseCsvMod = await import("../core/tool/builtin/atomic/parse-csv");
      const parseJsonMod =
        await import("../core/tool/builtin/atomic/parse-json");
      const validateDataMod =
        await import("../core/tool/builtin/atomic/validate-data");
      const sendMessageMod = await import("../bridge/handlers/sendMessage");
      const leaderoApiMod = await import("../bridge/LeaderoAPI");
      const filePickerMod = await import("../utils/filePicker");
      const planStoreMod = await import("../core/data/utils/planStore");
      const sessionMod = await import("../core/agent/DatasourceManagerSession");
      const litSearchBridgeMod =
        await import("../core/search/literatureSearchHelpers");
      // Lazy imports for Plan 3 Task 13 integration tests. Loaded here (not at
      // module top) to keep servicesInit's static import surface unchanged and
      // because these modules are only needed by the test accessors below.
      const [
        agentRouterMod,
        toolRegistryMod,
        subAgentConstMod,
        writeJcrMod,
        auditToolsMod,
      ] = await Promise.all([
        import("../core/routing/AgentRouter"),
        import("../core/pipeline/ToolRegistry"),
        import("../core/agent/subAgentConstants"),
        import("../core/tool/builtin/atomic/datasource/write-jcr"),
        import("../core/tool/builtin/atomic/datasource/audit"),
      ]);
      // Lazy imports for OpenDataLoader PDF integration tests.
      [odlClientMod, odlParserMod] = await Promise.all([
        import("../core/pdf/OpenDataLoaderPdfClient"),
        import("../core/tool/builtin/atomic/opendataloader-pdf-parser"),
      ]);
      // Lazy import for RRF hybrid search comparison spec (test/rrf-hybrid-compare.spec.js):
      // registry.executeTool exposes the real searchItems handler dispatch surface.
      const toolExecMod = await import("../core/tool/builtin/registry");
      const embeddingsMod = await import("../core/ai/EmbeddingsManager");
      const embeddingStoreMod = await import("../core/search/EmbeddingStore");
      const semanticSearchMod = await import("../core/search/SemanticSearch");
      // TODO(#25): migrate testAccess to a dev-only channel (__env__ gate).
      // Currently exposed untyped on the global Zotero.Leadero object — 8
      // integration specs depend on it. Full migration requires a test-only
      // bootstrap that doesn't pollute the production public API.
      (Zotero as any).Leadero.testAccess = {
        ...((Zotero as any).Leadero.testAccess ?? {}),
        getAuditSchema: () => auditSchema,
        getCrudUtils: () => crudUtils,
        getAuditUtils: () => auditUtils,
        getStores: () => ({
          jcrStore: jcr.default,
          cassStore: cass.default,
          warningStore: warning.default,
          beallsStore: bealls.default,
        }),
        // Expose queryPlain for tests: Zotero.DB.queryAsync returns raw
        // mozIStorageStatementRow XPCOM objects whose property access proxies
        // to DB-column lookup (JSON.stringify throws "DB column 'toJSON' not
        // found"). queryPlain returns plain JS objects safe to serialize.
        queryPlain,
        getCsvParser: () => csvParser,
        getAtomicTools: () => ({
          readFile: readFileMod.readFile,
          parseCsvFile: parseCsvMod.parseCsvFile,
          parseJsonFile: parseJsonMod.parseJsonFile,
          validateData: validateDataMod.validateData,
        }),
        // Expose for integration smoke test (Plan 2 Task 15):
        // - getSendMessageHandler: verify file-path attachment enrichment
        // - getDataSourcePickFile: verify datasource.pickFile contract directly.
        //   buildLeaderoAPI() instantiates the entire API surface (SoulManager,
        //   AgentEngine, PipelineEngine, ConfigManager, modelRouter, ...) which
        //   may throw during headless test init; testing the pickFile function
        //   reference in isolation avoids that fragility.
        // - buildLeaderoAPI: kept for completeness (full-contract smoke).
        // - getToolManager: verify 4 new tools registered
        getSendMessageHandler: () => sendMessageMod.handleSendMessage,
        getDataSourcePickFile: () => filePickerMod.openFile,
        buildLeaderoAPI: () => leaderoApiMod.buildLeaderoAPI(),
        getToolManager: () => ToolManager,
        getPlanStore: () => planStoreMod,
        getSessionClass: () => sessionMod,
        // Plan 3 Task 13 integration-test accessors. Each returns the module
        // (or named members) so specs can exercise the real runtime singletons
        // (AgentRouter default instance, ToolRegistry pure functions, etc.)
        // rather than importing compiled source directly.
        getAgentRouter: () => agentRouterMod.default,
        getPipelineToolRegistry: () => toolRegistryMod,
        getSubAgentConstants: () => subAgentConstMod,
        getDatasourceWriteTools: () => ({
          jcrDryRun: writeJcrMod.jcrDryRun,
          jcrImportRows: writeJcrMod.jcrImportRows,
          jcrClear: writeJcrMod.jcrClear,
          listAuditLog: auditToolsMod.listAuditLog,
          restoreSnapshot: auditToolsMod.restoreSnapshot,
        }),
        getEnrichJournalMetrics: () => litSearchBridgeMod.enrichJournalMetrics,
        // RRF hybrid search comparison spec: direct handler dispatch
        // (searchItems / searchLibrary / semanticSearchLibrary)
        getToolExecutor: () => toolExecMod.executeTool,
        getEmbeddingTestAccess: () => ({
          embedQuery: (t: string) => embeddingsMod.default.embedQuery(t),
          getModelInfo: () => embeddingsMod.default.getModelInfo(),
          rebuildIndex: (
            model: string,
            embedFn: (text: string) => Promise<number[]>,
            createSearchTextFn: (item: any) => string,
          ) =>
            embeddingStoreMod.default.rebuildIndex(
              model,
              embedFn,
              createSearchTextFn,
            ),
          createItemSearchText: (item: any) =>
            semanticSearchMod.default.createItemSearchText(item),
        }),
      };
    })(),
  ];
  // C-3 guard: surface any future drift between the two lists immediately.
  if (phase1Names.length !== phase1Promises.length) {
    Zotero.debug(
      `[Leadero] phase1 misaligned: ${phase1Names.length} names vs ${phase1Promises.length} promises — health reporting will mark wrong services`,
    );
  }
  const phase1Results = await Promise.allSettled(phase1Promises);
  for (const [i, result] of phase1Results.entries()) {
    if (result.status === "rejected") {
      const svcName = phase1Names[i];
      Zotero.debug(
        `[Leadero] Phase 1 service ${svcName} failed: ${result.reason}`,
      );
      appStateManager.setServiceStatus(svcName, "failed");
    }
  }

  // F1: Recover stale 'mining' domains / 'running' MiningRuns left from
  // an unclean shutdown (crash, force-quit). Must run AFTER Phase 1 so the
  // leadero_domains and leadero_mining_runs tables exist.
  await recoverMiningState();

  // 1.0.0 Background: import journal quality data sequentially (fire-and-forget)
  // Serialized to avoid SQLite write lock contention between three large imports.
  // Data is externalized as JSON under addon/data/ (see scripts/import-{jcr,cass,bealls,warning}.cjs)
  // to keep it out of the main leadero.js bundle. Loaded lazily on first import.
  (async () => {
    const { loadDataFile } = await import("../core/data/DataLoader");

    // 1. JCR data
    // Check the DB year BEFORE reading+parsing the (large) JSON file. On a warm
    // DB this avoids an 8MB parse on every startup; loadDataFile's in-process
    // cache still serves the parsed data if some other path needs it later.
    try {
      const jcrStore = (await import("../core/data/JCRStore")).default;
      const JCR_EXPECTED_YEAR = 2024; // matches jcr-2024.json's embedded `year`
      const latestYear = await jcrStore.getLatestYear();
      if (latestYear !== JCR_EXPECTED_YEAR) {
        const jcr = await loadDataFile<{
          year: number;
          data: (string | number | null)[][];
        }>("jcr-2024.json");
        // tuple[] → object[] via IMPORT_COLUMNS mapping
        const JCR_COLUMNS = [
          "jcr_year",
          "journal_name",
          "abbreviated_name",
          "publisher",
          "issn",
          "eissn",
          "total_cites",
          "total_articles",
          "citable_items",
          "cited_half_life",
          "citing_half_life",
          "jif",
          "five_year_jif",
          "jif_without_self",
          "jci",
          "jif_quartile",
          "jif_rank",
        ];
        const objRows = jcr.data.map((tuple) => {
          const o: Record<string, unknown> = {};
          JCR_COLUMNS.forEach((c, i) => {
            o[c] = tuple[i];
          });
          return o;
        });
        const result = await jcrStore.importRows(objRows);
        Zotero.debug(
          `[Leadero] JCR data imported: ${result.inserted} records (year ${jcr.year})`,
        );
      }
    } catch (e) {
      // JCR powers journal-impact scoring + recommendations; a failed import
      // degrades those features silently. Surface as warn + degraded status so
      // the UI/health panel can reflect it rather than looking healthy.
      warn("startup.jcr_import_failed", { error: String(e) });
      appStateManager.setServiceStatus("JCRStore", "degraded");
    }

    // 2. CASS quartile data
    try {
      const cassStore = (await import("../core/data/CASSStore")).default;
      const CASS_EXPECTED_YEAR = 2025; // matches cass-2025.json's embedded `year`
      const latestYear = await cassStore.getLatestYear();
      if (latestYear !== CASS_EXPECTED_YEAR) {
        const cass = await loadDataFile<{
          year: number;
          data: (string | number | null)[][];
        }>("cass-2025.json");
        // tuple[] → object[] via IMPORT_COLUMNS mapping
        const CASS_COLUMNS = [
          "cass_year",
          "journal_name",
          "issn",
          "eissn",
          "is_review",
          "is_oa",
          "wos_category",
          "major_category",
          "major_category_en",
          "major_quartile",
          "major_rank",
          "major_total",
          "is_top",
          "minor_categories",
        ];
        const objRows = cass.data.map((tuple) => {
          const o: Record<string, unknown> = {};
          CASS_COLUMNS.forEach((c, i) => {
            o[c] = tuple[i];
          });
          return o;
        });
        const result = await cassStore.importRows(objRows);
        Zotero.debug(
          `[Leadero] CASS data imported: ${result.inserted} records (year ${cass.year})`,
        );
      }
    } catch (e) {
      warn("startup.cass_import_failed", { error: String(e) });
      appStateManager.setServiceStatus("CASSStore", "degraded");
    }

    // 3. Warning list data
    try {
      const warningStore = (await import("../core/data/WarningListStore"))
        .default;
      const count = await warningStore.getCount();
      if (count === 0) {
        const warning = await loadDataFile<{
          data: (string | number | null)[][];
        }>("warning.json");
        // tuple[] → object[] via IMPORT_COLUMNS mapping
        const WARNING_COLUMNS = [
          "journal_name",
          "warning_year",
          "warning_level",
          "warning_level_en",
          "warning_reason",
          "warning_reason_en",
        ];
        const objRows = warning.data.map((tuple) => {
          const o: Record<string, unknown> = {};
          WARNING_COLUMNS.forEach((c, i) => {
            o[c] = tuple[i];
          });
          return o;
        });
        const result = await warningStore.importRows(objRows);
        Zotero.debug(
          `[Leadero] Warning data imported: ${result.inserted} records`,
        );
      }
    } catch (e) {
      warn("startup.warninglist_import_failed", { error: String(e) });
      appStateManager.setServiceStatus("WarningListStore", "degraded");
    }

    // 4. Beall's list data (predatory journals/publishers/misleading metrics)
    try {
      const beallsStore = (await import("../core/data/BeallsListStore"))
        .default;
      const counts = await beallsStore.getCounts();
      if (
        counts.journals === 0 &&
        counts.publishers === 0 &&
        counts.metrics === 0
      ) {
        const bealls = await loadDataFile<{
          standalone: (string | null)[][];
          publishers: (string | null)[][];
          hijacked: (string | null)[][];
          misleading: (string | null)[][];
        }>("bealls.json");
        // tuple[][] → object[] mapping per segment
        const standalone = bealls.standalone.map((t) => ({
          journal_name: t[0],
          journal_url: t[1],
        }));
        const publishers = bealls.publishers.map((t) => ({
          publisher_name: t[0],
          publisher_url: t[1],
        }));
        const hijacked = bealls.hijacked.map((t) => ({
          journal_name: t[0],
          journal_url: t[1],
          extra: t[2],
        }));
        const misleading = bealls.misleading.map((t) => ({
          metric_name: t[0],
          metric_url: t[1],
        }));
        const imported = await beallsStore.importRows({
          standalone,
          publishers,
          hijacked,
          misleading,
        });
        Zotero.debug(
          `[Leadero] Bealls data imported: ${imported.journals} journals, ${imported.publishers} publishers, ${imported.metrics} misleading metrics`,
        );
      }
    } catch (e) {
      warn("startup.bealls_import_failed", { error: String(e) });
      appStateManager.setServiceStatus("BeallsListStore", "degraded");
    }
  })();

  // 1.0.1 Background: detect stale facts (fire-and-forget)
  (async () => {
    try {
      const { default: driftDetector } =
        await import("../core/memory/DriftDetector");
      const result = await driftDetector.detectDrift();
      if (result.markedStale > 0) {
        Zotero.debug(
          `[Leadero] DriftDetector: ${result.markedStale} facts marked stale`,
        );
      }
    } catch (e) {
      Zotero.debug("[Leadero] DriftDetector startup failed: " + e);
    }
  })();

  // 1.1.1 Background: extract missing session summaries (fire-and-forget)
  (async () => {
    try {
      const { default: backgroundExtractor } =
        await import("../core/memory/SessionSummaryBackfiller");
      const count = await backgroundExtractor.extractMissingSummaries();
      if (count > 0) {
        Zotero.debug(
          `[Leadero] BackgroundExtractor: extracted ${count} missing summaries`,
        );
      }
    } catch (e) {
      Zotero.debug("[Leadero] BackgroundExtractor startup failed: " + e);
    }
  })();

  // 1.0.2 Background: prune audit log + snapshots (fire-and-forget)
  (async () => {
    try {
      const { pruneSnapshots, pruneAuditLog } =
        await import("../core/data/utils/audit");
      const sp = await pruneSnapshots();
      const ap = await pruneAuditLog();
      if (sp.deleted > 0 || ap.deleted > 0) {
        Zotero.debug(
          `[Leadero] Audit cleanup: ${sp.deleted} snapshots, ${ap.deleted} log entries pruned`,
        );
      }
    } catch (e) {
      Zotero.debug("[Leadero] Audit cleanup failed: " + e);
    }
  })();

  // 1.1.2 Background: initialize Brain triggers (fire-and-forget)
  (async () => {
    try {
      const { default: brainTriggers } =
        await import("../core/brain/BrainTriggers");
      await brainTriggers.initialize();
    } catch (e) {
      Zotero.debug("[Leadero] BrainTriggers startup failed: " + e);
    }
  })();

  // 2. AI Providers are now dynamically managed via ConfigManager
  //    No static registration needed — getProviderForFeature() resolves on demand

  // Sync AppState with actual soul (SoulManager may have failed, guard it)
  try {
    const activeSoulId = SoulManager.getActiveSoulId();
    appStateManager.setCurrentSoul(activeSoulId);
  } catch (e) {
    Zotero.debug("[Leadero] Failed to sync active soul: " + e);
    appStateManager.setServiceStatus("SoulManager", "failed");
  }

  // 3.5.1 Initialize HookManager (subscribe to agent events)
  try {
    hookManager.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] HookManager init failed: " + e);
    appStateManager.setServiceStatus("HookManager", "failed");
  }

  // 3.6. Multi-Agent System (AgentSessionManager)
  try {
    await AgentSessionManager.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] AgentSessionManager init failed: " + e);
    appStateManager.setServiceStatus("AgentSessionManager", "failed");
  }

  // 3.7. Discussion Room — 建表 + 崩溃恢复（running/paused → interrupted）
  try {
    const { default: discussionStore } = await import(
      "../core/discussion/DiscussionStore"
    );
    const { default: discussionOrchestrator } = await import(
      "../core/discussion/DiscussionOrchestrator"
    );
    await discussionStore.initialize();
    await discussionOrchestrator.recoverInterrupted();
    // E2E 全链测试访问口（test/discussion-quickstart-e2e.spec.js）：
    // 编排器/存储/事件总线 + 事件名常量，跑真实 quickStart→召集→路由→轮次链
    const { agentEvents } = await import("../core/agent/AgentEventBus");
    const { DISCUSSION_EVENTS } = await import("../types/discussion");
    (Zotero as any).Leadero.testAccess = {
      ...((Zotero as any).Leadero.testAccess ?? {}),
      getDiscussionOrchestrator: () => discussionOrchestrator,
      getDiscussionStore: () => discussionStore,
      getAgentEventBus: () => agentEvents,
      getDiscussionEvents: () => DISCUSSION_EVENTS,
    };
  } catch (e) {
    Zotero.debug("[Leadero] DiscussionStore init failed: " + e);
  }

  // === Phase 2: Systems that depend on Phase 1 ===
  const phase2Names = [
    "ToolManager",
    "PromptTemplateManager",
    "MethodologyManager",
  ];
  const phase2Results = await Promise.allSettled([
    ToolManager.initialize(),
    promptTemplateManager.initialize(),
    MethodologyManager.initialize(),
  ]);
  for (const [i, result] of phase2Results.entries()) {
    if (result.status === "rejected") {
      const svcName = phase2Names[i];
      Zotero.debug(
        `[Leadero] Phase 2 service ${svcName} failed: ${result.reason}`,
      );
      appStateManager.setServiceStatus(svcName, "failed");
    }
  }

  // 4.0.1 Provider health checks — fire-and-forget (non-blocking)
  // Results populate providerHealthChecker status map asynchronously;
  // consumers handle untested state gracefully.
  providerHealthChecker.runAllTests().catch((e) => {
    Zotero.debug("[Leadero] Provider health check failed: " + e);
    appStateManager.setServiceStatus("ProviderHealthChecker", "failed");
  });

  // 4.0.2 Run AI provider health checks (static config validation, no API calls)
  try {
    const { default: aiHealthChecker } =
      await import("../core/ai/AIProviderHealthChecker");
    await aiHealthChecker.runCheck();
  } catch (e) {
    Zotero.debug("[Leadero] AI provider health check failed: " + e);
  }

  // 4.1 MCP Client — connect to external MCP servers (optional)
  if (getPrefDynamic("mcp.client.enabled")) {
    try {
      await mcpClient.initialize();
      new MCPManager(mcpClient);
    } catch (e) {
      Zotero.debug("[Leadero] MCP client init failed: " + e);
      appStateManager.setServiceStatus("MCPClient", "failed");
    }
  }

  // 4.1b MCP Server — expose Leadero tools to external agents (optional).
  // Read-only by default (write tools rejected unless mcp.server.allowWrite).
  // Gated on ToolManager health: a server with no callable tools is worse
  // than no server. Fire-and-forget (like providerHealthChecker): port-bind
  // retries can take up to 1.5s and must not block the startup chain.
  if (getPrefDynamic("mcp.server.enabled")) {
    if (ToolManager.listTools().length === 0) {
      Zotero.debug("[Leadero] MCP server not started: ToolManager unavailable");
      appStateManager.setServiceStatus("MCPServer", "failed");
    } else {
      void import("../core/mcp/MCPServer")
        .then(({ default: mcpServer }) => mcpServer.start())
        .then(() => {
          appStateManager.setServiceStatus("MCPServer", "healthy");
        })
        .catch((e) => {
          Zotero.debug("[Leadero] MCP server start failed: " + e);
          appStateManager.setServiceStatus("MCPServer", "failed");
        });
    }
  }

  // 4.2 Research system (PipelineEngine)
  try {
    const PipelineEngineModule =
      await import("../core/pipeline/PipelineEngine");
    await PipelineEngineModule.default.getInstance().initialize();
  } catch (e) {
    Zotero.debug("[Leadero] Research system init failed: " + e);
    appStateManager.setServiceStatus("PipelineEngine", "failed");
  }

  // 6.5 Initialize AI enhancements.
  // reloadFromPrefs() is shared with the prefs panel so toggles apply live.
  try {
    AutoAnalyzer.reloadFromPrefs();
    AutoActions.reloadFromPrefs();
  } catch (e) {
    Zotero.debug("[Leadero] AI enhancements config failed: " + e);
    appStateManager.setServiceStatus("AIEnhancements", "failed");
  }

  // 6.5.1 Citation backfill — catch up pre-existing items the auto-resolve
  // never covered (it only listens to item-add). Delayed 30s to stay out of
  // the startup critical path; bounded to 50 items per session and fully
  // idempotent (see AutoActions.runCitationBackfill).
  (globalThis as any).setTimeout(() => {
    try {
      if (_globalThis.addon?.data.alive) {
        void AutoActions.runCitationBackfill(50);
      }
    } catch (e) {
      Zotero.debug("[Leadero] citation backfill scheduling failed: " + e);
    }
  }, 30_000);

  // 6.6 Initialize additional Zotero APIs
  // (pdfRecognizer, readerStateManager, attachmentConverter initialized on demand)

  // 6.10 Initialize Agent Router (after SoulManager)
  try {
    await agentRouter.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] Agent Router init failed: " + e);
    appStateManager.setServiceStatus("AgentRouter", "failed");
  }

  // 6.11 Initialize Cron Scheduler (after Agent Router)
  if (getPref("cron.enabled")) {
    try {
      await cronScheduler.initialize();
      cronScheduler.start();
    } catch (e) {
      Zotero.debug("[Leadero] Cron Scheduler init failed: " + e);
      appStateManager.setServiceStatus("CronScheduler", "failed");
    }
  }

  // registerPrefs / registerNotifier / registerItemDeleteObserver /
  // registerItemTreeColumns are wrapped via safeRegister so a single throwing
  // registration never aborts the rest of startup (host fault tolerance).
  const { safeRegister } = await import("../utils/safeRegister");

  // M-18: the remote-exec preference defaults block that lived here was
  // removed. It wrote BARE keys via Zotero.Prefs.set(key, value, true) — no
  // leadero branch prefix — so nothing in the codebase ever read them back
  // (all reads go through the prefixed getPref/getPrefDynamic). The correct
  // defaults already ship in addon/prefs.js:114-116 and are interlocked by
  // the defaults.ts consistency test.

  // Remote execution daemon (gated by master switch)
  if (getPrefDynamic("security.remoteExec.enabled")) {
    try {
      const { default: remoteExecManager } =
        await import("../core/remote/RemoteExecManager");
      await remoteExecManager.startup();
      appStateManager.setServiceStatus("RemoteExecutor", "healthy");
    } catch (e) {
      Zotero.debug("[Leadero] RemoteExecutor init error: " + e);
      appStateManager.setServiceStatus("RemoteExecutor", "failed");
    }
  }

  await safeRegister("Notifier", () => registerNotifier());

  // Anchor-Probe 通用判决器：订阅 agent:turn:end，按 session 挂载三判决
  // （偏离转向 / 孤儿核查 / 增益停止）；注册内置 profile（generic 兜底 +
  // academic 学术审计）。attach 幂等，profile 注册幂等。
  await safeRegister("AnchorProbe", () => {
    anchorProbeJudge.attach();
    registerBuiltinProfiles();
  });

  // Initialize Item Tracker schema migration
  try {
    await ChangeTracker.initialize();
  } catch (e) {
    Zotero.debug(`[Item Tracker] initialize failed: ${e}`);
  }

  // Initialize unified TrackingScheduler (independent tick loop; does NOT
  // depend on cron.enabled, which defaults to false). Runs after the unified
  // stores are ready.
  try {
    const { default: trackingScheduler } =
      await import("../core/tracking/TrackingScheduler");
    await trackingScheduler.initialize();
  } catch (e) {
    Zotero.debug(`[Leadero] TrackingScheduler initialize failed: ${e}`);
    appStateManager.setServiceStatus("TrackingScheduler", "failed");
  }

  // Expose tracking classes on addon for test access (Zotero.Leadero.tracking)
  _globalThis.addon.tracking = {
    ChangeTracker,
    Store: TrackingStore,
    // Unified tracking (phase 1): EntityStore over leadero_entities.
    EntityStore:
      trackingEntityStore as typeof import("../core/tracking/EntityStore").default,
    EventStore:
      trackingEventStore as typeof import("../core/tracking/EventStore").default,
    ThemeStore:
      trackingThemeStore as typeof import("../core/tracking/ThemeStore").default,
    Scheduler: (await import("../core/tracking/TrackingScheduler")).default,
  };

  // Expose cleanup stores on addon for test access (Zotero.Leadero.cleanup).
  // The destructure above yields a widened union (every store default shares
  // one inferred type from .map(m => m.default)), so the cast here reflects
  // the known runtime types rather than fighting the inference.
  _globalThis.addon.cleanup = {
    noteVersionStore,
    tokenUsageStore,
    readingTimeStore,
    domainEntityStore,
    SessionRepo,
    protocolStore: ProtocolStore,
    pipelineStore: PipelineStore,
  } as NonNullable<typeof _globalThis.addon.cleanup>;

  // Expose attachmentDedupe for test access (Zotero.Leadero.attachmentDedupe)
  _globalThis.addon.attachmentDedupe = {
    scanDuplicatePdfsInItem,
    executeDedupePlan,
  };

  // Expose split-view reader for test access (Zotero.Leadero.splitView).
  _globalThis.addon.splitView = {
    openSplitView,
    cleanupTabResources,
    getSplitTabState,
  };

  // Expose the translate→split orchestrator for test access.
  _globalThis.addon.splitTranslate = {
    translateAndSplitWithOpenDataLoader,
  };

  // Register the split-view entry in the reader's blank-area context menu.
  // registerEventListener is global (once per plugin lifecycle), so this goes
  // here rather than in per-window onMainWindowLoad.
  try {
    registerSplitViewMenu();
    // The legacy built-in translation path (registerSplitTranslateMenu) is
    // DISABLED — it required an ONNX runtime that cannot load in Zotero's
    // SpiderMonkey. OpenDataLoader replaces it.
    // OpenDataLoader path: the DEFAULT translation path (no ORT, no Python,
    // no external runtime beyond Java + the Leadero-configured model).
    registerOpenDataLoaderMenu();
  } catch (e) {
    Zotero.debug("[Leadero] split-view menu registration failed: " + e);
  }

  // P0-B: Expose InstitutionalLoginManager for test + UI access (Zotero.Leadero.institutionalLogin)
  // 实例方法（startLogin/logout/restoreFromKeychain/isLoggedIn/getCookieContextId）在原型上；
  // 独立函数（persistCookies/loadPersistedCookies/detectLoginSuccess/buildLoginUrl）挂为 own 属性。
  _globalThis.addon.institutionalLogin = Object.assign(institutionalManager, {
    persistCookies,
    loadPersistedCookies,
    detectLoginSuccess,
    buildLoginUrl,
  });

  // Expose OpenDataLoader PDF helpers for runtime tests (Zotero.Leadero.opendataloaderPdf)
  _globalThis.addon.opendataloaderPdf = {
    checkHealth: () => odlClientMod.checkHealth(),
    parseItemPdfToMarkdown: (itemId: number, options?: any) =>
      odlParserMod.parseItemPdfToMarkdown(itemId, options),
  };

  // P0-B: 启动时异步恢复已存机构登录（无感续登，不阻塞启动）
  // userContextId 是运行时数字、重启重置，需 restoreFromKeychain 重建容器 + 重塞 cookie。
  // 一次只激活一种（break on first success）。
  (async () => {
    try {
      const types = ["webvpn", "carsi", "ezproxy"] as const;
      for (const type of types) {
        const config = {
          school: getPrefDynamic("institutional.webvpn.school") as string,
          idp: getPrefDynamic("institutional.carsi.idp") as string,
          url: getPrefDynamic("institutional.ezproxy.url") as string,
        };
        // 只恢复有配置的类型
        if (type === "webvpn" && !config.school) continue;
        if (type === "carsi" && !config.idp) continue;
        if (type === "ezproxy" && !config.url) continue;
        const ok = await institutionalManager.restoreFromKeychain(type, config);
        if (ok) {
          Zotero.debug(`[Leadero] Restored ${type} session from keychain`);
          break; // 一次激活一种
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] Session restore failed: ${e}`);
    }
  })();

  await safeRegister("ItemDeleteObserver", () => registerItemDeleteObserver());
  // registerMenus() moved to onMainWindowLoad (needs window for XUL DOM)
  await safeRegister("ItemTreeColumns", () => registerItemTreeColumns());

  // Initialize item metrics tracker (auto-fetch JCR data for new items)
  // Tracker always runs for background scoring; column visibility is controlled by pref
  try {
    await itemMetricsTracker.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] ItemMetricsTracker init failed: " + e);
  }

  // Initialize reading time tracker (registers Notifier observer + attaches to existing windows)
  try {
    const readingTimeTracker = (
      await import("../core/reading/ReadingTimeTracker")
    ).default;
    readingTimeTracker.initialize();
  } catch (e) {
    Zotero.debug("[Leadero] ReadingTimeTracker global init failed: " + e);
  }
}
