/**
 * SemanticSearchWindowManager — Singleton manager for the Semantic Search window.
 *
 * Opens a standalone XUL window with React iframe and SemanticWindowBridge.
 *
 * @module ui/semantic/SemanticSearchWindowManager
 */

import { SemanticWindowBridge } from './SemanticWindowBridge';

class SemanticWindowManager {
  private searchWin: Window | null = null;
  private bridgeInstance: SemanticWindowBridge | null = null;

  async openSearch(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.searchWin && !(this.searchWin as any).closed) {
      if ((this.searchWin as any)._initFailed) {
        try { this.searchWin.close(); } catch { /* ignore */ }
        this.searchWin = null;
        this.bridgeInstance = null;
      } else {
        try {
          this.searchWin.focus();
          return;
        } catch {
          try { this.searchWin.close(); } catch { /* ignore */ }
          this.searchWin = null;
          this.bridgeInstance = null;
        }
      }
    }

    // Get main Zotero window
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Create bridge instance and expose to window script
    const bridge = new SemanticWindowBridge();
    this.bridgeInstance = bridge;

    // Open XUL window
    const searchWin = mainWindow.openDialog(
      'chrome://leadero/content/semantic/semanticSearchWindow.xhtml',
      `leadero-semantic-search-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=800,height=650',
    );

    if (!searchWin) return;

    this.searchWin = searchWin;

    // Bridge attaches to window — script calls bridge.initialize() / setIframeWindow()
    bridge.initialize(searchWin);
    (searchWin as any).__semanticBridge = bridge;

    // Clean up references on window close; XUL onUnload handles bridge.destroy()
    // 只有当 unload 的窗口仍是当前管理的窗口时才清空状态——否则 reopen 路径中
    // 旧窗口 unload 同步触发时会误杀刚创建的新 bridge(详见 BrainWindowManager 注释)。
    searchWin.addEventListener(
      'unload',
      () => {
        if (this.searchWin === searchWin) {
          this.searchWin = null;
          this.bridgeInstance = null;
        }
      },
      { once: true },
    );
  }

  closeSearch(): void {
    if (this.searchWin && !(this.searchWin as any).closed) {
      try {
        this.searchWin.close();
      } catch {
        // Ignore
      }
    }
    this.searchWin = null;
    this.bridgeInstance = null;
  }
}

export default new SemanticWindowManager();
