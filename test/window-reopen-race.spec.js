/**
 * Leadero 窗口重复打开 regression 测试
 *
 * 原本覆盖 7 个独立 WindowManager 的 unload race + Chat focus 保护。
 * 独立页面清理后（standalone-page-cleanup），7 个 WindowManager 已删除，
 * 仅保留 Chat 的 focus+return 保护测试。
 */

// chai 由 scaffold 自动加载
const expect = window.expect;
const debug = window.debug;

// nsIWindowMediator 工具
function getWindowByType(type) {
  return Components.classes["@mozilla.org/appshell/window-mediator;1"]
    .getService(Components.interfaces.nsIWindowMediator)
    .getMostRecentWindow(type);
}

function countWindowsByType(type) {
  const enumerator = Components.classes[
    "@mozilla.org/appshell/window-mediator;1"
  ]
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
        if (predicate()) {
          clearInterval(id);
          resolve();
          return;
        }
      } catch {
        /* keep waiting */
      }
      if (Date.now() - start > timeout) {
        clearInterval(id);
        reject(new Error(`waitFor timeout after ${timeout}ms`));
      }
    }, interval);
  });
}

async function closeAllWindowsOfType(type) {
  const existing = getWindowByType(type);
  if (existing) {
    try {
      existing.close();
    } catch {
      /* ignore */
    }
    try {
      await waitFor(() => !getWindowByType(type), { timeout: 5000 });
    } catch {
      /* best-effort */
    }
  }
}

describe("Chat 重复打开 — focus+return 保护", function () {
  this.timeout(60000);

  beforeEach(async function () {
    await closeAllWindowsOfType("leadero:chat");
  });

  it("Chat 第一次打开后,第二次 openChat 应 focus 而非创建新窗口", async function () {
    // 第一次打开
    await Zotero.Leadero.hooks.onShortcuts("openChat");
    await waitFor(() => !!getWindowByType("leadero:chat"), { timeout: 15000 });

    const countAfterFirst = countWindowsByType("leadero:chat");
    expect(countAfterFirst, "第一次后应只有 1 个 chat 窗口").to.equal(1);

    const firstChatWin = getWindowByType("leadero:chat");
    const firstBridge = firstChatWin?.__chatBridge;

    // 第二次打开（修复前会触发 Gecko 同名窗口 race）
    await Zotero.Leadero.hooks.onShortcuts("openChat");
    await new Promise((r) => setTimeout(r, 1500)); // 给 focus + 任何 race 时间显现

    const countAfterSecond = countWindowsByType("leadero:chat");
    const secondChatWin = getWindowByType("leadero:chat");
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

    expect(countAfterSecond, "第二次 openChat 不应创建新窗口").to.equal(1);
    expect(secondBridge, "Chat bridge 应存在").to.exist;
  });

  it("Chat 窗口 close 后,再次 openChat 应能创建新窗口", async function () {
    // 第一次打开
    await Zotero.Leadero.hooks.onShortcuts("openChat");
    await waitFor(() => !!getWindowByType("leadero:chat"), { timeout: 15000 });
    expect(countWindowsByType("leadero:chat"), "第一次后 1 个窗口").to.equal(1);

    // 关闭
    const chatWin = getWindowByType("leadero:chat");
    chatWin.close();
    await waitFor(() => !getWindowByType("leadero:chat"), { timeout: 5000 });

    // 再次打开（应创建新窗口，不应因 focus+return 而失效）
    await Zotero.Leadero.hooks.onShortcuts("openChat");
    await waitFor(() => !!getWindowByType("leadero:chat"), { timeout: 15000 });

    const countAfterReopen = countWindowsByType("leadero:chat");
    const reopenedBridge = getWindowByType("leadero:chat")?.__chatBridge;

    const diag = {
      countAfterReopen,
      reopenedBridgeExists: !!reopenedBridge,
    };
    debug(`[Chat close+reopen] ${JSON.stringify(diag)}`);

    expect(countAfterReopen, "close 后 reopen 应有 1 个窗口").to.equal(1);
    expect(reopenedBridge, "reopen 后 bridge 应存在").to.exist;
  });
});
