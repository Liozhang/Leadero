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
      'leadero-research-window',
      'chrome,resizable,centerscreen,dialog=false,width=1100,height=750',
    );

    if (!researchWin) return;

    this.researchWin = researchWin;

    // Initialize bridge SYNCHRONOUSLY (same pattern as BrainWindowManager)
    this.bridge.initialize(researchWin);

    // Clean up on window close
    researchWin.addEventListener(
      'unload',
      () => {
        try { this.bridge?.destroy(); } catch {}
        this.researchWin = null;
        this.bridge = null;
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
