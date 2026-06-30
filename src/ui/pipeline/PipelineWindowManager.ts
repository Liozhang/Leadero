/**
 * PipelineWindowManager - Singleton manager for the Methods standalone window
 *
 * Follows the BrainWindowManager pattern exactly.
 *
 * @module ui/pipeline/PipelineWindowManager
 */

import { PipelineWindowBridge } from './PipelineWindowBridge';

class PipelineWindowManagerClass {
  private pipelineWin: Window | null = null;
  private bridge: PipelineWindowBridge | null = null;

  /**
   * Open the Methods window (or focus if already open)
   */
  async openPipeline(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.pipelineWin && !this.pipelineWin.closed) {
      if ((this.pipelineWin as any)._initFailed) {
        try { this.pipelineWin.close(); } catch (_e) { /* ignore */ }
        this.pipelineWin = null;
        this.bridge = null;
      } else {
        try {
          this.pipelineWin.focus();
          return;
        } catch (_e) {
          // focus failed — close stale window before reopening
          try { this.pipelineWin.close(); } catch (_ignored) { /* ignore */ }
          this.pipelineWin = null;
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
    this.bridge = new PipelineWindowBridge();

    // Open XUL window
    const pipelineWin = mainWindow.openDialog(
      'chrome://leadero/content/pipeline/pipelineWindow.xhtml',
      'leadero-pipeline-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!pipelineWin) return;

    this.pipelineWin = pipelineWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as ChatWindowManager).
    // openDialog() returns after XUL scripts execute and 'load' fires,
    // so we must set __pipelineBridge here — not inside a 'load' listener.
    this.bridge.initialize(pipelineWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge——Gecko openDialog 同名窗口
    // 机制会让 unload 事件在新窗口创建过程中同步触发,此时 destroy 会误杀刚创建的
    // 新 bridge。bridge.destroy 由 pipelineWindow.js 的 onUnload 处理(模块级 _bridge
    // 变量,不会跨窗口混淆)。
    //
    // 同时:只有当 unload 的窗口仍是当前管理的窗口时才清空状态.否则在 reopen 路径
    // (focus 失败或 _initFailed)中,旧窗口的 unload 会在新窗口创建过程中同步触发,
    // 此时 this.pipelineWin/this.bridge 已指向新窗口,清空会误杀新 bridge
    // → 下次 initialize() TypeError → 新窗口 __bridge 从未设置 → loading 卡死.
    pipelineWin.addEventListener(
      'unload',
      () => {
        if (this.pipelineWin === pipelineWin) {
          this.pipelineWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  /**
   * Close the Pipeline window if open
   */
  closePipeline(): void {
    if (this.pipelineWin && !this.pipelineWin.closed) {
      try {
        this.pipelineWin.close();
      } catch (_e) {
        // Ignore
      }
    }
    this.pipelineWin = null;
    this.bridge = null;
  }
}

export default new PipelineWindowManagerClass();
