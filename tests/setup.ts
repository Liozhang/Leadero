/**
 * Test setup - Mock Zotero global variables for unit testing.
 */

// Mock Zotero global
(globalThis as any).Zotero = {
  debug: (...args: any[]) => console.log("[Zotero]", ...args),
  initializationPromise: Promise.resolve(),
  unlockPromise: Promise.resolve(),
  uiReadyPromise: Promise.resolve(),
  Prefs: {
    get: (key: string, _sync?: boolean) => {
      const defaults: Record<string, any> = {
        "extensions.zotero.zoteroclaw.ai.provider": "openai",
        "extensions.zotero.zoteroclaw.ai.openai.apiKey": "test-key",
        "extensions.zotero.zoteroclaw.ai.openai.model": "gpt-4o",
        "extensions.zotero.zoteroclaw.ai.openai.baseUrl":
          "https://api.openai.com/v1",
        "extensions.zotero.zoteroclaw.ai.claude.apiKey": "",
        "extensions.zotero.zoteroclaw.ai.claude.model":
          "claude-sonnet-4-20250514",
        "extensions.zotero.zoteroclaw.ai.claude.baseUrl":
          "https://api.anthropic.com",
        "extensions.zotero.zoteroclaw.ai.zhipu.apiKey": "",
        "extensions.zotero.zoteroclaw.ai.zhipu.model": "glm-4",
        "extensions.zotero.zoteroclaw.ai.zhipu.baseUrl":
          "https://open.bigmodel.cn/api/paas/v4",
        "extensions.zotero.zoteroclaw.ai.local.baseUrl":
          "http://localhost:11434",
        "extensions.zotero.zoteroclaw.ai.local.model": "llama3",
        "extensions.zotero.zoteroclaw.ai.temperature": 0.7,
        "extensions.zotero.zoteroclaw.ai.maxTokens": 4096,
        "extensions.zotero.zoteroclaw.ai.maxIterations": 10,
        "extensions.zotero.zoteroclaw.soul.active": "default",
        "extensions.zotero.zoteroclaw.channel.chat.enabled": true,
        "extensions.zotero.zoteroclaw.channel.telegram.enabled": false,
        "extensions.zotero.zoteroclaw.channel.telegram.botToken": "",
        "extensions.zotero.zoteroclaw.channel.telegram.chatId": "",
        "extensions.zotero.zoteroclaw.channel.wecom.enabled": false,
        "extensions.zotero.zoteroclaw.channel.wecom.webhookUrl": "",
        "extensions.zotero.zoteroclaw.channel.discord.enabled": false,
        "extensions.zotero.zoteroclaw.channel.discord.botToken": "",
        "extensions.zotero.zoteroclaw.channel.discord.channelId": "",
        "extensions.zotero.zoteroclaw.channel.slack.enabled": false,
        "extensions.zotero.zoteroclaw.channel.slack.botToken": "",
        "extensions.zotero.zoteroclaw.channel.slack.channelId": "",
        "extensions.zotero.zoteroclaw.mcp.enabled": false,
        "extensions.zotero.zoteroclaw.mcp.port": 45823,
        "extensions.zotero.zoteroclaw.advanced.debugLog": true,
        "extensions.zotero.zoteroclaw.advanced.timeout": 30000,
      };
      return defaults[key];
    },
    set: (key: string, value: any, _sync?: boolean) => {
      // No-op in tests
    },
    clear: (key: string, _sync?: boolean) => {
      // No-op in tests
    },
  },
  HTTP: {
    request: async (
      method: string,
      url: string,
      options?: any,
    ): Promise<any> => {
      return { response: {} };
    },
  },
  DB: {
    query: (_sql: string, _params?: any[]): any[] => [],
    queryAsync: async (_sql: string, _params?: any[]): Promise<any[]> => [],
    beginTransaction: () => {},
    commitTransaction: () => {},
    rollbackTransaction: () => {},
  },
  Search: class {
    conditions: Array<[string, string, string]> = [];
    addCondition(condition: string, operator: string, value: string) {
      this.conditions.push([condition, operator, value]);
    }
    async search(): Promise<number[]> {
      return [];
    }
  },
  Items: {
    get: (_id: number | number[]) => ({}),
    getAsync: async (_id: number) => ({}),
  },
  Collections: {
    getAll: () => [],
  },
  PreferencePanes: {
    register: () => {},
  },
  Notifier: {
    registerObserver: () => "test-notifier-id",
    unregisterObserver: () => {},
  },
  Plugins: {
    addObserver: () => {},
  },
  ItemPaneManager: {
    registerSection: () => {},
    registerInfoRow: () => {},
    unregisterSection: () => {},
  },
  ItemTreeManager: {
    registerColumns: async () => {},
  },
  Reader: {
    registerEventListener: () => {},
  },
  MenuManager: {
    registerMenu: () => {},
  },
  Promise: {
    delay: (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
    defer: () => {
      let resolve: any, reject: any;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    },
  },
  getMainWindows: () => [],
  isMac: false,
};

// Mock Services
(globalThis as any).Services = {
  io: {
    newURI: (spec: string) => ({ spec }),
  },
  scriptloader: {
    loadSubScript: () => {},
  },
};

// Mock Components
(globalThis as any).Components = {
  classes: {},
  interfaces: {},
};

(globalThis as any).Cc = (globalThis as any).Components.classes;
(globalThis as any).Ci = (globalThis as any).Components.interfaces;
(globalThis as any).Cu = { unload: () => {} };

// Mock rootURI and addon
(globalThis as any).rootURI = "chrome://zoteroclaw/content/";
(globalThis as any).__env__ = "test";

// Mock Localization
(globalThis as any).Localization = class {
  constructor(
    public bundles: string[],
    public sync: boolean,
  ) {}
  formatMessagesSync(
    msgs: Array<{ id: string; args?: Record<string, unknown> }>,
  ) {
    return msgs.map((m) => ({
      value: m.id,
      attributes: [],
    }));
  }
};

// Mock ztoolkit
(globalThis as any).ztoolkit = {
  log: (...args: any[]) => console.log("[ztoolkit]", ...args),
  unregisterAll: () => {},
  ProgressWindow: class {
    constructor(public name: string, public options?: any) {}
    createLine(opts: any) {
      return this;
    }
    show() {
      return this;
    }
    changeLine(opts: any) {
      return this;
    }
    startCloseTimer(ms: number) {}
  },
  Keyboard: {
    register: (fn: any) => {},
  },
  Menu: {
    register: (menu: string, item: any, position?: any, element?: any) => {},
  },
  Prompt: {
    register: (commands: any) => {},
  },
  UI: {
    createElement: (doc: any, tag: string, opts: any) => ({
      tagName: tag,
      ...opts,
    }),
  },
  Dialog: class {
    constructor(rows: number, cols: number) {}
    addCell(row: number, col: number, opts: any) {
      return this;
    }
    addButton(label: string, id: string, opts?: any) {
      return this;
    }
    setDialogData(data: any) {
      return this;
    }
    open(title: string) {}
  },
  VirtualizedTable: class {
    constructor(window: Window) {}
    setContainerId(id: string) {
      return this;
    }
    setProp(key: string, value: any) {
      return this;
    }
    render(row: number, callback?: () => void) {
      if (callback) callback();
      return this;
    }
  },
  Clipboard: class {
    addText(text: string, type: string) {
      return this;
    }
    copy() {}
  },
  FilePicker: class {
    constructor(title: string, mode: string, filters?: any, defaultName?: string) {}
    async open() {
      return "";
    }
  },
  getGlobal: (name: string) => {
    if (name === "Zotero") return (globalThis as any).Zotero;
    if (name === "alert") return console.log;
    return {};
  },
};

// Mock addon
(globalThis as any).addon = {
  data: {
    alive: true,
    config: {
      addonName: "Zotero Claw",
      addonID: "zoteroclaw@claw.dev",
      addonRef: "zoteroclaw",
      addonInstance: "ZoteroClaw",
      prefsPrefix: "extensions.zotero.zoteroclaw",
    },
    env: "test" as const,
    initialized: false,
    ztoolkit: (globalThis as any).ztoolkit,
  },
  hooks: {},
  api: {},
};

// Mock Zotero global instance
(Zotero as any).ZoteroClaw = (globalThis as any).addon;
