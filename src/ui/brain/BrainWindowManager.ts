/**
 * BrainWindowManager - Singleton manager for the Academic Brain standalone window
 *
 * Follows the ChatWindowManager pattern but simplified for a single Brain window.
 *
 * @module ui/brain/BrainWindowManager
 */

import { BrainWindowBridge } from './BrainWindowBridge';

class BrainWindowManager {
  private brainWin: Window | null = null;
  private bridge: BrainWindowBridge | null = null;

  /**
   * Open the Brain Dashboard window (or focus if already open)
   */
  async openBrain(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.brainWin && !this.brainWin.closed) {
      if ((this.brainWin as any)._initFailed) {
        try { this.brainWin.close(); } catch (_e) { /* ignore */ }
        this.brainWin = null;
        this.bridge = null;
      } else {
        try {
          this.brainWin.focus();
          return;
        } catch (_e) {
          // focus failed — close stale window before reopening
          try { this.brainWin.close(); } catch (_ignored) { /* ignore */ }
          this.brainWin = null;
          this.bridge = null;
        }
      }
    }

    // Get main Zotero window
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge
    this.bridge = new BrainWindowBridge();

    // Open XUL window
    const brainWin = mainWindow.openDialog(
      'chrome://leadero/content/brain/brainWindow.xhtml',
      'leadero-brain-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!brainWin) return;

    this.brainWin = brainWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as ChatWindowManager).
    // openDialog() returns after XUL scripts execute and 'load' fires,
    // so we must set __brainBridge here — not inside a 'load' listener.
    this.bridge.initialize(brainWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge——Gecko openDialog 同名窗口
    // 机制会让 unload 事件在新窗口创建过程中同步触发,此时 destroy 会误杀刚创建的
    // 新 bridge。bridge.destroy 由 brainWindow.js 的 onUnload 处理(模块级 _bridge
    // 变量,不会跨窗口混淆)。
    //
    // 同时:只有当 unload 的窗口仍是当前管理的窗口时才清空状态.否则在 reopen 路径
    // (focus 失败或 _initFailed)中,旧窗口的 unload 会在新窗口创建过程中同步触发,
    // 此时 this.brainWin/this.bridge 已指向新窗口,清空会误杀新 bridge
    // → 下次 initialize() TypeError → 新窗口 __bridge 从未设置 → loading 卡死.
    brainWin.addEventListener(
      'unload',
      () => {
        if (this.brainWin === brainWin) {
          this.brainWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  /**
   * Close the Brain window if open
   */
  closeBrain(): void {
    if (this.brainWin && !this.brainWin.closed) {
      try {
        this.brainWin.close();
      } catch (_e) {
        // Ignore
      }
    }
    this.brainWin = null;
    this.bridge = null;
  }
}

export default new BrainWindowManager();
