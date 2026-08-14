/**
 * Leadero i18n 集成测试
 *
 * 在真实 Zotero 内运行（通过 `npx zotero-plugin test`）。
 * 验证 i18n key 加载完整链路：FTL → Localization → cacheSnapshot → bridge。
 */

// chai 由 scaffold 自动加载（window.expect / window.assert / window.chai）
const expect = window.expect;
// debug 输出到 scaffold 控制台（reporter 内置）
const debug = window.debug;

describe("Leadero addon 全局状态", function () {
  this.timeout(30000);

  it("Zotero.Leadero 已加载", function () {
    expect(Zotero.Leadero, "Zotero.Leadero 应存在").to.exist;
  });

  it("addon 已标记 initialized", function () {
    expect(
      Zotero.Leadero?.data?.initialized,
      "data.initialized 应为 true",
    ).to.equal(true);
  });

  it("addon.data.locale.current 已初始化", function () {
    expect(Zotero.Leadero?.data?.locale?.current, "locale.current 应存在").to
      .exist;
  });
});

describe("cacheSnapshot 完整性", function () {
  this.timeout(30000);

  // cacheSnapshot 自懒加载改造后不再由 onStartup 预热（hooks.ts：eager preload
  // 移到首次子窗口使用）。spec 主动触发一次解析以验证「懒构建 + 写回」链路，
  // 然后断言写回结果——这正是生产环境首个 dashboard 打开时走的路径。
  before(async function () {
    const { resolveAllLocaleKeys } = await import(
      "../src/bridge/localeBatch.js"
    );
    resolveAllLocaleKeys();
  });

  it("cacheSnapshot 已预热", function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot;
    expect(s, "cacheSnapshot 应存在（懒构建 resolveAllLocaleKeys 应已写回）").to.exist;
  });

  it("cacheSnapshot 含 ≥2000 个 key", function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const keys = Object.keys(s);
    expect(
      keys.length,
      `实际 ${keys.length} 个 key，预期 ≥2000`,
    ).to.be.at.least(2000);
  });

  it("cacheSnapshot 含真实翻译（非 key 本身）", function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const samples = [
      "brain-dash-title",
      "common-loading",
      "research-dash-title",
    ];
    for (const key of samples) {
      expect(s[key], `${key} 应有翻译值`).to.be.a("string");
      expect(s[key], `${key} 不应等于 key 本身（裸露）`).to.not.equal(key);
      expect(s[key].length, `${key} 翻译值不应为空`).to.be.greaterThan(0);
    }
  });
});

describe("Localization 实例直接调用", function () {
  this.timeout(30000);

  it("formatMessagesSync 能解析单个 key", function () {
    const l10n = Zotero.Leadero?.data?.locale?.current;
    const msgs = l10n.formatMessagesSync([{ id: "leadero-brain-dash-title" }]);
    expect(msgs[0]?.value, "应返回 brain-dash-title 的翻译").to.be.a("string");
    expect(msgs[0]?.value).to.not.equal("leadero-brain-dash-title");
  });

  it("formatMessagesSync 批量解析 2290 个 key 性能 < 2s", function () {
    const l10n = Zotero.Leadero?.data?.locale?.current;
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const keys = Object.keys(s);
    const ids = keys.map((k) => ({ id: `leadero-${k}` }));
    const start = Date.now();
    const msgs = l10n.formatMessagesSync(ids);
    const elapsed = Date.now() - start;
    debug(`formatMessagesSync ${ids.length} keys elapsed: ${elapsed}ms`);
    expect(msgs.length, `应返回 ${ids.length} 个结果`).to.equal(ids.length);
    expect(elapsed, `批量解析应 < 2000ms，实际 ${elapsed}ms`).to.be.below(2000);
  });
});

describe("SpiderMonkey 类字段初始化验证", function () {
  this.timeout(30000);

  it("SpiderMonkey 类字段初始化验证", function () {
    // 验证 Zotero SpiderMonkey 是否支持 ES2022 类字段
    class MockBase {
      destroyed = false;
      iframeWindow = null;
      progressThrottleTimer = null;
    }
    class MockChild extends MockBase {
      constructor() {
        super();
      }
    }
    const inst = new MockChild();
    const diag = {
      destroyed: inst.destroyed,
      iframeWindow: inst.iframeWindow,
      progressThrottleTimer: inst.progressThrottleTimer,
      ownKeys: Object.keys(inst),
    };
    debug("MockChild 字段初始化: " + JSON.stringify(diag));
    expect(
      inst.destroyed,
      "MockChild.destroyed 应为 false（类字段应正确初始化）",
    ).to.equal(false);
  });
});
