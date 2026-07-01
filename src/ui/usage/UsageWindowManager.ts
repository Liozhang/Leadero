/**
 * UsageWindowManager — Singleton manager for the Token Usage window.
 *
 * Follows BrainWindowManager pattern: openDialog → XUL window → iframe → React.
 *
 * @module ui/usage/UsageWindowManager
 */

import { UsageWindowBridge } from './UsageWindowBridge';

class UsageWindowManager {
  private usageWin: Window | null = null;
  private bridge: UsageWindowBridge | null = null;

  async openUsage(options?: { tab?: string }): Promise<void> {
    const wm = Components.classes['@mozilla.org/appshell/window-mediator;1']
      .getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.usageWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper,
    // .closed/._initFailed 访问异常或失真 → focus 保护误判跳过 → 重复 openDialog。
    // 也不走 _initFailed 的 close+reopen:close 失败 + openDialog = 多窗口(本 bug 根因)。
    const existing = wm.getMostRecentWindow('leadero:usage');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] usage window focus error: " + _e);
      }
      return;
    }

    // Create bridge before opening window
    this.bridge = new UsageWindowBridge();

    const mainWindow = wm.getMostRecentWindow('navigator:browser');

    const usageWin = mainWindow.openDialog(
      'chrome://leadero/content/usage/usageWindow.xhtml',
      `leadero-usage-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1000,height=700',
    );

    if (usageWin) {
      this.usageWin = usageWin;
      this.bridge.initialize(usageWin);
      (usageWin as any).__usageBridge = this.bridge;
      if (options?.tab) {
        (usageWin as any).__initialTab = options.tab;
      }

      // Cleanup reference on window close; XUL onUnload handles bridge.destroy()
      // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
      // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
      usageWin.addEventListener('unload', () => {
        if (this.usageWin === usageWin) {
          this.usageWin = null;
          this.bridge = null;
        }
      }, { once: true });
    }
  }

  destroy(): void {
    if (this.usageWin && !(this.usageWin as any).closed) {
      try { this.usageWin.close(); } catch { /* ignore */ }
    }
    if (this.bridge) {
      this.bridge.destroy();
      this.bridge = null;
    }
    this.usageWin = null;
  }
}

export default new UsageWindowManager();
