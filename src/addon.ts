import { config } from "../package.json";
import hooks from "./hooks";
import { log } from "./utils/logger";

class Addon {
  public data: {
    alive: boolean;
    config: typeof config;
    env: "development" | "production";
    initialized?: boolean;
    locale?: {
      current: any;
    };
  };
  public hooks: typeof hooks;
  public api: object;

  constructor() {
    log("Addon.constructor: Creating Addon instance...");
    this.data = {
      alive: true,
      config,
      env: __env__,
      initialized: false,
    };
    this.hooks = hooks;
    this.api = {};
    log("Addon.constructor: Addon instance created ✓");
  }
}

export default Addon;
