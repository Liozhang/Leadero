/**
 * SemanticSearchWindowManager — Singleton manager for the Semantic Search window.
 *
 * Opens a standalone XUL window with React iframe and SemanticWindowBridge.
 *
 * @module ui/semantic/SemanticSearchWindowManager
 */

import { SemanticWindowBridge } from './SemanticWindowBridge';

class SemanticSearchWindowManager {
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
      'leadero-semantic-search-window',
      'chrome,resizable,centerscreen,dialog=false,width=800,height=650',
    );

    if (!searchWin) return;

    this.searchWin = searchWin;

    // Bridge attaches to window — script calls bridge.initialize() / setIframeWindow()
    bridge.initialize(searchWin);
    (searchWin as any).__semanticBridge = bridge;

    // Clean up on window close
    searchWin.addEventListener(
      'unload',
      () => {
        this.bridgeInstance?.destroy();
        this.searchWin = null;
        this.bridgeInstance = null;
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
    this.bridgeInstance?.destroy();
    this.searchWin = null;
    this.bridgeInstance = null;
  }
}

export default new SemanticSearchWindowManager();
