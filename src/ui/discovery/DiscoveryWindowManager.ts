/**
 * DiscoveryWindowManager — Singleton manager for the Domain Discovery window.
 *
 * Follows BrainWindowManager pattern.
 *
 * @module ui/discovery/DiscoveryWindowManager
 */

import { DiscoveryWindowBridge } from './DiscoveryWindowBridge';

class DiscoveryWindowManager {
  private discoveryWin: Window | null = null;
  private bridge: DiscoveryWindowBridge | null = null;

  async openDiscovery(): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.discoveryWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper,
    // .closed/._initFailed 访问异常或失真 → focus 保护误判跳过 → 重复 openDialog。
    // 也不走 _initFailed 的 close+reopen:close 失败 + openDialog = 多窗口(本 bug 根因)。
    const existing = wm.getMostRecentWindow('leadero:discovery');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] discovery window focus error: " + _e);
      }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge
    this.bridge = new DiscoveryWindowBridge();

    // Open XUL window
    const discoveryWin = mainWindow.openDialog(
      'chrome://leadero/content/discovery/discoveryWindow.xhtml',
      `leadero-discovery-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!discoveryWin) return;

    this.discoveryWin = discoveryWin;

    // Initialize bridge synchronously (same pattern as BrainWindowManager)
    this.bridge.initialize(discoveryWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge(详见 BrainWindowManager 注释)。
    // bridge.destroy 由 discoveryWindow.js 的 onUnload 处理。
    //
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
    discoveryWin.addEventListener(
      'unload',
      () => {
        if (this.discoveryWin === discoveryWin) {
          this.discoveryWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closeDiscovery(): void {
    if (this.discoveryWin && !(this.discoveryWin as any).closed) {
      try {
        this.discoveryWin.close();
      } catch {
        // Ignore
      }
    }
    this.discoveryWin = null;
    this.bridge = null;
  }
}

export default new DiscoveryWindowManager();