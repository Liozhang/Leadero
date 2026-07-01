/**
 * Leadero 窗口重复打开 race regression 测试
 *
 * 验证 Gecko openDialog 同名窗口机制下的 unload race 修复：
 * 1. 7 个 WindowManager（Brain/Research/Discovery/Usage/Pipeline/Tracking/Semantic）
 *    的 unload handler 加 target 检查,避免 stale handler 误清新 bridge
 * 2. Chat 的 openChat 加 focus+return 保护,避免重复创建窗口
 *
 * 核心触发场景(_initFailed + reopen,修复前会卡 loading):
 * Manager 在同一同步链中 close() 旧窗口后立即 openDialog() → Gecko 同名窗口机制
 * 同步分发旧窗口 unload → unload handler 误清 Manager.bridge → initialize() TypeError
 * → 新窗口 __bridge 从未设置 → loading 卡死.
 *
 * 注:close+reopen 路径(用户手动关再开)中间有异步等待,旧 unload 已正常清空,
 * 不触发 race,故不作为 regression 测试(会给出虚假安全感).
 */

// chai 由 scaffold 自动加载
const expect = window.expect;
const assert = window.assert;
const debug = window.debug;

// 7 个 WindowManager 的配置（Chat 单独测，因为架构不同）
const WINDOW_TYPES = [
  {
    name: 'Brain',
    shortcut: 'openBrainDashboard',
    windowType: 'leadero:brain',
    bridgeKey: '__brainBridge',
  },
  {
    name: 'Research',
    shortcut: 'openResearchDashboard',
    windowType: 'leadero:research',
    bridgeKey: '__researchBridge',
  },
  {
    name: 'Discovery',
    shortcut: 'openDiscoveryDashboard',
    windowType: 'leadero:discovery',
    bridgeKey: '__discoveryBridge',
  },
  {
    name: 'Usage',
    shortcut: 'openTokenUsage',
    windowType: 'leadero:usage',
    bridgeKey: '__usageBridge',
  },
  {
    name: 'Pipeline',
    shortcut: 'openPipelineManager',
    windowType: 'leadero:pipeline',
    bridgeKey: '__pipelineBridge',
  },
  {
    name: 'Tracking',
    shortcut: 'openTrackingDashboard',
    windowType: 'leadero:tracking',
    bridgeKey: '__trackingBridge',
  },
  {
    name: 'Semantic',
    shortcut: 'semanticSearch',
    windowType: 'leadero:semantic',
    bridgeKey: '__semanticBridge',
  },
];

// nsIWindowMediator 工具
function getWindowByType(type) {
  return Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator)
    .getMostRecentWindow(type);
}

function countWindowsByType(type) {
  const enumerator = Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator)
    .getEnumerator(type);
  let count = 0;
  while (enumerator.hasMoreElements()) {
    count++;
    enumerator.getNext();
  }
  return count;
}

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

function failWithDiag(message, diag) {
  assert(false, `${message} || DIAG: ${JSON.stringify(diag)}`);
}

async function closeAllWindowsOfType(type) {
  const existing = getWindowByType(type);
  if (existing) {
    try { existing.close(); } catch (e) { /* ignore */ }
    try {
      await waitFor(() => !getWindowByType(type), { timeout: 5000 });
    } catch (e) { /* best-effort */ }
  }
}


describe('WindowManager unload race — _initFailed + reopen', function () {
  this.timeout(60000);

  // _initFailed 路径是 race 的真正触发点:Manager 在同一同步链中 close() 旧窗口后
  // 立即 openDialog(),Gecko 同名窗口机制同步分发旧窗口 unload → unload handler
  // 误清 Manager.bridge (实例字段) → 下次 initialize() TypeError → loading 卡死.
  // close+reopen 路径(用户手动关再开)中间有异步等待,unload 已正常清空,不触发 race.
  WINDOW_TYPES.forEach(({ name, shortcut, windowType, bridgeKey }) => {
    it(`${name}: _initFailed 后重新打开,新窗口 bridge 应存在`, async function () {
      await closeAllWindowsOfType(windowType);

      // 第一次打开
      await Zotero.Leadero.hooks.onShortcuts(shortcut);
      await waitFor(() => !!getWindowByType(windowType), { timeout: 15000 });

      const firstWin = getWindowByType(windowType);
      const firstBridge = firstWin[bridgeKey];
      expect(firstBridge, `${name} 第一次应注入 bridge`).to.exist;

      // 模拟 ab010fc4 引入的 _initFailed 路径（强制 Manager 走 close+reopen）
      firstWin._initFailed = true;

      // 再次触发 — 修复前 Gecko 复用同名窗口,reload 清除 window 属性,
      // 导致新窗口 __bridge 缺失 → loading 卡死. 唯一 name 修复后应创建新窗口.
      await Zotero.Leadero.hooks.onShortcuts(shortcut);
      await waitFor(() => !!getWindowByType(windowType), { timeout: 15000 });

      // 给 bridge.initialize 一点时间执行
      await new Promise(r => setTimeout(r, 500));

      const reopenedWin = getWindowByType(windowType);
      const reopenedBridge = reopenedWin?.[bridgeKey];

      const diag = {
        reopenedWinClosed: reopenedWin?.closed,
        reopenedBridgeExists: !!reopenedBridge,
        reopenedBridgeDestroyed: reopenedBridge?.destroyed,
        reopenedInitFailed: reopenedWin?._initFailed,
        firstWinEqualsReopened: firstWin === reopenedWin,
        firstWinClosed: firstWin.closed,
        firstBridgeDestroyed: firstBridge.destroyed,
      };
      debug(`[${name} _initFailed reopen] ${JSON.stringify(diag)}`);

      if (!reopenedBridge) {
        failWithDiag(`${name} _initFailed reopen 后 bridge 缺失（race 未修复）`, diag);
      }
      expect(reopenedBridge.destroyed, `${name} reopened bridge.destroyed 应为 false`).to.equal(false);
    });
  });
});


describe('Chat 重复打开 — focus+return 保护', function () {
  this.timeout(60000);

  beforeEach(async function () {
    await closeAllWindowsOfType('leadero:chat');
  });

  it('Chat 第一次打开后,第二次 openChat 应 focus 而非创建新窗口', async function () {
    // 第一次打开
    await Zotero.Leadero.hooks.onShortcuts('openChat');
    await waitFor(() => !!getWindowByType('leadero:chat'), { timeout: 15000 });

    const countAfterFirst = countWindowsByType('leadero:chat');
    expect(countAfterFirst, '第一次后应只有 1 个 chat 窗口').to.equal(1);

    const firstChatWin = getWindowByType('leadero:chat');
    const firstBridge = firstChatWin?.__chatBridge;

    // 第二次打开（修复前会触发 Gecko 同名窗口 race）
    await Zotero.Leadero.hooks.onShortcuts('openChat');
    await new Promise(r => setTimeout(r, 1500)); // 给 focus + 任何 race 时间显现

    const countAfterSecond = countWindowsByType('leadero:chat');
    const secondChatWin = getWindowByType('leadero:chat');
    const secondBridge = secondChatWin?.__chatBridge;

    const diag = {
      countAfterFirst,
      countAfterSecond,
      sameWindowRef: firstChatWin === secondChatWin,
      firstBridgeExists: !!firstBridge,
      secondBridgeExists: !!secondBridge,
      sameBridgeRef: firstBridge === secondBridge,
      secondWinClosed: secondChatWin?.closed,
    };
    debug(`[Chat reopen] ${JSON.stringify(diag)}`);

    expect(countAfterSecond, '第二次 openChat 不应创建新窗口').to.equal(1);
    expect(secondBridge, 'Chat bridge 应存在').to.exist;
  });

  it('Chat 窗口 close 后,再次 openChat 应能创建新窗口', async function () {
    // 第一次打开
    await Zotero.Leadero.hooks.onShortcuts('openChat');
    await waitFor(() => !!getWindowByType('leadero:chat'), { timeout: 15000 });
    expect(countWindowsByType('leadero:chat'), '第一次后 1 个窗口').to.equal(1);

    // 关闭
    const chatWin = getWindowByType('leadero:chat');
    chatWin.close();
    await waitFor(() => !getWindowByType('leadero:chat'), { timeout: 5000 });

    // 再次打开（应创建新窗口，不应因 focus+return 而失效）
    await Zotero.Leadero.hooks.onShortcuts('openChat');
    await waitFor(() => !!getWindowByType('leadero:chat'), { timeout: 15000 });

    const countAfterReopen = countWindowsByType('leadero:chat');
    const reopenedBridge = getWindowByType('leadero:chat')?.__chatBridge;

    const diag = {
      countAfterReopen,
      reopenedBridgeExists: !!reopenedBridge,
    };
    debug(`[Chat close+reopen] ${JSON.stringify(diag)}`);

    expect(countAfterReopen, 'close 后 reopen 应有 1 个窗口').to.equal(1);
    expect(reopenedBridge, 'reopen 后 bridge 应存在').to.exist;
  });
});

// 用户报告:多次点击 tools→leadero 的 dashboard 菜单(研究/发现/跟踪/语义/用量/方法)
// 会重复打开多个窗口,而 chat 只 focus。cron 因固定 name 走 Gecko 复用也不重开。
// 此测试覆盖 dashboard「正常打开 → 再次点击 → 应 focus 不重开」场景,
// 补齐 _initFailed 路径之外的 focus+return 保护验证。
// 强力清理:循环关闭某 type 的所有窗口(含异步未完成 close 的残留).
// closeAllWindowsOfType 只关 most recent,残留 ≥2 时清不干净.
async function forceCloseAllOfType(type) {
  let guard = 0;
  while (countWindowsByType(type) > 0 && guard++ < 12) {
    const w = getWindowByType(type);
    if (!w) break;
    try { w.close(); } catch (_e) { /* ignore */ }
    await new Promise(r => setTimeout(r, 400));
  }
  await new Promise(r => setTimeout(r, 500)); // 等 close 异步 finalize
}

describe('Dashboard focus+return — 第二次打开应 focus 不重开', function () {
  this.timeout(60000);

  WINDOW_TYPES.forEach(({ name, shortcut, windowType, bridgeKey }) => {
    it(`${name}: 窗口已打开时,第二次 shortcut 应 focus 同一窗口`, async function () {
      // 强力清理上轮 _initFailed 测试可能残留的窗口
      await forceCloseAllOfType(windowType);
      const preCleanCount = countWindowsByType(windowType);

      // 第一次打开
      await Zotero.Leadero.hooks.onShortcuts(shortcut);
      await waitFor(() => !!getWindowByType(windowType), { timeout: 15000 });
      await new Promise(r => setTimeout(r, 2500)); // 等 bridge 注入 + iframe ready

      const countAfterFirst = countWindowsByType(windowType);
      const firstWin = getWindowByType(windowType);
      const firstBridgeBefore = firstWin?.[bridgeKey];
      // _initFailed 是 researchWindow.js 的 var(挂 window),Manager 读 this.xxxWin._initFailed
      // 若为 true → Manager 进 _initFailed 路径(close+清状态+继续 openDialog)
      const firstInitFailedBefore = !!(firstWin && (firstWin as any)._initFailed);
      // 实验:显式重置 _initFailed。若重置后第二次不重开 → 根因是 _initFailed 误判
      if (firstWin) { (firstWin as any)._initFailed = false; }
      // 验证 focus() 是否抛异常(Manager 用 this.researchWin.focus(),此处用 firstWin 近似)
      let firstFocusError = null;
      try { firstWin && firstWin.focus(); } catch (e) { firstFocusError = (e && e.message) || String(e); }

      // 第二次打开 — 应命中 focus+return
      await Zotero.Leadero.hooks.onShortcuts(shortcut);
      await new Promise(r => setTimeout(r, 2500)); // 给 focus 或 openDialog 时间

      const countAfterSecond = countWindowsByType(windowType);
      const secondWin = getWindowByType(windowType);
      // firstWin unload 是否提前触发:bridge.destroy 在 onUnload 里调用,
      // destroyed=true 说明 unload 已分发(即使 closed 仍 false)
      const firstBridgeAfter = firstWin?.[bridgeKey];
      const diag = {
        name,
        preCleanCount,
        countAfterFirst,
        countAfterSecond,
        sameWindowRef: firstWin === secondWin,
        firstWinClosed: firstWin?.closed,
        firstBridgeExistsBefore: !!firstBridgeBefore,
        firstInitFailedBefore,
        firstBridgeDestroyedAfter: firstBridgeAfter?.destroyed,
        firstBridgeStillOnWin: !!firstWin?.[bridgeKey],
        firstFocusError,
        secondBridgeExists: !!secondWin?.[bridgeKey],
      };
      debug(`[focus+return diag] ${JSON.stringify(diag)}`);

      assert.equal(
        countAfterFirst,
        1,
        `${name} 第一次后应只有 1 个窗口(preClean=${preCleanCount})`
      );
      assert.equal(
        countAfterSecond,
        1,
        `${name} 第二次不应创建新窗口(实际 ${countAfterSecond})`
      );
      assert.equal(
        firstWin === secondWin,
        true,
        `${name} 应 focus 同一窗口引用,不应 close+reopen`
      );

      // cleanup
      await forceCloseAllOfType(windowType);
    });
  });
});
