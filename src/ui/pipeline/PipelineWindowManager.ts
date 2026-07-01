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
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.pipelineWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper,
    // .closed/._initFailed 访问异常或失真 → focus 保护误判跳过 → 重复 openDialog。
    // 也不走 _initFailed 的 close+reopen:close 失败 + openDialog = 多窗口(本 bug 根因)。
    const existing = wm.getMostRecentWindow('leadero:pipeline');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] pipeline window focus error: " + _e);
      }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge
    this.bridge = new PipelineWindowBridge();

    // Open XUL window
    const pipelineWin = mainWindow.openDialog(
      'chrome://leadero/content/pipeline/pipelineWindow.xhtml',
      `leadero-pipeline-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!pipelineWin) return;

    this.pipelineWin = pipelineWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as ChatWindowManager).
    // openDialog() returns after XUL scripts execute and 'load' fires,
    // so we must set __pipelineBridge here — not inside a 'load' listener.
    this.bridge.initialize(pipelineWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge——bridge.destroy 由
    // pipelineWindow.js 的 onUnload 处理(模块级 _bridge 变量,不会跨窗口混淆).
    //
    // target 检查(if this.pipelineWin === pipelineWin):reopen 路径中旧窗口 unload
    // 触发时,确保只有当 unload 的窗口仍是当前管理的窗口时才清空状态(防御性).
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
