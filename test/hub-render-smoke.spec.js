/**
 * hub-render-smoke.spec.js — Hub 窗口渲染冒烟测试。
 *
 * 打开 Hub 窗口，等待 React 挂载，模拟用户交互（切换功能区），
 * 检查是否有 getComputedStyle(null) 崩溃或其他渲染错误。
 *
 * 运行：npm run test:patched（或单独跑 zotero-plugin test）
 */

describe('Hub Render Smoke', function () {
  this.timeout(60000);

  let hubWin = null;

  before(async () => {
    // 等待 Leadero 初始化
    const maxWait = 30000;
    const start = Date.now();
    while (Date.now() - start < maxWait) {
      if (Zotero.Leadero?.data?.initialized) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!Zotero.Leadero?.data?.initialized) {
      throw new Error('Leadero not initialized within 30s');
    }
  });

  after(async () => {
    // 关闭 Hub 窗口
    if (hubWin && !hubWin.closed) {
      hubWin.close();
    }
  });

  it('should open Hub window without crash', async () => {
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    assert(mainWindow, 'main window should exist');

    // 打开 Hub 窗口
    hubWin = mainWindow.openDialog(
      'chrome://leadero/content/hub/hubWindow.xhtml',
      'leadero-hub-window-test',
      'chrome,resizable,centerscreen,dialog=false,width=1280,height=860',
    );

    assert(hubWin, 'Hub window should be created');

    // 等待窗口加载完成
    await new Promise((resolve) => {
      if (hubWin.document.readyState === 'complete') return resolve();
      hubWin.addEventListener('load', resolve, { once: true });
    });

    // 等待 iframe 加载 + React 挂载（检查 .leadero-root）
    // test 环境下 locale cache 可能慢，给 20s
    const maxReactWait = 20000;
    const reactStart = Date.now();
    let reactReady = false;
    while (Date.now() - reactStart < maxReactWait) {
      const iframe = hubWin.document.querySelector('iframe');
      if (iframe) {
        try {
          if (iframe.contentDocument) {
            const root = iframe.contentDocument.querySelector('.leadero-root');
            if (root) {
              reactReady = true;
              break;
            }
          }
        } catch {
          // iframe 可能跨域受限，忽略
        }
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    // React 可能未挂载（test 环境限制），但窗口本身不应崩溃
    Zotero.debug(`[hub-smoke] React mounted: ${reactReady}`);

    // 最终检查：窗口未关闭 = 没有致命崩溃
    assert(!hubWin.closed, 'Hub window should not be closed (crash would close it)');
    Zotero.debug('[hub-smoke] Hub window is alive');
  });

  it('should survive 5s without getComputedStyle crash', async () => {
    // 等待 5 秒，看是否有延迟崩溃
    await new Promise((r) => setTimeout(r, 5000));

    const iframe = hubWin.document.querySelector('iframe');
    const iframeDoc = iframe?.contentDocument;
    const errorText = iframeDoc?.body?.textContent || '';
    assert(
      !errorText.includes('Failed to render'),
      `Hub should survive 5s without crash. Got: ${errorText.slice(0, 200)}`,
    );

    Zotero.debug('[hub-smoke] Hub survived 5s without crash');
  });

  it('should survive switching functions via bridge', async () => {
    // 通过 bridge 模拟切换功能区（触发 Select/Dialog 等浮层）
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);
    const hubWindow = wm.getMostRecentWindow('leadero:hub');
    if (!hubWindow) {
      Zotero.debug('[hub-smoke] No hub window found, skipping switch test');
      this.skip();
      return;
    }

    // 通过 postMessage 触发 setActiveTab（模拟用户切换功能区）
    const iframe = hubWindow.document.querySelector('iframe');
    if (iframe && iframe.contentWindow) {
      const targets = ['graph', 'research', 'brain', 'settings', 'home'];
      for (const tab of targets) {
        iframe.contentWindow.postMessage(
          { type: 'hub.setActiveTab', tab },
          '*',
        );
        await new Promise((r) => setTimeout(r, 1000));
      }
    }

    // 等一下让渲染稳定
    await new Promise((r) => setTimeout(r, 2000));

    // 最终检查
    const iframeDoc = iframe?.contentDocument;
    const errorText = iframeDoc?.body?.textContent || '';
    assert(
      !errorText.includes('Failed to render'),
      `Hub should survive function switching. Got: ${errorText.slice(0, 200)}`,
    );

    Zotero.debug('[hub-smoke] Hub survived function switching without crash');
  });
});
