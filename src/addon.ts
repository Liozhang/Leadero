import { config } from "../package.json";
<<<<<<< HEAD
import { ColumnOptions, DialogHelper } from "zotero-plugin-toolkit";
import hooks from "./hooks";
import { createZToolkit } from "./utils/ztoolkit";
=======
import hooks from "./hooks";
>>>>>>> feat/baseui-reui-tailwind-migration

class Addon {
  public data: {
    alive: boolean;
    config: typeof config;
<<<<<<< HEAD
    // Env type, see build.js
    env: "development" | "production";
    ztoolkit: ZToolkit;
    locale?: {
      current: any;
    };
    prefs?: {
      window: Window;
      columns: Array<ColumnOptions>;
      rows: Array<{ [dataKey: string]: string }>;
    };
    dialog?: DialogHelper;
  };
  // Lifecycle hooks
  public hooks: typeof hooks;
  // APIs
  public api: object;

=======
    env: "development" | "production";
    initialized?: boolean;
    locale?: {
      current: any;
      /**
       * 全量 locale 缓存快照，由 onStartup 预热一次（resolveAllLocaleKeys 同步结果）。
       * 子窗口的 bridge 调用 resolveAllLocaleKeys 时优先返回此快照，
       * 避免每次打开 dashboard 都重新加载 FTL + 解析 2290 个 key。
       */
      cacheSnapshot?: Record<string, string>;
    };
    /** Optional dialog reference (set at runtime) */
    dialog?: {
      window?: any;
    };
    /** Preference window reference */
    prefs?: {
      window?: any;
      columns?: any[];
      rows?: any[];
      /** 关闭 prefs 面板时是否需要重新跑 provider 健康检查（API key 变更后置脏） */
      _healthDirty?: boolean;
      /** 动态字段反向同步 observer 的 unregister symbol（unload 时用） */
      _dynamicSyncObserver?: symbol | null;
    };
  };
  public hooks: typeof hooks;
  public api: object;

  /** Test/debug entry points for Item Tracker. Loaded after servicesInit. */
  public tracking?: {
    ChangeTracker: typeof import('./core/tracking/ChangeTracker').default;
    Store: typeof import('./core/tracking/TrackingStore');
    /** Unified tracking (phase 1): EntityStore over leadero_entities. */
    EntityStore: typeof import('./core/tracking/EntityStore').default;
    /** Unified tracking (phase 1): EventStore over leadero_tracking_events. */
    EventStore: typeof import('./core/tracking/EventStore').default;
        /** Unified tracking (phase 1): ThemeStore over leadero_themes. */
        ThemeStore: typeof import('./core/tracking/ThemeStore').default;
        /** Unified tracking (phase 1): TrackingScheduler (tick loop + checks). */
        Scheduler: typeof import('./core/tracking/TrackingScheduler').default;
  };

  // ── Runtime-injected test/debug namespaces ───────────────────────────
  // These are assigned in servicesInit.ts via (_globalThis as any).addon.X.
  // Declared here (matching addon.d.ts) so the type system covers them
  // instead of leaving them as implicit `any`. All optional — only present
  // after servicesInit completes.

  /** Cleanup/version stores exposed for integration tests. */
  public cleanup?: {
    noteVersionStore: typeof import('./core/notes/NoteVersionStore').default;
    tokenUsageStore: typeof import('./core/ai/TokenUsageStore').default;
    readingTimeStore: typeof import('./core/reading/ReadingTimeStore').default;
    domainEntityStore: typeof import('./core/discovery/DomainEntityStore').default;
    SessionRepo: typeof import('./core/memory/chat/SessionRepo');
    protocolStore: typeof import('./core/protocol/ProtocolStore').default;
    pipelineStore: typeof import('./core/protocol/PipelineStore').default;
  };

  /** PDF attachment dedupe helpers exposed for tests. */
  public attachmentDedupe?: {
    scanDuplicatePdfsInItem: typeof import('./core/zotero/attachmentDedupe').scanDuplicatePdfsInItem;
    executeDedupePlan: typeof import('./core/zotero/attachmentDedupe').executeDedupePlan;
  };

  /** Split-view reader entry points exposed for tests. */
  public splitView?: {
    openSplitView: typeof import('./core/pdf/splitview/splitViewFactory').openSplitView;
    cleanupTabResources: typeof import('./core/pdf/splitview/splitViewFactory').cleanupTabResources;
    getSplitTabState: typeof import('./core/pdf/splitview/splitViewFactory').getSplitTabState;
  };

  /** Translate→split orchestrator exposed for tests. */
  public splitTranslate?: {
    translateAndSplitWithOpenDataLoader: typeof import('./core/pdf/translation/opendataloaderSplitAdapter').translateAndSplitWithOpenDataLoader;
  };

  /** Institutional login manager + helpers exposed for test/UI access. */
  public institutionalLogin?: object;

  /** OpenDataLoader PDF helpers exposed for runtime tests. */
  public opendataloaderPdf?: {
    checkHealth: () => Promise<any>;
    parseItemPdfToMarkdown: (itemId: number, options?: any) => Promise<any>;
  };

>>>>>>> feat/baseui-reui-tailwind-migration
  constructor() {
    this.data = {
      alive: true,
      config,
      env: __env__,
<<<<<<< HEAD
      ztoolkit: createZToolkit(),
=======
      initialized: false,
>>>>>>> feat/baseui-reui-tailwind-migration
    };
    this.hooks = hooks;
    this.api = {};
  }
}

export default Addon;
