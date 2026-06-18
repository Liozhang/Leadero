/**
 * SemanticSearchWindowManager — Singleton manager for the Semantic Search window.
 *
 * Opens a standalone XUL window and injects a SemanticSearchPanel instance.
 * The window script (semanticSearchWindow.js) handles initialization.
 *
 * @module ui/semantic/SemanticSearchWindowManager
 */

import { SemanticSearchPanel } from './SemanticSearchPanel';

class SemanticSearchWindowManager {
  private searchWin: Window | null = null;
  private panelInstance: SemanticSearchPanel | null = null;

  async openSearch(): Promise<void> {
    // If window exists, focus it — unless previous init failed
    if (this.searchWin && !(this.searchWin as any).closed) {
      if ((this.searchWin as any)._initFailed) {
        try { this.searchWin.close(); } catch { /* ignore */ }
        this.searchWin = null;
        this.panelInstance = null;
      } else {
        try {
          this.searchWin.focus();
          return;
        } catch {
          try { this.searchWin.close(); } catch { /* ignore */ }
          this.searchWin = null;
          this.panelInstance = null;
        }
      }
    }

    // Get main Zotero window
    const wm = Components.classes[
      '@mozilla.org/appshell/window-mediator;1'
    ].getService(Components.interfaces.nsIWindowMediator);
    const mainWindow = wm.getMostRecentWindow('navigator:browser');
    if (!mainWindow) return;

    // Open XUL window
    const searchWin = mainWindow.openDialog(
      'chrome://leadero/content/semantic/semanticSearchWindow.xhtml',
      'leadero-semantic-search-window',
      'chrome,resizable,centerscreen,dialog=false,width=800,height=650',
    );

    if (!searchWin) return;

    this.searchWin = searchWin;

    // Create a new SemanticSearchPanel instance and expose it to the window
    // script before the load event fires (openDialog returns synchronously
    // after window creation, before scripts execute).
    const panel = new SemanticSearchPanel();
    this.panelInstance = panel;
    (searchWin as any).__semanticPanel = panel;

    // Clean up on window close — call destroy() to remove all listeners
    searchWin.addEventListener(
      'unload',
      () => {
        this.panelInstance?.destroy();
        this.searchWin = null;
        this.panelInstance = null;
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
    this.panelInstance?.destroy();
    this.searchWin = null;
    this.panelInstance = null;
  }
}

export default new SemanticSearchWindowManager();