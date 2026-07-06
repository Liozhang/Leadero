/**
 * CrossDomainWindowManager — Singleton manager for the Cross-Domain Discovery standalone window.
 *
 * Follows the BrainWindowManager pattern.
 *
 * @module ui/cross-domain/CrossDomainWindowManager
 */

import { CrossDomainWindowBridge } from './CrossDomainWindowBridge';

class CrossDomainWindowManager {
  private crossDomainWin: Window | null = null;
  private bridge: CrossDomainWindowBridge | null = null;

  /**
   * Open the Cross-Domain Discovery window (or focus if already open)
   */
  async openCrossDomain(): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.crossDomainWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper,
    // .closed/._initFailed 访问异常或失真 → focus 保护误判跳过 → 重复 openDialog。
    // 也不走 _initFailed 的 close+reopen:close 失败 + openDialog = 多窗口(本 bug 根因)。
    const existing = wm.getMostRecentWindow('leadero:cross-domain');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] cross-domain window focus error: " + _e);
      }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge
    this.bridge = new CrossDomainWindowBridge();

    // Open XUL window
    const crossDomainWin = mainWindow.openDialog(
      'chrome://leadero/content/cross-domain/crossDomainWindow.xhtml',
      `leadero-cross-domain-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!crossDomainWin) return;

    this.crossDomainWin = crossDomainWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as BrainWindowManager).
    // openDialog() returns after XUL scripts execute and 'load' fires,
    // so we must set __crossDomainBridge here — not inside a 'load' listener.
    this.bridge.initialize(crossDomainWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge(详见 BrainWindowManager 注释)。
    // bridge.destroy 由 crossDomainWindow.js 的 onUnload 处理。
    crossDomainWin.addEventListener(
      'unload',
      () => {
        if (this.crossDomainWin === crossDomainWin) {
          this.crossDomainWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  /**
   * Close the Cross-Domain Discovery window if open
   */
  closeCrossDomain(): void {
    if (this.crossDomainWin && !(this.crossDomainWin as any).closed) {
      try {
        this.crossDomainWin.close();
      } catch { /* Ignore */ }
    }
    this.crossDomainWin = null;
    this.bridge = null;
  }
}

export default new CrossDomainWindowManager();
