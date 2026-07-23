import { config } from "../package.json";
import hooks from "./hooks";

class Addon {
  public data: {
    alive: boolean;
    config: typeof config;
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
  };

  constructor() {
    this.data = {
      alive: true,
      config,
      env: __env__,
      initialized: false,
    };
    this.hooks = hooks;
    this.api = {};
  }
}

export default Addon;
