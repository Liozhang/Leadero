/**
 * Leadero i18n 集成测试
 *
 * 在真实 Zotero 内运行（通过 `npx zotero-plugin test`）。
 * 验证 i18n key 加载完整链路：FTL → Localization → cacheSnapshot → bridge。
 */

// chai 由 scaffold 自动加载（window.expect / window.assert / window.chai）
const expect = window.expect;
const assert = window.assert;
// debug 输出到 scaffold 控制台（reporter 内置）
const debug = window.debug;

// 工具：通过 nsIWindowMediator 找窗口
function getWindowByType(type) {
  return Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator)
    .getMostRecentWindow(type);
}

// 工具：等待条件成立
function waitFor(predicate, { timeout = 10000, interval = 200 } = {}) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const id = setInterval(() => {
      try {
        if (predicate()) { clearInterval(id); resolve(); return; }
      } catch (e) { /* keep waiting */ }
      if (Date.now() - start > timeout) {
        clearInterval(id);
        reject(new Error(`waitFor timeout after ${timeout}ms`));
      }
    }, interval);
  });
}

// 工具：把诊断信息塞进 chai.assert.fail，确保 message 可序列化传递到 reporter
function failWithDiag(message, diag) {
  // chai.assert.fail 的 message 是可枚举属性，能跨 JSON 传递
  assert(false, `${message} || DIAG: ${JSON.stringify(diag)}`);
}


describe('Leadero addon 全局状态', function () {
  this.timeout(30000);

  it('Zotero.Leadero 已加载', function () {
    expect(Zotero.Leadero, 'Zotero.Leadero 应存在').to.exist;
  });

  it('addon 已标记 initialized', function () {
    expect(Zotero.Leadero?.data?.initialized, 'data.initialized 应为 true').to.equal(true);
  });

  it('addon.data.locale.current 已初始化', function () {
    expect(Zotero.Leadero?.data?.locale?.current, 'locale.current 应存在').to.exist;
  });
});


describe('cacheSnapshot 完整性', function () {
  this.timeout(30000);

  it('cacheSnapshot 已预热', function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot;
    expect(s, 'cacheSnapshot 应存在（hooks.onStartup 应已预热）').to.exist;
  });

  it('cacheSnapshot 含 ≥2000 个 key', function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const keys = Object.keys(s);
    expect(keys.length, `实际 ${keys.length} 个 key，预期 ≥2000`).to.be.at.least(2000);
  });

  it('cacheSnapshot 含真实翻译（非 key 本身）', function () {
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const samples = ['brain-dash-title', 'common-loading', 'research-dash-title'];
    for (const key of samples) {
      expect(s[key], `${key} 应有翻译值`).to.be.a('string');
      expect(s[key], `${key} 不应等于 key 本身（裸露）`).to.not.equal(key);
      expect(s[key].length, `${key} 翻译值不应为空`).to.be.greaterThan(0);
    }
  });
});


describe('Localization 实例直接调用', function () {
  this.timeout(30000);

  it('formatMessagesSync 能解析单个 key', function () {
    const l10n = Zotero.Leadero?.data?.locale?.current;
    const msgs = l10n.formatMessagesSync([{ id: 'leadero-brain-dash-title' }]);
    expect(msgs[0]?.value, '应返回 brain-dash-title 的翻译').to.be.a('string');
    expect(msgs[0]?.value).to.not.equal('leadero-brain-dash-title');
  });

  it('formatMessagesSync 批量解析 2290 个 key 性能 < 2s', function () {
    const l10n = Zotero.Leadero?.data?.locale?.current;
    const s = Zotero.Leadero?.data?.locale?.cacheSnapshot || {};
    const keys = Object.keys(s);
    const ids = keys.map(k => ({ id: `leadero-${k}` }));
    const start = Date.now();
    const msgs = l10n.formatMessagesSync(ids);
    const elapsed = Date.now() - start;
    debug(`formatMessagesSync ${ids.length} keys elapsed: ${elapsed}ms`);
    expect(msgs.length, `应返回 ${ids.length} 个结果`).to.equal(ids.length);
    expect(elapsed, `批量解析应 < 2000ms，实际 ${elapsed}ms`).to.be.below(2000);
  });
});


describe('nsIWindowMediator 跟踪 leadero 窗口', function () {
  this.timeout(60000);

  it('打开 brain 窗口后 nsIWindowMediator 能找到它', async function () {
    await Zotero.Leadero.hooks.onShortcuts('openBrainDashboard');
    try {
      await waitFor(() => !!getWindowByType('leadero:brain'), { timeout: 15000 });
    } catch (e) {
      const wins = [];
      const e2 = Services.wm.getEnumerator(null);
      while (e2.hasMoreElements()) {
        const w = e2.getNext();
        wins.push({
          type: w.document.documentElement.getAttribute('windowtype'),
          title: (w.document.title || '').slice(0, 60),
        });
      }
      failWithDiag('leadero:brain 窗口未在 nsIWindowMediator 注册', { allWindows: wins });
    }

    const brainWin = getWindowByType('leadero:brain');
    expect(brainWin, 'brain 窗口应存在').to.exist;
  });

  it('brain 窗口应包含 __brainBridge 注入（且 destroyed=false）', function () {
    const brainWin = getWindowByType('leadero:brain');
    if (!brainWin) this.skip();

    expect(brainWin.__brainBridge, '__brainBridge 应被 BrainWindowManager 注入').to.exist;
    expect(brainWin.__brainBridge.handleIframeMessage, 'handleIframeMessage 应是函数').to.be.a('function');
    // 第一次 openBrain 创建的 bridge 应该 destroyed=false
    debug(`[first openBrain] bridge.destroyed = ${brainWin.__brainBridge.destroyed}, ` +
          `iframeWindowSet = ${!!brainWin.__brainBridge.iframeWindow}`);
    expect(brainWin.__brainBridge.destroyed, '第一次 openBrain 创建的 bridge 不应 destroyed').to.equal(false);
  });
});


describe('bridge 链路端到端', function () {
  this.timeout(30000);

  it('SpiderMonkey 类字段初始化验证', function () {
    // 验证 Zotero SpiderMonkey 是否支持 ES2022 类字段
    class MockBase {
      destroyed = false;
      iframeWindow = null;
      progressThrottleTimer = null;
    }
    class MockChild extends MockBase {
      constructor() { super(); }
    }
    const inst = new MockChild();
    const diag = {
      destroyed: inst.destroyed,
      iframeWindow: inst.iframeWindow,
      progressThrottleTimer: inst.progressThrottleTimer,
      ownKeys: Object.keys(inst),
    };
    debug('MockChild 字段初始化: ' + JSON.stringify(diag));
    expect(inst.destroyed, 'MockChild.destroyed 应为 false（类字段应正确初始化）').to.equal(false);
  });

  it('new BrainWindowBridge() 实例化字段验证', function () {
    // 通过 brainWin.__brainBridge.constructor 拿到 BrainWindowBridge 类
    const brainWin = getWindowByType('leadero:brain');
    const existingBridge = brainWin?.__brainBridge;
    if (!existingBridge) this.skip();

    const BridgeClass = existingBridge.constructor;
    const newInstance = new BridgeClass();

    const diag = {
      className: BridgeClass.name,
      newDestroyed: newInstance.destroyed,
      newIframeWindow: newInstance.iframeWindow,
      newKeys: Object.keys(newInstance),
      protoChainDestroyed: Object.getPrototypeOf(newInstance)?.destroyed,
      baseProtoDestroyed: Object.getPrototypeOf(Object.getPrototypeOf(newInstance))?.destroyed,
    };
    debug('new BrainWindowBridge() diag: ' + JSON.stringify(diag));

    expect(newInstance.destroyed, '新实例 destroyed 应为 false').to.equal(false);
  });

  it('调用 initialize(brainWin) 是否触发 destroyed=true', function () {
    const brainWin = getWindowByType('leadero:brain');
    const existingBridge = brainWin?.__brainBridge;
    if (!existingBridge) this.skip();

    const BridgeClass = existingBridge.constructor;
    const freshBridge = new BridgeClass();

    const before = {
      freshDestroyed: freshBridge.destroyed,
      freshIframeWindow: !!freshBridge.iframeWindow,
    };

    // 模拟 BrainWindowManager.openBrain 内的 initialize 调用
    freshBridge.initialize(brainWin);

    const after = {
      freshDestroyedAfterInit: freshBridge.destroyed,
      freshIframeWindowAfterInit: !!freshBridge.iframeWindow,
      brainWinBridgeIsFresh: brainWin.__brainBridge === freshBridge,
      brainWinBridgeDestroyed: brainWin.__brainBridge?.destroyed,
    };
    debug('initialize 调用前后: ' + JSON.stringify({ before, after }, null, 2));

    if (freshBridge.destroyed === true) {
      failWithDiag('initialize(brainWin) 触发 destroyed=true（说明 initialize 有 bug）', { before, after });
    }
  });

  it('手动赋值 brainWin.__brainBridge 是否触发 destroyed', function () {
    const brainWin = getWindowByType('leadero:brain');
    const existingBridge = brainWin?.__brainBridge;
    if (!existingBridge) this.skip();

    const BridgeClass = existingBridge.constructor;
    const freshBridge = new BridgeClass();

    const before = {
      freshDestroyed: freshBridge.destroyed,
      freshIframeWindow: !!freshBridge.iframeWindow,
    };

    // 模拟 BrainWindowBridge.initialize() 内的赋值
    brainWin.__brainBridge = freshBridge;

    const after = {
      brainWinBridgeDestroyed: brainWin.__brainBridge?.destroyed,
      brainWinBridgeIsFresh: brainWin.__brainBridge === freshBridge,
      freshDestroyedAfterAssign: freshBridge.destroyed,
      freshIframeWindowAfterAssign: !!freshBridge.iframeWindow,
    };
    debug('赋值前后: ' + JSON.stringify({ before, after }, null, 2));

    // 关键判断：赋值是否让 destroyed 变 true
    if (freshBridge.destroyed === true) {
      failWithDiag('赋值 brainWin.__brainBridge 触发 destroyed=true（说明 brainWin 有 setter bug）', { before, after });
    }
  });

  it('检查 brainWin.__brainBridge 的 destroyed 字段来源', function () {
    const brainWin = getWindowByType('leadero:brain');
    const bridge = brainWin?.__brainBridge;
    if (!bridge) this.skip();

    // 逐层检查 destroyed 是 own 还是 prototype
    let level = bridge;
    const chain = [];
    let depth = 0;
    while (level && depth < 5) {
      const ownDesc = Object.getOwnPropertyDescriptor(level, 'destroyed');
      chain.push({
        depth,
        ctorName: level.constructor?.name,
        hasOwnDestroyed: !!ownDesc,
        ownValue: ownDesc?.value,
        destroyedOnThis: level.destroyed,
      });
      level = Object.getPrototypeOf(level);
      depth++;
    }

    const diag = {
      bridgeDestroyed: bridge.destroyed,
      bridgeIframeWindow: !!bridge.iframeWindow,
      chain,
    };
    debug('destroyed 来源: ' + JSON.stringify(diag, null, 2));

    // 不在这里 expect，仅诊断
    expect(bridge, 'bridge 应存在').to.exist;
  });

  it('跟踪 bridge.destroyed 在 openBrain 后随时间变化', async function () {
    // 关闭已有，等足够长时间确保 unload 触发
    const existing = getWindowByType('leadero:brain');
    if (existing) {
      try {
        existing.close();
        // 等 5 秒，确保 unload handler 跑完
        await new Promise(r => setTimeout(r, 5000));
      } catch (e) { /* ignore */ }
      // 二次检查：再次查找 brain 窗口
      const stillExisting = getWindowByType('leadero:brain');
      debug(`after close+5s: still found in nsIWindowMediator = ${!!stillExisting}`);
    }

    // 触发 openBrain
    await Zotero.Leadero.hooks.onShortcuts('openBrainDashboard');

    // 立即尝试拿 brainWin（不等 waitFor）
    await new Promise(r => setTimeout(r, 10));
    const earlyWin = getWindowByType('leadero:brain');
    debug(`t+10ms: winExists=${!!earlyWin}, readyState=${earlyWin?.document?.readyState}, ` +
          `bridgeDestroyed=${earlyWin?.__brainBridge?.destroyed}, ` +
          `iframeWindowSet=${!!earlyWin?.__brainBridge?.iframeWindow}`);

    // 注册 unload 监听
    let unloadCount = 0;
    if (earlyWin) {
      earlyWin.addEventListener('unload', () => {
        unloadCount++;
        debug(`unload 触发! count=${unloadCount}`);
      });
    }

    // 在多个时间点检查
    const checkpoints = [100, 300, 1000, 3000];
    for (const delay of checkpoints) {
      await new Promise(r => setTimeout(r, delay === 100 ? 90 : delay === 300 ? 200 : delay === 1000 ? 700 : 2000));
      const bw = getWindowByType('leadero:brain');
      const br = bw?.__brainBridge;
      debug(`t+${delay}ms: winExists=${!!bw}, destroyed=${br?.destroyed}, ` +
            `iframeWindowSet=${!!br?.iframeWindow}, unloadCount=${unloadCount}, ` +
            `readyState=${bw?.document?.readyState}`);
    }

    const finalBrainWin = getWindowByType('leadero:brain');
    const finalBridge = finalBrainWin?.__brainBridge;
    expect(finalBridge, '最终应存在 bridge').to.exist;
    expect(finalBridge.destroyed, '最终 bridge.destroyed 应为 false').to.equal(false);
  });

  it('fresh brain 窗口的 bridge 不应 destroyed', function () {
    const brainWin = getWindowByType('leadero:brain');
    const bridge = brainWin?.__brainBridge;
    if (!bridge) this.skip();

    const diag = {
      bridgeToString: Object.prototype.toString.call(bridge),
      bridgeConstructorName: bridge?.constructor?.name,
      bridgeKeys: Object.keys(bridge).slice(0, 20),
      destroyed: bridge?.destroyed,
      iframeWindowExists: !!bridge?.iframeWindow,
      hasHandleRequest: typeof bridge?.handleRequest,
      brainWinClosed: brainWin?.closed,
      brainWinToString: Object.prototype.toString.call(brainWin),
    };
    debug('fresh bridge diag: ' + JSON.stringify(diag));

    if (bridge.destroyed) {
      failWithDiag('fresh bridge.destroyed 必须为 false', diag);
    }
  });

  it('手动 new BrainWindowBridge 绕过 Manager 测试 locale.getAll', async function () {
    const brainWin = getWindowByType('leadero:brain');
    if (!brainWin?.__brainBridge) this.skip();

    // 用 BrainWindowBridge 类创建全新实例（绕过 BrainWindowManager 的重用逻辑）
    const BridgeClass = brainWin.__brainBridge.constructor;
    const freshBridge = new BridgeClass();
    expect(freshBridge.destroyed, 'fresh bridge.destroyed 应为 false').to.equal(false);

    const testId = 'manual-' + Date.now();
    const resp = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ __timeout: true }), 10000);
      function listener(e) {
        if (e.data?.type === 'leadero-res' && e.data.id === testId) {
          clearTimeout(timer);
          brainWin.removeEventListener('message', listener);
          resolve(e.data.payload);
        }
      }
      brainWin.addEventListener('message', listener);
      freshBridge.handleIframeMessage({
        type: 'leadero-req',
        id: testId,
        method: 'locale.getAll',
        payload: undefined,
      }, brainWin);
    });

    if (resp?.__timeout) {
      failWithDiag('手动 fresh bridge 也超时（说明问题不在 bridge.destroyed）', {
        freshDestroyed: freshBridge.destroyed,
      });
    }
    expect(resp?.success, '响应 success 应为 true').to.equal(true);
    expect(resp?.data, '响应 data 应存在').to.exist;
    expect(Object.keys(resp.data).length, 'data 应含 ≥2000 个 key').to.be.at.least(2000);
    expect(resp.data['brain-dash-title'], 'brain-dash-title 应是翻译').to.not.equal('brain-dash-title');
  });

  it('通过 bridge.handleIframeMessage 调用 locale.getAll 返回正确响应', async function () {
    const brainWin = getWindowByType('leadero:brain');
    if (!brainWin?.__brainBridge) this.skip();

    const bridge = brainWin.__brainBridge;
    const testId = 'spec-locale-' + Date.now();

    // 监听所有 message，用于诊断
    const allMessages = [];
    const diagListener = (e) => {
      allMessages.push({ type: e.data?.type, id: e.data?.id, method: e.data?.method });
    };
    brainWin.addEventListener('message', diagListener);

    let bridgeCallError = null;
    const resp = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ __timeout: true }), 10000);
      function listener(e) {
        if (e.data?.type === 'leadero-res' && e.data.id === testId) {
          clearTimeout(timer);
          brainWin.removeEventListener('message', listener);
          resolve(e.data.payload);
        }
      }
      brainWin.addEventListener('message', listener);
      try {
        debug(`calling handleIframeMessage, bridge.destroyed=${bridge.destroyed}`);
        bridge.handleIframeMessage({
          type: 'leadero-req',
          id: testId,
          method: 'locale.getAll',
          payload: undefined,
        }, brainWin);
        debug('handleIframeMessage returned, waiting for response...');
      } catch (err) {
        bridgeCallError = err;
        clearTimeout(timer);
        brainWin.removeEventListener('message', listener);
        resolve({ __error: true });
      }
    });

    brainWin.removeEventListener('message', diagListener);

    const diag = {
      bridgeDestroyed: bridge.destroyed,
      bridgeCallError: bridgeCallError ? String(bridgeCallError?.stack || bridgeCallError) : null,
      messagesCount: allMessages.length,
      firstMessages: allMessages.slice(0, 5),
      respType: typeof resp,
      respKeys: resp ? Object.keys(resp).slice(0, 10) : [],
      respTimeout: resp?.__timeout,
      respError: resp?.__error,
      respSuccess: resp?.success,
      respDataKeys: resp?.data ? Object.keys(resp.data).length : 0,
    };
    debug('locale.getAll diag: ' + JSON.stringify(diag));

    if (resp?.__timeout) {
      failWithDiag('bridge 10 秒内未响应 locale.getAll', diag);
    }
    if (resp?.__error) {
      failWithDiag('bridge.handleIframeMessage 抛错', diag);
    }
    expect(resp?.success, '响应 success 应为 true').to.equal(true);
    expect(resp?.data, '响应 data 应存在').to.exist;
    expect(Object.keys(resp.data).length, 'data 应含 ≥2000 个 key').to.be.at.least(2000);
    expect(resp.data['brain-dash-title'], 'brain-dash-title 应是翻译').to.not.equal('brain-dash-title');
  });

  it('bridge 链路 getString 不返回 key 本身（不裸露）', async function () {
    const brainWin = getWindowByType('leadero:brain');
    if (!brainWin?.__brainBridge) this.skip();

    const bridge = brainWin.__brainBridge;
    const testId = 'spec-getstring-' + Date.now();

    const resp = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ __timeout: true }), 5000);
      function listener(e) {
        if (e.data?.type === 'leadero-res' && e.data.id === testId) {
          clearTimeout(timer);
          brainWin.removeEventListener('message', listener);
          resolve(e.data.payload);
        }
      }
      brainWin.addEventListener('message', listener);
      bridge.handleIframeMessage({
        type: 'leadero-req',
        id: testId,
        method: 'locale.getString',
        payload: { key: 'brain-dash-title' },
      }, brainWin);
    });

    if (resp?.__timeout) {
      failWithDiag('getString 超时——bridge 未响应（与 locale.getAll 同样问题）', {
        respType: typeof resp,
        respSuccess: resp?.success,
        respData: resp?.data,
      });
    }
    expect(resp?.success, 'getString success 应为 true').to.equal(true);
    expect(resp?.data, 'getString 应返回翻译').to.be.a('string');
    expect(resp?.data, 'getString 不应返回 key 本身（裸露 bug）').to.not.equal('brain-dash-title');
  });
});
