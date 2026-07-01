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
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.searchWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper,
    // .closed/._initFailed 访问异常或失真 → focus 保护误判跳过 → 重复 openDialog。
    // 也不走 _initFailed 的 close+reopen:close 失败 + openDialog = 多窗口(本 bug 根因)。
    const existing = wm.getMostRecentWindow('leadero:semantic');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] semantic window focus error: " + _e);
      }
      return;
    }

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
