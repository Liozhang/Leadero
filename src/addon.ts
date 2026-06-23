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
    };
  };
  public hooks: typeof hooks;
  public api: object;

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
