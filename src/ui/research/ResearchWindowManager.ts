/**
 * ResearchWindowManager - Singleton manager for the Deep Research standalone window.
 *
 * Follows the BrainWindowManager pattern.
 *
 * @module ui/research/ResearchWindowManager
 */

import { ResearchWindowBridge } from './ResearchWindowBridge';

class ResearchWindowManager {
  private researchWin: Window | null = null;
  private bridge: ResearchWindowBridge | null = null;

  /**
   * Open the Deep Research window (or focus if already open)
   */
  async openResearch(): Promise<void> {
    // If window already exists, focus it — unless previous init failed
    if (this.researchWin && !this.researchWin.closed) {
      if ((this.researchWin as any)._initFailed) {
        try { this.researchWin.close(); } catch (_e) { /* ignore */ }
        this.researchWin = null;
        this.bridge = null;
      } else {
        try {
          this.researchWin.focus();
          return;
        } catch (_e) {
          // focus failed — close stale window before reopening
          try { this.researchWin.close(); } catch (_ignored) { /* ignore */ }
          this.researchWin = null;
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
    this.bridge = new ResearchWindowBridge();

    // Open XUL window
    const researchWin = mainWindow.openDialog(
      'chrome://leadero/content/research/researchWindow.xhtml',
      `leadero-research-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!researchWin) return;

    this.researchWin = researchWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as BrainWindowManager)
    this.bridge.initialize(researchWin);

    // Clean up Manager state on window close.
    // 不在 Manager 的 unload handler 里 destroy bridge(详见 BrainWindowManager 注释)。
    // bridge.destroy 由 researchWindow.js 的 onUnload 处理。
    //
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
    researchWin.addEventListener(
      'unload',
      () => {
        if (this.researchWin === researchWin) {
          this.researchWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  /**
   * Close the Research window if open
   */
  closeResearch(): void {
    if (this.researchWin && !this.researchWin.closed) {
      try {
        this.researchWin.close();
      } catch (_e) {
        // Ignore
      }
    }
    this.researchWin = null;
    this.bridge = null;
  }
}

export default new ResearchWindowManager();
