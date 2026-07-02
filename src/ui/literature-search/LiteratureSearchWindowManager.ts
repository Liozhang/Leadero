/**
 * LiteratureSearchWindowManager — Singleton manager for the Literature Search standalone window.
 *
 * @module ui/literature-search/LiteratureSearchWindowManager
 */

import { LiteratureSearchWindowBridge } from './LiteratureSearchWindowBridge';

class LiteratureSearchWindowManager {
  private searchWin: Window | null = null;
  private bridge: LiteratureSearchWindowBridge | null = null;

  async openSearchLiterature(): Promise<void> {
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);

    // focus 保护:用 nsIWindowMediator 重新查找(fresh 引用,.closed 准确)。
    // 不依赖 this.searchWin —— Gecko 下 openDialog 返回的引用可能变 dead wrapper.
    // 也不走 _initFailed 的 close+reopen.
    const existing = wm.getMostRecentWindow('leadero:literature');
    if (existing && !existing.closed) {
      try {
        existing.focus();
      } catch (_e) {
        Zotero.debug("[Leadero] literature search window focus error: " + _e);
      }
      return;
    }

    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    const bridge = new LiteratureSearchWindowBridge();
    this.bridge = bridge;

    const searchWin = mainWindow.openDialog(
      'chrome://leadero/content/literature-search/literatureSearchWindow.xhtml',
      `leadero-literature-search-window-${Date.now()}`,
      'chrome,resizable,centerscreen,dialog=false,width=900,height=700',
    );

    if (!searchWin) return;

    this.searchWin = searchWin;
    bridge.initialize(searchWin);
    (searchWin as any).__literatureSearchBridge = bridge;

    searchWin.addEventListener(
      'unload',
      () => {
        if (this.searchWin === searchWin) {
          this.searchWin = null;
          this.bridge = null;
        }
      },
      { once: true },
    );
  }

  closeSearch(): void {
    if (this.searchWin && !(this.searchWin as any).closed) {
      try {
        this.searchWin.close();
      } catch { /* Ignore */ }
    }
    this.searchWin = null;
    this.bridge = null;
  }
}

export default new LiteratureSearchWindowManager();
